export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface OrbitalCardState {
  position: Vec3;
  rotation: Vec3;
  scale: number;
  opacity: number;
  scanIntensity: number; // 0..1 peak as card crosses scanning rings
}

export interface ShieldEmergenceState {
  offsetY: number;
  scale: number;
  glowOpacity: number;
  tiltY: number;
}

export interface CameraPose {
  position: Vec3;
  lookAt: Vec3;
  fov: number;
}

export function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

export function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/**
 * Computes the curved orbital flight path of an image card flying from outer space
 * into the glowing cloud scanning rings, flashing brightly during scan, and absorbing smoothly.
 */
export function computeOrbitalCardTransform(
  cycleProgress: number,
  laneIndex: number,
  totalLanes: number
): OrbitalCardState {
  const t = ((cycleProgress % 1) + 1) % 1;
  const baseAngle = (laneIndex / Math.max(1, totalLanes)) * Math.PI * 2;
  const alternateSide = laneIndex % 2 === 0 ? 1 : -1;

  // Sweep inward from outer radius 6.1 -> cloud intake radius 1.55 so cards stay vividly framed
  const travel = easeInOutCubic(t);
  const radius = 6.1 - travel * 4.55;
  const swirlAngle = baseAngle + travel * 0.72 * alternateSide;

  // Arc vertically into the cloud center (y ~ 0.65)
  const startY = ((laneIndex % 3) - 1) * 1.15 + 0.55;
  const arcLift = Math.sin(t * Math.PI) * 0.7 * (laneIndex % 2 === 0 ? 1 : -0.65);
  const y = startY * (1 - travel) + 0.65 * travel + arcLift;

  const x = Math.cos(swirlAngle) * radius;
  const z = Math.sin(swirlAngle) * radius * 0.58 + 0.45 * Math.sin(t * Math.PI);

  // Fade in gracefully from far edge, fade out cleanly as absorbed into cloud core
  const fadeIn = easeOutCubic(Math.min(1, t / 0.14));
  const fadeOut = 1 - easeInOutCubic(Math.max(0, (t - 0.8) / 0.2));
  const opacity = clamp01(fadeIn * fadeOut);

  // Subtle scale up on arrival, shrink cleanly right as scanned into the cloud
  const baseScale = 0.78 + (laneIndex % 3) * 0.08;
  const scale = Math.max(0.08, baseScale * (0.65 + fadeIn * 0.35) * (0.28 + fadeOut * 0.72));

  // Peak scan ring illumination between 55% and 82% of the card flight
  const scanDist = Math.abs(t - 0.68) / 0.16;
  const scanIntensity = clamp01(1 - scanDist * scanDist);

  return {
    position: { x, y, z },
    rotation: {
      x: (1 - travel) * 0.18 * alternateSide,
      y: -swirlAngle * 0.45 + alternateSide * 0.25,
      z: Math.sin(t * Math.PI * 2 + laneIndex) * 0.09,
    },
    scale,
    opacity,
    scanIntensity,
  };
}

/**
 * Computes the smooth emergence of the 3D security shield with glowing checkmark
 * rising gracefully out of the center of the cloud and hovering above it.
 */
export function computeShieldEmergence(elapsedSec: number): ShieldEmergenceState {
  // Smooth cinematic emergence over first 2.0 seconds, hovering proudly above the cloud
  const emergeT = easeOutCubic(clamp01((elapsedSec - 0.15) / 1.85));
  const hover = Math.sin(elapsedSec * 1.45) * 0.1;
  const subtlePulse = 0.84 + Math.sin(elapsedSec * 2.1) * 0.12;

  return {
    offsetY: 0.6 + emergeT * 1.18 + hover * emergeT,
    scale: 0.42 + emergeT * 0.68,
    glowOpacity: emergeT * subtlePulse,
    tiltY: Math.sin(elapsedSec * 0.7) * 0.16,
  };
}

/**
 * Computes responsive 3D camera framing + smooth idle orbital drift + launch zoom-through warp.
 */
export function computeCameraPose(params: {
  elapsedSec: number;
  pointerX: number;
  pointerY: number;
  launchProgress: number;
  aspect: number;
  reducedMotion?: boolean;
}): CameraPose {
  const { elapsedSec, pointerX, pointerY, launchProgress, aspect, reducedMotion } = params;
  const launchEase = easeInOutCubic(launchProgress);

  // Pull camera further back on narrow mobile/tablet screens so cloud + rings fit comfortably
  const baseZ = aspect < 0.72 ? 15.2 : aspect < 1.1 ? 11.4 : 9.4;
  const baseY = aspect < 0.72 ? 0.5 : 0.7;
  const lookY = aspect < 0.72 ? 0.22 : 0.46;
  const baseFov = aspect < 0.72 ? 50 : 44;

  const driftScale = reducedMotion ? 0 : 1;
  const idleX = Math.sin(elapsedSec * 0.34) * 0.52 * driftScale;
  const idleY = Math.cos(elapsedSec * 0.26) * 0.22 * driftScale;

  const px = Math.max(-1, Math.min(1, pointerX)) * 0.68 * driftScale;
  const py = Math.max(-1, Math.min(1, pointerY)) * 0.38 * driftScale;

  // Dramatic smooth dolly-through into the cloud core when launching
  const z = baseZ - launchEase * (baseZ - 1.35);
  const y = baseY + (idleY + py) * (1 - launchEase * 0.8) + launchEase * 0.32;
  const x = (idleX + px) * (1 - launchEase * 0.85);
  const fov = baseFov + launchEase * 24;

  return {
    position: { x, y, z },
    lookAt: {
      x: px * 0.12 * (1 - launchEase),
      y: lookY + launchEase * 0.52,
      z: 0,
    },
    fov,
  };
}
