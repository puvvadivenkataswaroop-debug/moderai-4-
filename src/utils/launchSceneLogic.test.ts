import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCameraPose,
  computeOrbitalCardTransform,
  computeShieldEmergence,
} from './launchSceneLogic';

test('computeOrbitalCardTransform brings cards inward from outer space with peak scan flash', () => {
  const start = computeOrbitalCardTransform(0.02, 0, 8);
  const midScan = computeOrbitalCardTransform(0.68, 0, 8);
  const end = computeOrbitalCardTransform(0.98, 0, 8);

  const startDist = Math.hypot(start.position.x, start.position.z);
  const endDist = Math.hypot(end.position.x, end.position.z);
  assert.ok(startDist > endDist, 'cards should fly closer to the cloud over the cycle');
  assert.ok(midScan.scanIntensity > 0.95, 'scan intensity should peak as card crosses rings');
  assert.ok(start.opacity < 0.7 && end.opacity < 0.35, 'cards should fade in and fade out smoothly');
});

test('computeShieldEmergence starts tucked in cloud and emerges smoothly above it', () => {
  const early = computeShieldEmergence(0.1);
  const settled = computeShieldEmergence(3.0);

  assert.ok(settled.offsetY > early.offsetY + 0.9);
  assert.ok(settled.scale > early.scale + 0.5);
  assert.ok(settled.glowOpacity > 0.5);
});

test('computeCameraPose frames mobile wider and zooms smoothly on launch', () => {
  const desktop = computeCameraPose({
    elapsedSec: 1,
    pointerX: 0,
    pointerY: 0,
    launchProgress: 0,
    aspect: 16 / 9,
  });
  const mobile = computeCameraPose({
    elapsedSec: 1,
    pointerX: 0,
    pointerY: 0,
    launchProgress: 0,
    aspect: 0.5,
  });
  const launched = computeCameraPose({
    elapsedSec: 1,
    pointerX: 0,
    pointerY: 0,
    launchProgress: 1,
    aspect: 16 / 9,
  });

  assert.ok(mobile.position.z > desktop.position.z, 'mobile aspect should pull camera back');
  assert.ok(launched.position.z < desktop.position.z - 5, 'launch should zoom smoothly into cloud');
  assert.ok(launched.fov > desktop.fov, 'launch warp should widen FOV smoothly');
});
