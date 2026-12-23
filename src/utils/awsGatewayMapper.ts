import type { Classification, ModerationLabel } from '../types/moderation';

export const DEFAULT_AWS_MODERATE_API_URL =
  'https://8pkdxeyxc6.execute-api.ap-southeast-2.amazonaws.com/moderate';

export const AWS_LAMBDA_MAX_BYTES = 4 * 1024 * 1024; // 4 MB decoded binary limit enforced by Lambda

export const AWS_SUPPORTED_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export type AwsSupportedMimeType = (typeof AWS_SUPPORTED_MIME_TYPES)[number];

export interface AwsModerateRequestPayload {
  imageBase64: string;
  mimeType: AwsSupportedMimeType;
}

export interface AwsLambdaModerationBody {
  status?: unknown;
  reason?: unknown;
  categories?: unknown;
  modelUsed?: unknown;
}

export interface AwsLambdaResponsePayload {
  success?: unknown;
  imageId?: unknown;
  s3Key?: unknown;
  moderation?: AwsLambdaModerationBody;
  error?: unknown;
  details?: unknown;
  message?: unknown;
}

export interface MappedAwsModerationResult {
  imageId: string | null;
  s3Key: string | null;
  classification: Classification;
  labels: ModerationLabel[];
  summary: string;
  categories: string[];
}

function isPrivateOrLocalHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map(Number);
    const [a, b] = octets;
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

export function validateAwsGatewayUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (isPrivateOrLocalHost(parsed.hostname)) return null;
    if (!parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatAwsEndpointHost(rawUrl: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return null;
  }
}

export function normalizeBase64Payload(input: string): string {
  const stripped = input.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/i, '');
  return stripped.replace(/\s+/g, '');
}

export function isSupportedAwsMimeType(mimeType: string): mimeType is AwsSupportedMimeType {
  return AWS_SUPPORTED_MIME_TYPES.includes(mimeType.toLowerCase() as AwsSupportedMimeType);
}

export function buildAwsModerateRequest(params: {
  imageBase64: string;
  mimeType: string;
}): { ok: true; payload: AwsModerateRequestPayload; byteLength: number } | { ok: false; error: string } {
  const normalizedMime = params.mimeType.trim().toLowerCase();
  if (!isSupportedAwsMimeType(normalizedMime)) {
    return {
      ok: false,
      error: 'Unsupported image format for AWS moderation backend. Please upload a PNG, JPEG, or WebP image.',
    };
  }

  const cleanBase64 = normalizeBase64Payload(params.imageBase64);
  if (!cleanBase64 || !/^[A-Za-z0-9+/]*={0,2}$/.test(cleanBase64)) {
    return {
      ok: false,
      error: 'Invalid image data encoding. Please re-select the image file and try again.',
    };
  }

  const padding = cleanBase64.endsWith('==') ? 2 : cleanBase64.endsWith('=') ? 1 : 0;
  const byteLength = Math.floor((cleanBase64.length * 3) / 4) - padding;
  if (byteLength <= 0) {
    return {
      ok: false,
      error: 'Selected image file appears to be empty.',
    };
  }
  if (byteLength > AWS_LAMBDA_MAX_BYTES) {
    return {
      ok: false,
      error: 'Optimized image exceeds the 4 MB AWS Lambda payload limit. Please choose a smaller image.',
    };
  }

  return {
    ok: true,
    payload: {
      imageBase64: cleanBase64,
      mimeType: normalizedMime,
    },
    byteLength,
  };
}

function sanitizeLabelName(raw: string): string {
  const cleaned = raw.trim().replace(/[_-]+/g, ' ').slice(0, 64);
  if (!cleaned) return 'Policy Flag';
  return cleaned.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

export function mapAwsLambdaStatusToClassification(status: string): Classification | null {
  const upper = status.trim().toUpperCase();
  if (upper === 'SAFE') return 'SAFE';
  if (upper === 'REVIEW' || upper === 'MANUAL_REVIEW' || upper === 'MODERATE' || upper === 'MODERATED') {
    return 'MANUAL_REVIEW';
  }
  if (upper === 'UNSAFE' || upper === 'INAPPROPRIATE') return 'INAPPROPRIATE';
  return null;
}

export function mapAwsLambdaModerationResponse(
  payload: AwsLambdaResponsePayload
): { ok: true; data: MappedAwsModerationResult } | { ok: false; error: string } {
  if (!payload || payload.success !== true) {
    const rawErr =
      (typeof payload?.error === 'string' && payload.error.trim()) ||
      (typeof payload?.message === 'string' && payload.message.trim()) ||
      'AWS moderation backend returned an unsuccessful response.';
    return { ok: false, error: rawErr.slice(0, 240) };
  }

  const moderation = payload.moderation;
  const rawStatus = typeof moderation?.status === 'string' ? moderation.status : '';
  const classification = mapAwsLambdaStatusToClassification(rawStatus);
  if (!classification) {
    return {
      ok: false,
      error: 'AWS moderation backend returned an unrecognized classification status.',
    };
  }

  const rawReason = typeof moderation?.reason === 'string' ? moderation.reason.trim() : '';
  const summary = (
    rawReason ||
    (classification === 'SAFE'
      ? 'No significant policy concerns were detected by the AWS moderation service.'
      : classification === 'MANUAL_REVIEW'
        ? 'Borderline or contextual content flagged for manual review by the AWS moderation service.'
        : 'Prohibited or harmful content detected by the AWS moderation service.')
  ).slice(0, 280);

  const rawCategories = Array.isArray(moderation?.categories) ? moderation.categories : [];
  const categories = rawCategories
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => sanitizeLabelName(item))
    .slice(0, 8);

  let labels: ModerationLabel[];
  if (classification === 'SAFE') {
    labels = [
      {
        name: 'Safe Content',
        parentName: 'Clean Media',
        confidence: 96,
        severity: 'LOW',
        taxonomyLevel: 1,
        note: summary,
      },
    ];
  } else if (classification === 'MANUAL_REVIEW') {
    const names = categories.length > 0 ? categories : ['Contextual Review'];
    labels = names.map((name, idx) => ({
      name,
      parentName: 'AWS Moderation Policy',
      confidence: Math.max(55, 68 - idx * 4),
      severity: 'MEDIUM',
      taxonomyLevel: 2,
      note: idx === 0 ? summary : 'Reported by AWS Lambda moderation check.',
    }));
  } else {
    const names = categories.length > 0 ? categories : ['Policy Violation'];
    labels = names.map((name, idx) => ({
      name,
      parentName: 'AWS Moderation Policy',
      confidence: Math.max(82, 92 - idx * 3),
      severity: 'HIGH',
      taxonomyLevel: 2,
      note: idx === 0 ? summary : 'Reported by AWS Lambda moderation check.',
    }));
  }

  const imageId =
    typeof payload.imageId === 'string' && /^[A-Za-z0-9._-]{4,80}$/.test(payload.imageId.trim())
      ? payload.imageId.trim()
      : null;

  const s3Key =
    typeof payload.s3Key === 'string' && payload.s3Key.trim().length > 0
      ? payload.s3Key.trim().slice(0, 200)
      : null;

  return {
    ok: true,
    data: {
      imageId,
      s3Key,
      classification,
      labels,
      summary,
      categories,
    },
  };
}

export function formatAwsGatewayError(params: {
  status?: number;
  bodyError?: string;
  isTimeout?: boolean;
}): string {
  if (params.isTimeout) {
    return 'AWS moderation backend timed out while processing the image. Please try again in a moment.';
  }
  const detail = params.bodyError?.trim().slice(0, 200);
  if (params.status === 400) {
    return detail || 'AWS backend rejected the image request. Verify the file is a valid PNG, JPEG, or WebP under 4 MB.';
  }
  if (params.status === 404) {
    return 'AWS API Gateway route (/moderate) was not found. Confirm the HTTP API POST /moderate route is deployed.';
  }
  if (params.status === 403 || params.status === 401) {
    return 'AWS API Gateway denied the request. Check API authorization and route permissions.';
  }
  if (params.status === 503 || params.status === 502 || params.status === 504) {
    return detail || 'AWS moderation service is temporarily unavailable. Please retry in a few seconds.';
  }
  if (params.status && params.status >= 500) {
    return detail || 'AWS Lambda encountered a server error while moderating the image.';
  }
  return detail || 'Unable to reach the AWS moderation API endpoint. Please verify network connectivity and retry.';
}
