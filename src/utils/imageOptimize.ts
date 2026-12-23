export const ANALYSIS_MAX_DIMENSION = 1280;
export const THUMBNAIL_MAX_DIMENSION = 320;
export const MAX_STORED_PREVIEW_CHARS = 220_000; // ~165 KB binary equivalent

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export interface Dimensions {
  width: number;
  height: number;
}

export interface PreparedImageUpload {
  name: string;
  originalType: string;
  originalSizeBytes: number;
  analysisMimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  analysisDataUrl: string;
  analysisBytes: number;
  thumbnailDataUrl: string;
  thumbnailBytes: number;
  width: number;
  height: number;
  optimized: boolean;
}

/**
 * Computes aspect-preserving dimensions that fit within `maxSide` without upscaling.
 */
export function computeFitDimensions(
  width: number,
  height: number,
  maxSide: number
): Dimensions {
  const safeW = Math.max(1, Math.round(Number.isFinite(width) ? width : 1));
  const safeH = Math.max(1, Math.round(Number.isFinite(height) ? height : 1));
  const safeMax = Math.max(1, Math.round(Number.isFinite(maxSide) ? maxSide : 1));

  const largest = Math.max(safeW, safeH);
  if (largest <= safeMax) {
    return { width: safeW, height: safeH };
  }

  const scale = safeMax / largest;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

/**
 * Estimates decoded byte size of a base64 data URL without allocating a Buffer.
 */
export function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const b64 = dataUrl.slice(commaIdx + 1);
  let padding = 0;
  if (b64.endsWith('==')) padding = 2;
  else if (b64.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

/**
 * Selects a compact, validated preview data URL suitable for persisting in the local store.
 * Prevents multi-MB raw base64 payloads from bloating JSON serialization and disk writes.
 */
export function pickStoredPreviewUrl(input: {
  thumbnailDataUrl?: unknown;
  imageDataUrl?: unknown;
  maxChars?: number;
}): string {
  const maxChars = input.maxChars ?? MAX_STORED_PREVIEW_CHARS;
  const candidates = [input.thumbnailDataUrl, input.imageDataUrl];
  for (const candidate of candidates) {
    if (
      typeof candidate === 'string' &&
      candidate.length > 0 &&
      candidate.length <= maxChars &&
      SAFE_IMAGE_DATA_URL_RE.test(candidate)
    ) {
      return candidate;
    }
  }
  return '';
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not encode image data.'));
    };
    reader.onerror = () => reject(new Error('Failed to encode image data.'));
    reader.readAsDataURL(blob);
  });
}

function canvasToDataUrlAsync(
  canvas: HTMLCanvasElement,
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp',
  quality: number
): Promise<string> {
  if (typeof canvas.toBlob === 'function') {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            try {
              resolve(canvas.toDataURL(mimeType, quality));
            } catch (err) {
              reject(err);
            }
            return;
          }
          blobToDataUrl(blob).then(resolve, reject);
        },
        mimeType,
        quality
      );
    });
  }
  return Promise.resolve(canvas.toDataURL(mimeType, quality));
}

function loadHtmlImage(file: File): Promise<{ source: HTMLImageElement; width: number; height: number; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode selected image.'));
    };
    img.src = objectUrl;
  });
}

async function decodeImageSource(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }
  return loadHtmlImage(file);
}

/**
 * Decodes an uploaded image off the main thread where supported, releases bitmap memory
 * immediately after drawing, and produces:
 * - an analysis payload (<= 1280px) encoded via async toBlob for fast non-blocking upload
 * - a compact thumbnail (<= 320px) for fast store persistence and dashboard rendering
 */
export const AWS_LAMBDA_MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB limit for AWS Lambda payload

export async function prepareImageUpload(file: File): Promise<PreparedImageUpload> {
  const decoded = await decodeImageSource(file);

  try {
    const analysisDims = computeFitDimensions(
      decoded.width,
      decoded.height,
      ANALYSIS_MAX_DIMENSION
    );

    const isSupportedMime =
      file.type === 'image/jpeg' || file.type === 'image/png' || file.type === 'image/webp';

    // Preserve the exact selected image bytes and MIME type (including PNG) whenever it fits
    // within the 4 MB AWS Lambda payload limit.
    const keepOriginalFile = isSupportedMime && file.size > 0 && file.size <= AWS_LAMBDA_MAX_UPLOAD_BYTES;

    let analysisMimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    let analysisDataUrl: string;
    let optimized = false;
    let thumbSource: CanvasImageSource = decoded.source;
    let analysisCanvas: HTMLCanvasElement | null = null;

    if (keepOriginalFile) {
      analysisMimeType = file.type as 'image/jpeg' | 'image/png' | 'image/webp';
      analysisDataUrl = await blobToDataUrl(file);
    } else {
      analysisCanvas = document.createElement('canvas');
      analysisCanvas.width = analysisDims.width;
      analysisCanvas.height = analysisDims.height;
      const analysisCtx = analysisCanvas.getContext('2d');
      if (!analysisCtx) {
        throw new Error('Browser canvas context unavailable for image optimization.');
      }
      if (file.type !== 'image/png') {
        analysisCtx.fillStyle = '#080B18';
        analysisCtx.fillRect(0, 0, analysisDims.width, analysisDims.height);
      }
      analysisCtx.drawImage(decoded.source, 0, 0, analysisDims.width, analysisDims.height);

      if (file.type === 'image/png') {
        const pngDataUrl = await canvasToDataUrlAsync(analysisCanvas, 'image/png', 1.0);
        if (estimateBase64Bytes(pngDataUrl) <= AWS_LAMBDA_MAX_UPLOAD_BYTES) {
          analysisMimeType = 'image/png';
          analysisDataUrl = pngDataUrl;
        } else {
          analysisCtx.globalCompositeOperation = 'destination-over';
          analysisCtx.fillStyle = '#080B18';
          analysisCtx.fillRect(0, 0, analysisDims.width, analysisDims.height);
          analysisCtx.globalCompositeOperation = 'source-over';
          analysisMimeType = 'image/jpeg';
          analysisDataUrl = await canvasToDataUrlAsync(analysisCanvas, 'image/jpeg', 0.85);
        }
      } else {
        analysisMimeType = 'image/jpeg';
        analysisDataUrl = await canvasToDataUrlAsync(analysisCanvas, 'image/jpeg', 0.82);
      }
      thumbSource = analysisCanvas;
      optimized = true;
    }

    // Downscale thumbnail directly from the smallest decoded surface available
    const thumbDims = computeFitDimensions(
      analysisDims.width,
      analysisDims.height,
      THUMBNAIL_MAX_DIMENSION
    );
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = thumbDims.width;
    thumbCanvas.height = thumbDims.height;
    const thumbCtx = thumbCanvas.getContext('2d');
    let thumbnailDataUrl = '';
    if (thumbCtx) {
      thumbCtx.fillStyle = '#080B18';
      thumbCtx.fillRect(0, 0, thumbDims.width, thumbDims.height);
      thumbCtx.drawImage(thumbSource, 0, 0, thumbDims.width, thumbDims.height);
      thumbnailDataUrl = await canvasToDataUrlAsync(thumbCanvas, 'image/jpeg', 0.72);
    }

    // Release canvas backing stores eagerly
    if (analysisCanvas) {
      analysisCanvas.width = 0;
      analysisCanvas.height = 0;
    }
    thumbCanvas.width = 0;
    thumbCanvas.height = 0;

    return {
      name: file.name,
      originalType: file.type,
      originalSizeBytes: file.size,
      analysisMimeType,
      analysisDataUrl,
      analysisBytes: estimateBase64Bytes(analysisDataUrl),
      thumbnailDataUrl,
      thumbnailBytes: estimateBase64Bytes(thumbnailDataUrl),
      width: decoded.width,
      height: decoded.height,
      optimized,
    };
  } finally {
    decoded.cleanup();
  }
}
