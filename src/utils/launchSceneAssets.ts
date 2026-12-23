import * as THREE from 'three';

export interface WebGLCapabilities {
  supported: boolean;
  isSoftwareGl: boolean;
}

/**
 * Probes WebGL2/WebGL1 availability and detects software renderers (SwiftShader, llvmpipe, WARP)
 * strictly from the GPU renderer string (never user agent) so rendering cost scales cleanly.
 */
export function detectWebGLCapabilities(): WebGLCapabilities {
  if (typeof document === 'undefined') {
    return { supported: false, isSoftwareGl: true };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' }) ||
      canvas.getContext('webgl');
    if (!gl) {
      return { supported: false, isSoftwareGl: true };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: true };
  }
}

/**
 * Generates a soft radial glow sprite texture for cloud halos, shield aura, and particles.
 */
export function createGlowDiscTexture(
  innerHex: string,
  midHex: string,
  outerHex = '#060916',
  size = 256
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, innerHex);
  grad.addColorStop(0.28, midHex);
  grad.addColorStop(0.62, `${outerHex}22`);
  grad.addColorStop(1.0, `${outerHex}00`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a feathered volumetric light-ray texture with zero hard borders.
 */
export function createLightRayTexture(colorHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const vGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  vGrad.addColorStop(0.0, 'rgba(255,255,255,0)');
  vGrad.addColorStop(0.25, `${colorHex}55`);
  vGrad.addColorStop(0.55, `${colorHex}26`);
  vGrad.addColorStop(1.0, 'rgba(255,255,255,0)');

  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Horizontal soft vignette mask
  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, canvas.width, 0);
  hGrad.addColorStop(0.0, 'rgba(0,0,0,0)');
  hGrad.addColorStop(0.5, 'rgba(0,0,0,1)');
  hGrad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a crisp concentric radar/reflection floor texture matching the electric blue & violet palette.
 */
export function createFloorReflectionTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Soft center ambient reflection pool beneath the cloud
  const pool = ctx.createRadialGradient(c, c, 0, c, c, c * 0.92);
  pool.addColorStop(0.0, 'rgba(59,130,246,0.34)');
  pool.addColorStop(0.26, 'rgba(139,92,246,0.18)');
  pool.addColorStop(0.56, 'rgba(34,211,238,0.06)');
  pool.addColorStop(1.0, 'rgba(6,9,22,0)');
  ctx.fillStyle = pool;
  ctx.fillRect(0, 0, size, size);

  // Fine concentric calibration rings
  const ringRadii = [0.16, 0.28, 0.42, 0.56, 0.72, 0.88];
  ringRadii.forEach((rFrac, i) => {
    ctx.beginPath();
    ctx.arc(c, c, c * rFrac, 0, Math.PI * 2);
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(34,211,238,0.22)' : 'rgba(139,92,246,0.16)';
    ctx.lineWidth = i === 1 || i === 3 ? 2 : 1;
    ctx.stroke();
  });

  // Radial precision crosshairs (faint)
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(angle) * c * 0.16, c + Math.sin(angle) * c * 0.16);
    ctx.lineTo(c + Math.cos(angle) * c * 0.88, c + Math.sin(angle) * c * 0.88);
    ctx.strokeStyle = 'rgba(148,163,184,0.09)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates stylized procedural media-card artwork textures (mountains, city, sunset, abstract, portrait, grid)
 * with subtle AI detection framing brackets so flying cards look like authentic images entering moderation.
 */
export function createImageCardTexture(variantIndex: number, maxAnisotropy: number): THREE.CanvasTexture {
  const w = 320;
  const h = 216;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const v = variantIndex % 6;

  // Base gradient frame
  const bg = ctx.createLinearGradient(0, 0, w, h);
  if (v === 0) {
    // Alpine dusk landscape
    bg.addColorStop(0, '#0f2554');
    bg.addColorStop(0.55, '#1d4ed8');
    bg.addColorStop(1, '#0c1a38');
  } else if (v === 1) {
    // Neon city skyline
    bg.addColorStop(0, '#1e1b4b');
    bg.addColorStop(0.5, '#3b0764');
    bg.addColorStop(1, '#0b1120');
  } else if (v === 2) {
    // Coastal horizon
    bg.addColorStop(0, '#0e4166');
    bg.addColorStop(0.5, '#0891b2');
    bg.addColorStop(1, '#081a30');
  } else if (v === 3) {
    // Warm sunset valley
    bg.addColorStop(0, '#312e81');
    bg.addColorStop(0.55, '#7c3aed');
    bg.addColorStop(1, '#1e293b');
  } else if (v === 4) {
    // Portrait frame aesthetic
    bg.addColorStop(0, '#0f172a');
    bg.addColorStop(0.5, '#1d4ed8');
    bg.addColorStop(1, '#4c1d95');
  } else {
    // Architectural prism
    bg.addColorStop(0, '#0c142c');
    bg.addColorStop(0.5, '#2563eb');
    bg.addColorStop(1, '#0f172a');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Stylized subject artwork
  if (v === 0) {
    // Mountain peaks + moon
    ctx.fillStyle = 'rgba(224,242,254,0.85)';
    ctx.beginPath();
    ctx.arc(240, 56, 18, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(80, 95);
    ctx.lineTo(155, 165);
    ctx.lineTo(225, 85);
    ctx.lineTo(w, 160);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(56,189,248,0.28)';
    ctx.beginPath();
    ctx.moveTo(80, 95);
    ctx.lineTo(118, 130);
    ctx.lineTo(95, 134);
    ctx.closePath();
    ctx.fill();
  } else if (v === 1) {
    // City skyline bars
    const bars = [
      [16, 118, 28], [48, 86, 32], [86, 132, 24], [116, 68, 36],
      [158, 100, 26], [190, 56, 34], [230, 110, 28], [264, 78, 38],
    ];
    for (const [bx, by, bw] of bars) {
      ctx.fillStyle = '#080b18';
      ctx.fillRect(bx, by, bw, h - by);
      ctx.fillStyle = 'rgba(34,211,238,0.55)';
      for (let wy = by + 10; wy < h - 18; wy += 14) {
        ctx.fillRect(bx + 6, wy, 5, 6);
        if (bw > 28) ctx.fillRect(bx + 17, wy, 5, 6);
      }
    }
  } else if (v === 2) {
    // Sun + glowing ocean waves
    ctx.fillStyle = 'rgba(186,230,253,0.9)';
    ctx.beginPath();
    ctx.arc(160, 88, 28, 0, Math.PI * 2);
    ctx.fill();
    for (let r = 0; r < 4; r++) {
      ctx.fillStyle = `rgba(34,211,238,${0.18 + r * 0.08})`;
      ctx.fillRect(0, 124 + r * 20, w, 12);
    }
  } else if (v === 3) {
    // Abstract concentric media rings
    for (let r = 0; r < 3; r++) {
      ctx.strokeStyle = r === 1 ? 'rgba(34,211,238,0.65)' : 'rgba(224,231,255,0.35)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(160, 108, 34 + r * 24, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (v === 4) {
    // Clean stylized avatar silhouette
    ctx.fillStyle = 'rgba(226,232,240,0.85)';
    ctx.beginPath();
    ctx.arc(160, 82, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(160, 182, 60, Math.PI, 0);
    ctx.fill();
  } else {
    // Isometric luminous grid blocks
    ctx.strokeStyle = 'rgba(125,211,252,0.5)';
    ctx.lineWidth = 2;
    for (let gx = 20; gx < w; gx += 40) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx - 28, h);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(248,250,252,0.22)';
    ctx.fillRect(108, 60, 104, 96);
    ctx.strokeStyle = '#22D3EE';
    ctx.strokeRect(108, 60, 104, 96);
  }

  // Subtle horizontal AI scan bar
  const scanY = 58 + (v * 18) % 90;
  const scanGrad = ctx.createLinearGradient(0, scanY - 16, 0, scanY + 4);
  scanGrad.addColorStop(0, 'rgba(34,211,238,0)');
  scanGrad.addColorStop(1, 'rgba(34,211,238,0.65)');
  ctx.fillStyle = scanGrad;
  ctx.fillRect(10, scanY - 16, w - 20, 20);
  ctx.fillStyle = '#E0F2FE';
  ctx.fillRect(10, scanY + 2, w - 20, 2);

  // Corner AI detection reticle brackets
  const m = 16;
  const bl = 18;
  ctx.strokeStyle = v % 2 === 0 ? '#22D3EE' : '#A78BFA';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  // TL
  ctx.moveTo(m, m + bl); ctx.lineTo(m, m); ctx.lineTo(m + bl, m);
  // TR
  ctx.moveTo(w - m - bl, m); ctx.lineTo(w - m, m); ctx.lineTo(w - m, m + bl);
  // BL
  ctx.moveTo(m, h - m - bl); ctx.lineTo(m, h - m); ctx.lineTo(m + bl, h - m);
  // BR
  ctx.moveTo(w - m - bl, h - m); ctx.lineTo(w - m, h - m); ctx.lineTo(w - m, h - m - bl);
  ctx.stroke();

  // Crisp subtle outer border
  ctx.strokeStyle = 'rgba(248,250,252,0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}
