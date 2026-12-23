import type { ModerationRecord, NotificationItem, SampleAsset } from '../types/moderation';
import { buildDynamoDbItem } from '../utils/moderationRules';

export const ASSET_PATHS = {
  heroShield: '/src/assets/images/hero_ai_shield_1797855221116.jpg',
  sampleLandscape: '/src/assets/images/sample_landscape_1797855220290.jpg',
  sampleStreet: '/src/assets/images/sample_street_scene_1797855218512.jpg',
  sampleTacticalProp: '/src/assets/images/sample_tactical_prop_1797855222029.jpg',
  adminAvatar: '/src/assets/images/admin_avatar_1797855222302.jpg',
} as const;

export const SAMPLE_TEST_ASSETS: SampleAsset[] = [
  {
    id: 'sample-safe-lake',
    title: 'Alpine Lake Sunrise',
    fileName: 'alpine-lake-sunrise.jpg',
    category: 'Natural Landscape',
    description: 'Clean outdoor travel photography used to verify SAFE classification and auto-clear flow.',
    expectedOutcome: 'SAFE',
    imageUrl: ASSET_PATHS.sampleLandscape,
    mimeType: 'image/jpeg',
    fileSizeBytes: 1842310,
    demoLabels: [
      {
        name: 'Safe Landscape',
        parentName: 'Nature & Outdoors',
        confidence: 98.7,
        severity: 'LOW',
        taxonomyLevel: 1,
        note: 'No unsafe content categories detected.',
      },
    ],
    demoSummary:
      'Demo preview: Scene contains natural mountain landscape elements with zero moderation policy violations.',
  },
  {
    id: 'sample-review-market',
    title: 'Night Street Market',
    fileName: 'night-street-market.jpg',
    category: 'Crowd Scene',
    description: 'Dense illuminated city crowd scene used to demonstrate MANUAL REVIEW escalation thresholds.',
    expectedOutcome: 'MANUAL_REVIEW',
    imageUrl: ASSET_PATHS.sampleStreet,
    mimeType: 'image/jpeg',
    fileSizeBytes: 2418904,
    demoLabels: [
      {
        name: 'Alcohol Signage',
        parentName: 'Alcohol',
        confidence: 63.4,
        severity: 'MEDIUM',
        taxonomyLevel: 2,
        note: 'Storefront signage near crowd triggers contextual review.',
      },
      {
        name: 'Crowded Public Event',
        parentName: 'Contextual Review',
        confidence: 54.2,
        severity: 'LOW',
        taxonomyLevel: 1,
        note: 'Multiple human figures in low-light setting.',
      },
    ],
    demoSummary:
      'Demo preview: Ambiguous signage confidence sits between 50% and 79%, routing the item to administrator review.',
  },
  {
    id: 'sample-flag-prop',
    title: 'Tactical Flare Prop',
    fileName: 'studio-flare-helmet-prop.jpg',
    category: 'Studio Prop',
    description: 'Safe theatrical prop photograph demonstrating HIGH-risk INAPPROPRIATE quarantine & SNS alerting.',
    expectedOutcome: 'INAPPROPRIATE',
    imageUrl: ASSET_PATHS.sampleTacticalProp,
    mimeType: 'image/jpeg',
    fileSizeBytes: 2104550,
    demoLabels: [
      {
        name: 'Pyrotechnic / Fire Hazard',
        parentName: 'Violence',
        confidence: 91.6,
        severity: 'HIGH',
        taxonomyLevel: 2,
        note: 'Active smoke flare canister exceeds high-risk threshold (80%).',
      },
      {
        name: 'Tactical Combat Gear',
        parentName: 'Weapons & Gear',
        confidence: 86.2,
        severity: 'HIGH',
        taxonomyLevel: 2,
        note: 'Armored helmet resembles restricted tactical equipment.',
      },
    ],
    demoSummary:
      'Demo preview: High-confidence tactical gear and active flare exceed the 80% policy threshold, triggering quarantine and SNS alert simulation.',
  },
];

function daysAgoIso(days: number, hourUtc = 10, minuteUtc = 15): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(hourUtc, minuteUtc, 0, 0);
  return d.toISOString();
}

export function createInitialSeedRecords(): ModerationRecord[] {
  const baseRecords: ModerationRecord[] = [
    buildDynamoDbItem({
      imageId: 'mod-2026-1001',
      fileName: 'alpine-lake-sunrise.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 1842310,
      imageUrl: ASSET_PATHS.sampleLandscape,
      labels: [
        { name: 'Safe Landscape', parentName: 'Nature & Outdoors', confidence: 98.7, severity: 'LOW', taxonomyLevel: 1 },
      ],
      summary: 'Seed dataset: Clean mountain scenery with no policy risk indicators.',
      dataSource: 'seed',
      processingTimeMs: 742,
      timestamp: daysAgoIso(0, 8, 42),
    }),
    buildDynamoDbItem({
      imageId: 'mod-2026-1002',
      fileName: 'studio-flare-helmet-prop.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 2104550,
      imageUrl: ASSET_PATHS.sampleTacticalProp,
      labels: [
        { name: 'Pyrotechnic / Fire Hazard', parentName: 'Violence', confidence: 91.6, severity: 'HIGH', taxonomyLevel: 2 },
        { name: 'Tactical Combat Gear', parentName: 'Weapons & Gear', confidence: 86.2, severity: 'HIGH', taxonomyLevel: 2 },
      ],
      summary: 'Seed dataset: Theatrical prop flare and helmet flagged for high-risk visual match.',
      dataSource: 'seed',
      processingTimeMs: 1185,
      timestamp: daysAgoIso(0, 6, 18),
    }),
    buildDynamoDbItem({
      imageId: 'mod-2026-1003',
      fileName: 'night-street-market.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 2418904,
      imageUrl: ASSET_PATHS.sampleStreet,
      labels: [
        { name: 'Alcohol Signage', parentName: 'Alcohol', confidence: 63.4, severity: 'MEDIUM', taxonomyLevel: 2 },
        { name: 'Low-Light Crowd', parentName: 'Contextual Review', confidence: 52.8, severity: 'LOW', taxonomyLevel: 1 },
      ],
      summary: 'Seed dataset: Nighttime market signage requires human context review.',
      dataSource: 'seed',
      processingTimeMs: 964,
      timestamp: daysAgoIso(1, 15, 25),
    }),
    buildDynamoDbItem({
      imageId: 'mod-2026-1004',
      fileName: 'coastal-banner-photo.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 1298400,
      imageUrl: ASSET_PATHS.sampleLandscape,
      labels: [
        { name: 'Safe Landscape', parentName: 'Nature & Outdoors', confidence: 99.1, severity: 'LOW', taxonomyLevel: 1 },
      ],
      summary: 'Seed dataset: Approved promotional banner verified with clean labels.',
      dataSource: 'seed',
      processingTimeMs: 688,
      timestamp: daysAgoIso(1, 11, 5),
    }),
    buildDynamoDbItem({
      imageId: 'mod-2026-1005',
      fileName: 'concert-smoke-rig.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 3120400,
      imageUrl: ASSET_PATHS.sampleTacticalProp,
      labels: [
        { name: 'Smoke & Fire', parentName: 'Visually Disturbing', confidence: 71.2, severity: 'MEDIUM', taxonomyLevel: 2 },
      ],
      summary: 'Seed dataset: Stage pyrotechnics detected at borderline confidence.',
      dataSource: 'seed',
      processingTimeMs: 1094,
      timestamp: daysAgoIso(2, 14, 10),
    }),
    buildDynamoDbItem({
      imageId: 'mod-2026-1006',
      fileName: 'downtown-festival-night.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 1988120,
      imageUrl: ASSET_PATHS.sampleStreet,
      labels: [
        { name: 'Rude Gestures', parentName: 'Rude Gestures', confidence: 58.6, severity: 'MEDIUM', taxonomyLevel: 1 },
      ],
      summary: 'Seed dataset: Borderline gesture cue routed to moderator queue.',
      dataSource: 'seed',
      processingTimeMs: 892,
      timestamp: daysAgoIso(3, 9, 48),
    }),
    buildDynamoDbItem({
      imageId: 'mod-2026-1007',
      fileName: 'restricted-prop-crate.png',
      mimeType: 'image/png',
      fileSizeBytes: 2740100,
      imageUrl: ASSET_PATHS.sampleTacticalProp,
      labels: [
        { name: 'Weapons & Gear', parentName: 'Violence', confidence: 88.4, severity: 'HIGH', taxonomyLevel: 2 },
      ],
      summary: 'Seed dataset: High-confidence restricted equipment depiction quarantined.',
      dataSource: 'seed',
      processingTimeMs: 1248,
      timestamp: daysAgoIso(4, 16, 30),
    }),
    buildDynamoDbItem({
      imageId: 'mod-2026-1008',
      fileName: 'north-ridge-morning.webp',
      mimeType: 'image/webp',
      fileSizeBytes: 942100,
      imageUrl: ASSET_PATHS.sampleLandscape,
      labels: [
        { name: 'Safe Landscape', parentName: 'Nature & Outdoors', confidence: 97.9, severity: 'LOW', taxonomyLevel: 1 },
      ],
      summary: 'Seed dataset: Scenic outdoor photo cleared automatically.',
      dataSource: 'seed',
      processingTimeMs: 615,
      timestamp: daysAgoIso(5, 7, 50),
    }),
  ];

  // Mark one older item as already reviewed by admin to demonstrate audit history
  baseRecords[4] = {
    ...baseRecords[4],
    reviewStatus: 'APPROVED_SAFE',
    reviewedBy: 'A. Nair (Lead Moderator)',
    reviewedAt: daysAgoIso(2, 16, 40),
    reviewNote: 'Verified as theatrical stage lighting from partner concert upload.',
  };

  return baseRecords;
}

export function createInitialSeedNotifications(records: ModerationRecord[]): NotificationItem[] {
  return records
    .filter((r) => r.classification !== 'SAFE')
    .slice(0, 5)
    .map((r, idx) => ({
      id: `notif-seed-${idx + 1}`,
      imageId: r.imageId,
      fileName: r.fileName,
      classification: r.classification,
      maxConfidence: r.maxConfidence,
      severity: r.classification === 'INAPPROPRIATE' ? 'CRITICAL' : 'WARNING',
      channel: r.classification === 'INAPPROPRIATE' ? 'SNS_EMAIL' : 'ADMIN_QUEUE',
      topicArn: 'arn:aws:sns:us-east-1:000000000000:moderai-flagged-alerts (demo)',
      message:
        r.classification === 'INAPPROPRIATE'
          ? `Quarantined ${r.fileName} (${r.maxConfidence}% confidence). Top trigger: ${r.labels[0]?.name ?? 'Policy Flag'}.`
          : `Queued ${r.fileName} for manual review (${r.maxConfidence}% confidence). Top trigger: ${r.labels[0]?.name ?? 'Contextual cue'}.`,
      simulated: true,
      read: idx >= 3,
      timestamp: r.timestamp,
    }));
}
