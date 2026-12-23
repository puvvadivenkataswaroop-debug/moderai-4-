import type {
  Classification,
  DataSource,
  ModerationLabel,
  ModerationRecord,
  ReviewStatus,
  ThresholdConfig,
} from '../types/moderation';

export const DEFAULT_THRESHOLDS: ThresholdConfig = {
  inappropriateMinConfidence: 80,
  manualReviewMinConfidence: 50,
};

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

const SAFE_ONLY_KEYWORDS = ['safe', 'clean', 'landscape', 'nature', 'neutral', 'scenic', 'benign'];

function isRiskLabel(label: ModerationLabel): boolean {
  const lowered = label.name.toLowerCase();
  const parent = label.parentName.toLowerCase();
  if (label.severity === 'LOW' && SAFE_ONLY_KEYWORDS.some((kw) => lowered.includes(kw) || parent.includes(kw))) {
    return false;
  }
  return true;
}

export interface ClassificationResult {
  classification: Classification;
  maxConfidence: number;
  riskScore: number;
  triggerLabel: string | null;
  recommendedAction: string;
}

export function classifyModerationLabels(
  labels: ModerationLabel[],
  thresholds: ThresholdConfig = DEFAULT_THRESHOLDS
): ClassificationResult {
  const riskLabels = labels.filter(isRiskLabel);

  if (riskLabels.length === 0) {
    const safeConfidence = labels.length > 0 ? Math.max(...labels.map((l) => clampPct(l.confidence))) : 98.4;
    return {
      classification: 'SAFE',
      maxConfidence: round1(safeConfidence),
      riskScore: 4.2,
      triggerLabel: null,
      recommendedAction: 'Allow public publication and retain audit metadata.',
    };
  }

  const sorted = [...riskLabels].sort((a, b) => b.confidence - a.confidence);
  const top = sorted[0];
  const topConf = round1(clampPct(top.confidence));

  // Weighted risk score accounting for severity multiplier and secondary flags
  const severityWeight = top.severity === 'HIGH' ? 1.0 : top.severity === 'MEDIUM' ? 0.85 : 0.45;
  const secondaryBoost = Math.min(12, Math.max(0, sorted.length - 1) * 4.5);
  const computedRisk = round1(Math.min(100, Math.max(0, topConf * severityWeight + secondaryBoost)));

  if (
    top.severity === 'HIGH' &&
    topConf >= thresholds.inappropriateMinConfidence
  ) {
    return {
      classification: 'INAPPROPRIATE',
      maxConfidence: topConf,
      riskScore: Math.max(computedRisk, topConf),
      triggerLabel: top.name,
      recommendedAction: 'Skip S3 storage, block delivery, and publish SNS alert to moderation admins.',
    };
  }

  if (
    topConf >= thresholds.manualReviewMinConfidence ||
    (top.severity === 'HIGH' && topConf >= 40)
  ) {
    return {
      classification: 'MANUAL_REVIEW',
      maxConfidence: topConf,
      riskScore: Math.max(40, Math.min(84, computedRisk)),
      triggerLabel: top.name,
      recommendedAction: 'Hold object in review queue pending human administrator verification.',
    };
  }

  return {
    classification: 'SAFE',
    maxConfidence: round1(Math.max(0, 100 - topConf)),
    riskScore: round1(Math.min(35, computedRisk)),
    triggerLabel: null,
    recommendedAction: 'Low risk confidence detected. Auto-clear with periodic audit sampling.',
  };
}

export function validateImageFile(file: { name: string; type: string; size: number }): {
  valid: boolean;
  error?: string;
} {
  if (!file.name.trim()) {
    return { valid: false, error: 'Image file must have a valid filename.' };
  }
  if (!ALLOWED_IMAGE_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_TYPES)[number])) {
    return {
      valid: false,
      error: 'Unsupported file format. Please upload a JPEG, PNG, or WebP image.',
    };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'Selected image file appears to be empty.' };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return {
      valid: false,
      error: `File exceeds the 10 MB upload limit (${formatBytes(file.size)} provided).`,
    };
  }
  return { valid: true };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function clampPct(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, val));
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function sanitizeS3Key(fileName: string, imageId: string): string {
  const cleaned = fileName
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `incoming/${imageId}/${cleaned || 'image.jpg'}`;
}

export function deriveInitialReviewStatus(classification: Classification): ReviewStatus {
  if (classification === 'SAFE') return 'AUTO_CLEARED';
  return 'PENDING_REVIEW';
}

export function buildDynamoDbItem(input: {
  imageId: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  imageUrl: string;
  labels: ModerationLabel[];
  summary: string;
  dataSource: DataSource;
  processingTimeMs: number;
  s3Bucket?: string;
  timestamp?: string;
  thresholds?: ThresholdConfig;
}): ModerationRecord {
  const result = classifyModerationLabels(input.labels, input.thresholds);
  const s3Bucket = input.s3Bucket ?? 'moderai-uploads-demo';
  const shouldAlert = result.classification !== 'SAFE';
  const ts = input.timestamp ?? new Date().toISOString();

  return {
    imageId: input.imageId,
    fileName: input.fileName,
    mimeType: input.mimeType,
    fileSizeBytes: input.fileSizeBytes,
    imageUrl: input.imageUrl,
    s3Bucket,
    s3Key: sanitizeS3Key(input.fileName, input.imageId),
    classification: result.classification,
    maxConfidence: result.maxConfidence,
    riskScore: result.riskScore,
    labels: input.labels.map((l) => ({ ...l, confidence: round1(clampPct(l.confidence)) })),
    summary: input.summary,
    recommendedAction: result.recommendedAction,
    dataSource: input.dataSource,
    awsPipelineState:
      input.dataSource === 'live_analysis' ? 'LIVE_ANALYSIS_LOCAL_STORE' : 'SIMULATED_LOCAL',
    snsAlertSent: shouldAlert,
    snsMessageId: shouldAlert ? `sim-sns-${input.imageId.slice(-8)}` : null,
    reviewStatus: deriveInitialReviewStatus(result.classification),
    reviewedBy: null,
    reviewedAt: null,
    reviewNote: null,
    processingTimeMs: Math.max(0, Math.round(input.processingTimeMs)),
    timestamp: ts,
  };
}

export interface DashboardMetrics {
  total: number;
  safe: number;
  manualReview: number;
  inappropriate: number;
  pendingReview: number;
  avgConfidence: number;
  avgProcessingMs: number;
  safeRatePct: number;
  labelFrequency: Array<{ name: string; count: number; avgConfidence: number }>;
  classificationBreakdown: Array<{ name: string; key: Classification; value: number; color: string }>;
  trendByDay: Array<{ day: string; safe: number; review: number; flagged: number }>;
}

export function computeDashboardMetrics(records: ModerationRecord[]): DashboardMetrics {
  const total = records.length;
  let safe = 0;
  let manualReview = 0;
  let inappropriate = 0;
  let pendingReview = 0;
  let sumConf = 0;
  let sumMs = 0;

  const labelMap = new Map<string, { count: number; sumConf: number }>();
  const dayMap = new Map<string, { safe: number; review: number; flagged: number; sortKey: string }>();

  for (const r of records) {
    if (r.classification === 'SAFE') safe++;
    else if (r.classification === 'MANUAL_REVIEW') manualReview++;
    else inappropriate++;

    if (r.reviewStatus === 'PENDING_REVIEW') pendingReview++;

    sumConf += r.maxConfidence;
    sumMs += r.processingTimeMs;

    for (const label of r.labels) {
      if (!isRiskLabel(label)) continue;
      const prev = labelMap.get(label.name) ?? { count: 0, sumConf: 0 };
      prev.count += 1;
      prev.sumConf += label.confidence;
      labelMap.set(label.name, prev);
    }

    const d = new Date(r.timestamp);
    const sortKey = Number.isNaN(d.getTime()) ? r.timestamp.slice(0, 10) : d.toISOString().slice(0, 10);
    const dayLabel = Number.isNaN(d.getTime())
      ? sortKey
      : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const entry = dayMap.get(sortKey) ?? { safe: 0, review: 0, flagged: 0, sortKey };
    if (r.classification === 'SAFE') entry.safe++;
    else if (r.classification === 'MANUAL_REVIEW') entry.review++;
    else entry.flagged++;
    dayMap.set(sortKey, { ...entry, sortKey });
    void dayLabel;
  }

  const labelFrequency = Array.from(labelMap.entries())
    .map(([name, val]) => ({
      name,
      count: val.count,
      avgConfidence: round1(val.sumConf / val.count),
    }))
    .sort((a, b) => b.count - a.count || b.avgConfidence - a.avgConfidence)
    .slice(0, 6);

  const trendByDay = Array.from(dayMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-7)
    .map(([iso, val]) => {
      const dt = new Date(`${iso}T00:00:00Z`);
      const day = Number.isNaN(dt.getTime())
        ? iso
        : dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
      return { day, safe: val.safe, review: val.review, flagged: val.flagged };
    });

  return {
    total,
    safe,
    manualReview,
    inappropriate,
    pendingReview,
    avgConfidence: total ? round1(sumConf / total) : 0,
    avgProcessingMs: total ? Math.round(sumMs / total) : 0,
    safeRatePct: total ? round1((safe / total) * 100) : 0,
    labelFrequency,
    classificationBreakdown: [
      { name: 'Safe', key: 'SAFE', value: safe, color: '#22C55E' },
      { name: 'Manual Review', key: 'MANUAL_REVIEW', value: manualReview, color: '#F59E0B' },
      { name: 'Inappropriate', key: 'INAPPROPRIATE', value: inappropriate, color: '#EF4444' },
    ],
    trendByDay,
  };
}

export function filterAndSortRecords(
  records: ModerationRecord[],
  options: {
    search: string;
    filter: 'ALL' | Classification | 'PENDING_REVIEW';
    sortBy: 'newest' | 'risk_desc' | 'confidence_desc' | 'name_asc';
  }
): ModerationRecord[] {
  const q = options.search.trim().toLowerCase();

  const filtered = records.filter((r) => {
    if (options.filter === 'PENDING_REVIEW' && r.reviewStatus !== 'PENDING_REVIEW') return false;
    if (
      options.filter !== 'ALL' &&
      options.filter !== 'PENDING_REVIEW' &&
      r.classification !== options.filter
    ) {
      return false;
    }
    if (!q) return true;
    const matchFile = r.fileName.toLowerCase().includes(q);
    const matchId = r.imageId.toLowerCase().includes(q);
    const matchLabel = r.labels.some((l) => l.name.toLowerCase().includes(q));
    return matchFile || matchId || matchLabel;
  });

  return filtered.sort((a, b) => {
    if (options.sortBy === 'risk_desc') return b.riskScore - a.riskScore;
    if (options.sortBy === 'confidence_desc') return b.maxConfidence - a.maxConfidence;
    if (options.sortBy === 'name_asc') return a.fileName.localeCompare(b.fileName);
    return b.timestamp.localeCompare(a.timestamp);
  });
}

function escapeCsvCell(value: string | number | boolean | null): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function exportRecordsToCsv(records: ModerationRecord[]): string {
  const headers = [
    'Image ID',
    'File Name',
    'Classification',
    'Review Status',
    'Max Confidence (%)',
    'Risk Score',
    'Top Labels',
    'Data Source',
    'SNS Alert',
    'Processing Time (ms)',
    'Timestamp',
  ];

  const rows = records.map((r) => [
    escapeCsvCell(r.imageId),
    escapeCsvCell(r.fileName),
    escapeCsvCell(r.classification),
    escapeCsvCell(r.reviewStatus),
    escapeCsvCell(r.maxConfidence),
    escapeCsvCell(r.riskScore),
    escapeCsvCell(r.labels.map((l) => `${l.name} (${l.confidence}%)`).join('; ')),
    escapeCsvCell(r.dataSource),
    escapeCsvCell(r.snsAlertSent ? 'SIMULATED_SENT' : 'NONE'),
    escapeCsvCell(r.processingTimeMs),
    escapeCsvCell(r.timestamp),
  ]);

  return [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
}
