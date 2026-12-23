import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFitDimensions,
  estimateBase64Bytes,
  pickStoredPreviewUrl,
} from './imageOptimize';

test('computeFitDimensions scales large images proportionally without upscaling', () => {
  assert.deepEqual(computeFitDimensions(4000, 2000, 1280), { width: 1280, height: 640 });
  assert.deepEqual(computeFitDimensions(1000, 3000, 320), { width: 107, height: 320 });
  assert.deepEqual(computeFitDimensions(800, 600, 1280), { width: 800, height: 600 });
});

test('estimateBase64Bytes computes decoded length accurately', () => {
  const b64 = Buffer.from('hello world!').toString('base64');
  assert.equal(estimateBase64Bytes(`data:image/jpeg;base64,${b64}`), 12);
  assert.equal(estimateBase64Bytes('invalid'), 0);
});

test('pickStoredPreviewUrl prefers compact thumbnail and rejects oversized raw payloads', () => {
  const smallThumb = `data:image/jpeg;base64,${Buffer.from('thumb-bytes').toString('base64')}`;
  const hugeRaw = `data:image/png;base64,${'A'.repeat(300_000)}`;

  assert.equal(
    pickStoredPreviewUrl({ thumbnailDataUrl: smallThumb, imageDataUrl: hugeRaw }),
    smallThumb
  );
  assert.equal(
    pickStoredPreviewUrl({ thumbnailDataUrl: hugeRaw, imageDataUrl: smallThumb }),
    smallThumb
  );
  assert.equal(
    pickStoredPreviewUrl({ thumbnailDataUrl: '', imageDataUrl: hugeRaw }),
    ''
  );
  assert.equal(
    pickStoredPreviewUrl({ thumbnailDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }),
    ''
  );
});
