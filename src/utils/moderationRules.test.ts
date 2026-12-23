import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDynamoDbItem,
  classifyModerationLabels,
  computeDashboardMetrics,
  exportRecordsToCsv,
  filterAndSortRecords,
  formatBytes,
  validateImageFile,
} from './moderationRules';

test('classifyModerationLabels marks clean images as SAFE', () => {
  const result = classifyModerationLabels([
    { name: 'Safe Landscape', parentName: 'Scene', confidence: 97.5, severity: 'LOW', taxonomyLevel: 1 },
  ]);
  assert.equal(result.classification, 'SAFE');
  assert.equal(result.triggerLabel, null);
  assert.ok(result.maxConfidence >= 97);
});

test('classifyModerationLabels marks high-severity >= 80% as INAPPROPRIATE', () => {
  const result = classifyModerationLabels([
    { name: 'Graphic Violence', parentName: 'Violence', confidence: 91.2, severity: 'HIGH', taxonomyLevel: 2 },
  ]);
  assert.equal(result.classification, 'INAPPROPRIATE');
  assert.equal(result.triggerLabel, 'Graphic Violence');
  assert.ok(result.riskScore >= 90);
});

test('classifyModerationLabels routes ambiguous labels (50-79%) to MANUAL_REVIEW', () => {
  const result = classifyModerationLabels([
    { name: 'Weapon Prop', parentName: 'Violence', confidence: 68.4, severity: 'HIGH', taxonomyLevel: 2 },
  ]);
  assert.equal(result.classification, 'MANUAL_REVIEW');
  assert.equal(result.triggerLabel, 'Weapon Prop');
});

test('validateImageFile rejects unsupported types and oversized files', () => {
  assert.equal(validateImageFile({ name: 'photo.jpg', type: 'image/jpeg', size: 1024 }).valid, true);
  assert.equal(validateImageFile({ name: 'doc.pdf', type: 'application/pdf', size: 1024 }).valid, false);
  assert.equal(validateImageFile({ name: 'huge.png', type: 'image/png', size: 15 * 1024 * 1024 }).valid, false);
  assert.equal(validateImageFile({ name: 'empty.webp', type: 'image/webp', size: 0 }).valid, false);
});

test('formatBytes formats file sizes accurately', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(2 * 1024 * 1024), '2.0 MB');
});

test('buildDynamoDbItem constructs honest local simulation metadata and SNS flag', () => {
  const item = buildDynamoDbItem({
    imageId: 'img-12345678',
    fileName: 'Test Shot (1).PNG',
    mimeType: 'image/png',
    fileSizeBytes: 50000,
    imageUrl: '/sample.png',
    labels: [{ name: 'Pyrotechnic Flare', parentName: 'Dangerous Objects', confidence: 84, severity: 'HIGH', taxonomyLevel: 2 }],
    summary: 'Detected simulated risk object.',
    dataSource: 'demo_pipeline',
    processingTimeMs: 1420,
    timestamp: '2026-12-20T10:00:00.000Z',
  });
  assert.equal(item.classification, 'INAPPROPRIATE');
  assert.equal(item.awsPipelineState, 'SIMULATED_LOCAL');
  assert.equal(item.snsAlertSent, true);
  assert.equal(item.reviewStatus, 'PENDING_REVIEW');
  assert.match(item.s3Key, /^incoming\/img-12345678\//);
});

test('computeDashboardMetrics and filterAndSortRecords aggregate accurately', () => {
  const r1 = buildDynamoDbItem({
    imageId: 'id-1',
    fileName: 'alpha.jpg',
    mimeType: 'image/jpeg',
    fileSizeBytes: 12000,
    imageUrl: '/a.jpg',
    labels: [],
    summary: 'Safe',
    dataSource: 'seed',
    processingTimeMs: 800,
    timestamp: '2026-12-19T12:00:00.000Z',
  });
  const r2 = buildDynamoDbItem({
    imageId: 'id-2',
    fileName: 'beta.jpg',
    mimeType: 'image/jpeg',
    fileSizeBytes: 22000,
    imageUrl: '/b.jpg',
    labels: [{ name: 'Suggestive', parentName: 'Explicit', confidence: 64, severity: 'MEDIUM', taxonomyLevel: 1 }],
    summary: 'Review',
    dataSource: 'seed',
    processingTimeMs: 1200,
    timestamp: '2026-12-20T12:00:00.000Z',
  });
  const metrics = computeDashboardMetrics([r1, r2]);
  assert.equal(metrics.total, 2);
  assert.equal(metrics.safe, 1);
  assert.equal(metrics.manualReview, 1);
  assert.equal(metrics.avgProcessingMs, 1000);
  assert.equal(metrics.labelFrequency[0].name, 'Suggestive');

  const filtered = filterAndSortRecords([r1, r2], { search: 'beta', filter: 'MANUAL_REVIEW', sortBy: 'newest' });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].imageId, 'id-2');
});

test('exportRecordsToCsv prevents formula injection and escapes commas', () => {
  const r = buildDynamoDbItem({
    imageId: 'id-csv',
    fileName: '=CMD,calc.jpg',
    mimeType: 'image/jpeg',
    fileSizeBytes: 1000,
    imageUrl: '/x.jpg',
    labels: [],
    summary: 'Safe',
    dataSource: 'seed',
    processingTimeMs: 650,
    timestamp: '2026-12-20T12:00:00.000Z',
  });
  const csv = exportRecordsToCsv([r]);
  assert.match(csv, /"'=CMD,calc\.jpg"/);
});
