import { useEffect, useRef, useState, type DragEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cloud,
  Code2,
  Cpu,
  Database,
  Eye,
  FileImage,
  Loader2,
  RotateCcw,
  ScanLine,
  SlidersHorizontal,
  UploadCloud,
  BellRing,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  HealthStatus,
  ModerationRecord,
  NotificationItem,
  PipelineStageState,
  SampleAsset,
  ThresholdConfig,
} from '../types/moderation';
import { SAMPLE_TEST_ASSETS } from '../data/seedData';
import {
  DEFAULT_THRESHOLDS,
  formatBytes,
  validateImageFile,
} from '../utils/moderationRules';
import { prepareImageUpload } from '../utils/imageOptimize';
import { normalizeBase64Payload } from '../utils/awsGatewayMapper';
import { ConfidenceGauge } from './ConfidenceGauge';
import { ClassificationLabel, classificationMeta, dataSourceText } from './StatusText';

export interface ScanCompleteMeta {
  notification?: NotificationItem | null;
  recordsCount?: number;
  unreadNotifications?: number;
}

interface UploadScannerViewProps {
  health: HealthStatus | null;
  onScanComplete: (record: ModerationRecord, note: string, meta?: ScanCompleteMeta) => void;
  onOpenInQueue: (record: ModerationRecord) => void;
}

function createInitialStages(
  isLive: boolean,
  s3Configured = false,
  s3Bucket: string | null = null,
  awsGatewayReady = false
): PipelineStageState[] {
  const realAwsFlow = isLive && awsGatewayReady;
  return [
    {
      id: 'upload',
      label: 'Image Intake & Validation',
      awsService: 'Client Uploader',
      executionMode: 'local_real',
      status: 'pending',
      detail: 'Validates MIME type, dimensions, and 10 MB limit.',
      durationMs: 0,
    },
    {
      id: 's3',
      label: s3Configured || realAwsFlow ? 'Upload to Amazon S3' : 'Object Ingestion (S3 Key)',
      awsService:
        s3Configured && s3Bucket
          ? `Amazon S3 · ${s3Bucket}`
          : realAwsFlow
            ? 'Amazon S3 (via Lambda)'
            : 'Amazon S3 (Ready)',
      executionMode: s3Configured || realAwsFlow ? 'local_real' : 'simulated_aws',
      status: 'pending',
      detail:
        s3Configured && s3Bucket
          ? `Stores SAFE images in bucket "${s3Bucket}" via PutObject (AES256).`
          : realAwsFlow
            ? 'Stores only SAFE images in Amazon S3 via AWS Lambda.'
            : 'Simulated S3 object key until AWS_S3_BUCKET & credentials are set.',
      durationMs: 0,
    },
    {
      id: 'lambda',
      label: realAwsFlow ? 'API Gateway & Lambda' : 'Event Handler Dispatch',
      awsService: realAwsFlow ? 'AWS API Gateway · POST /moderate' : 'AWS Lambda',
      executionMode: realAwsFlow ? 'local_real' : 'simulated_aws',
      status: 'pending',
      detail: realAwsFlow
        ? 'Invokes AWS Lambda through the HTTP API /moderate route.'
        : 'Simulated S3 ObjectCreated trigger to Python handler.',
      durationMs: 0,
    },
    {
      id: 'rekognition',
      label: isLive ? 'Visual Content Inspection' : 'Moderation Label Detection',
      awsService: realAwsFlow
        ? 'AWS Lambda Moderation'
        : isLive
          ? 'Server Vision AI (Demo AWS)'
          : 'Amazon Rekognition (Demo)',
      executionMode: isLive ? 'server_ai' : 'simulated_aws',
      status: 'pending',
      detail: realAwsFlow
        ? 'Returns SAFE, MODERATE/REVIEW, or UNSAFE classification from AWS Lambda.'
        : isLive
          ? 'Executes real server-side image moderation analysis.'
          : 'Simulated Rekognition taxonomy response for preview.',
      durationMs: 0,
    },
    {
      id: 'classification',
      label: 'Threshold Classification',
      awsService: 'Policy Engine',
      executionMode: 'local_real',
      status: 'pending',
      detail: 'Applies Safe / Manual Review / Inappropriate rules.',
      durationMs: 0,
    },
    {
      id: 'dynamodb',
      label: 'Persist Moderation Record',
      awsService: 'DynamoDB Schema (Local)',
      executionMode: 'simulated_aws',
      status: 'pending',
      detail: 'Writes record to local server store matching DynamoDB schema.',
      durationMs: 0,
    },
    {
      id: 'sns',
      label: 'Flagged Alert Routing',
      awsService: 'Amazon SNS (Simulated)',
      executionMode: 'simulated_aws',
      status: 'pending',
      detail: 'Queues admin alert notification if risk is detected.',
      durationMs: 0,
    },
  ];
}

function stageIcon(id: PipelineStageState['id']) {
  switch (id) {
    case 'upload':
      return UploadCloud;
    case 's3':
      return Cloud;
    case 'lambda':
      return Cpu;
    case 'rekognition':
      return Eye;
    case 'classification':
      return ShieldCheck;
    case 'dynamodb':
      return Database;
    case 'sns':
      return BellRing;
  }
}

interface SelectedUploadState {
  name: string;
  originalSizeBytes: number;
  analysisMimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  analysisDataUrl: string;
  analysisBytes: number;
  thumbnailDataUrl: string;
  previewObjectUrl: string;
  width: number;
  height: number;
  optimized: boolean;
}

export function UploadScannerView({
  health,
  onScanComplete,
  onOpenInQueue,
}: UploadScannerViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const previewObjectUrlRef = useRef<string | null>(null);
  const fileSeqRef = useRef(0);
  const scanSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const userChoseModeRef = useRef(false);
  const autoSelectedAwsRef = useRef(false);
  const awsGatewayReady = Boolean(health?.awsApiGatewayConfigured);
  const liveAvailable = Boolean(health?.visionEngineAvailable);
  const s3Ready = Boolean(health?.s3Configured);
  const s3Bucket = health?.s3Bucket ?? null;

  const [dragActive, setDragActive] = useState(false);
  const [preparingFile, setPreparingFile] = useState(false);
  const [selectedSample, setSelectedSample] = useState<SampleAsset | null>(null);
  const [selectedFile, setSelectedFile] = useState<SelectedUploadState | null>(null);
  const [mode, setMode] = useState<'demo_pipeline' | 'live_analysis'>(
    awsGatewayReady ? 'live_analysis' : 'demo_pipeline'
  );
  const [thresholds, setThresholds] = useState<ThresholdConfig>(DEFAULT_THRESHOLDS);
  const [showThresholds, setShowThresholds] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stages, setStages] = useState<PipelineStageState[]>(
    createInitialStages(awsGatewayReady, s3Ready, s3Bucket, awsGatewayReady)
  );
  const [result, setResult] = useState<ModerationRecord | null>(null);
  const [resultNote, setResultNote] = useState('');
  const [showJson, setShowJson] = useState(false);
  const [error, setError] = useState('');

  const previewUrl = selectedFile?.previewObjectUrl || selectedSample?.imageUrl || '';
  const previewName = selectedFile?.name || selectedSample?.fileName || '';
  const previewSize = selectedFile?.originalSizeBytes || selectedSample?.fileSizeBytes || 0;

  useEffect(() => {
    if (awsGatewayReady && !autoSelectedAwsRef.current && !userChoseModeRef.current) {
      autoSelectedAwsRef.current = true;
      setMode('live_analysis');
      setStages(createInitialStages(true, s3Ready, s3Bucket, true));
    }
  }, [awsGatewayReady, s3Ready, s3Bucket]);

  function revokePreviewUrl() {
    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current);
      previewObjectUrlRef.current = null;
    }
  }

  function cancelActiveScan() {
    scanSeqRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setScanning(false);
  }

  function clearInputValue() {
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  }

  useEffect(() => {
    return () => {
      cancelActiveScan();
      revokePreviewUrl();
    };
  }, []);

  function resetSelection() {
    fileSeqRef.current += 1;
    cancelActiveScan();
    revokePreviewUrl();
    clearInputValue();
    setPreparingFile(false);
    setSelectedFile(null);
    setSelectedSample(null);
    setResult(null);
    setResultNote('');
    setError('');
    setProgress(0);
    setStages(createInitialStages(mode === 'live_analysis', s3Ready, s3Bucket, awsGatewayReady));
    setShowJson(false);
  }

  async function handleIncomingFile(file: File | null | undefined) {
    clearInputValue();
    if (!file) return;
    setError('');
    const check = validateImageFile({ name: file.name, type: file.type, size: file.size });
    if (!check.valid) {
      setError(check.error || 'Invalid image file.');
      return;
    }

    const seq = ++fileSeqRef.current;
    cancelActiveScan();

    // Display lightweight object URL immediately so selecting a 2nd image feels instantaneous.
    const nextObjectUrl = URL.createObjectURL(file);
    revokePreviewUrl();
    previewObjectUrlRef.current = nextObjectUrl;

    // Always route newly uploaded real files to live AWS API Gateway moderation when configured
    const effectiveMode: 'demo_pipeline' | 'live_analysis' = awsGatewayReady
      ? 'live_analysis'
      : mode;
    if (awsGatewayReady && mode !== 'live_analysis') {
      userChoseModeRef.current = false;
      setMode('live_analysis');
    }

    setSelectedSample(null);
    setResult(null);
    setResultNote('');
    setProgress(0);
    setStages(createInitialStages(effectiveMode === 'live_analysis', s3Ready, s3Bucket, awsGatewayReady));
    setPreparingFile(true);
    setSelectedFile({
      name: file.name,
      originalSizeBytes: file.size,
      analysisMimeType: (file.type as 'image/jpeg' | 'image/png' | 'image/webp') || 'image/jpeg',
      analysisDataUrl: '',
      analysisBytes: 0,
      thumbnailDataUrl: '',
      previewObjectUrl: nextObjectUrl,
      width: 0,
      height: 0,
      optimized: false,
    });

    try {
      const prepared = await prepareImageUpload(file);
      if (seq !== fileSeqRef.current) {
        return;
      }
      setSelectedFile({
        name: prepared.name,
        originalSizeBytes: prepared.originalSizeBytes,
        analysisMimeType: prepared.analysisMimeType,
        analysisDataUrl: prepared.analysisDataUrl,
        analysisBytes: prepared.analysisBytes,
        thumbnailDataUrl: prepared.thumbnailDataUrl,
        previewObjectUrl: nextObjectUrl,
        width: prepared.width,
        height: prepared.height,
        optimized: prepared.optimized,
      });
    } catch (err) {
      if (seq !== fileSeqRef.current) return;
      revokePreviewUrl();
      setSelectedFile(null);
      setError(err instanceof Error ? err.message : 'Failed to prepare image for scanning.');
    } finally {
      if (seq === fileSeqRef.current) {
        setPreparingFile(false);
      }
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    void handleIncomingFile(file);
  }

  function handlePickSample(sample: SampleAsset) {
    fileSeqRef.current += 1;
    cancelActiveScan();
    revokePreviewUrl();
    clearInputValue();
    setPreparingFile(false);
    setError('');
    setSelectedFile(null);
    setSelectedSample(sample);
    setResult(null);
    setResultNote('');
    setProgress(0);
    setStages(createInitialStages(mode === 'live_analysis', s3Ready, s3Bucket, awsGatewayReady));
  }

  function handleModeChange(nextMode: 'demo_pipeline' | 'live_analysis') {
    userChoseModeRef.current = true;
    setMode(nextMode);
    setError('');
    if (!scanning) {
      setStages(createInitialStages(nextMode === 'live_analysis', s3Ready, s3Bucket, awsGatewayReady));
    }
  }

  async function runModerationPipeline() {
    if (preparingFile) {
      return;
    }
    if (!selectedFile && !selectedSample) {
      setError('Select a sample image or upload an image file first.');
      return;
    }
    if (selectedFile && !selectedFile.analysisDataUrl) {
      setError('Image is still preparing. Please try again in a moment.');
      return;
    }
    const effectiveMode: 'demo_pipeline' | 'live_analysis' =
      selectedFile && awsGatewayReady ? 'live_analysis' : mode;

    if (effectiveMode === 'live_analysis' && !liveAvailable) {
      setError('Live Vision Analysis is not configured on the server. Switch to Demo Pipeline Preview.');
      return;
    }

    cancelActiveScan();
    const scanSeq = ++scanSeqRef.current;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setError('');
    setResult(null);
    setResultNote('');
    setScanning(true);
    setProgress(22);

    const runningStages = createInitialStages(effectiveMode === 'live_analysis', s3Ready, s3Bucket, awsGatewayReady).map(
      (stage, idx) => {
        if (idx === 0) {
          return { ...stage, status: 'completed' as const, durationMs: 8 };
        }
        if (idx === 1 || idx === 2 || idx === 3) {
          return { ...stage, status: 'processing' as const };
        }
        return stage;
      }
    );
    setStages(runningStages);

    const apiStarted = performance.now();

    const requestBody = selectedFile
      ? {
          imageBase64: normalizeBase64Payload(selectedFile.analysisDataUrl),
          mimeType: selectedFile.analysisMimeType,
          mode: effectiveMode,
          fileName: selectedFile.name,
          fileSizeBytes: selectedFile.originalSizeBytes,
          thumbnailDataUrl: selectedFile.thumbnailDataUrl,
          thresholds,
        }
      : {
          mode: effectiveMode,
          sampleId: selectedSample?.id,
          thresholds,
        };

    try {
      // Fire the backend request immediately with zero artificial pre-wait.
      const response = await fetch('/api/moderate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(requestBody),
      });

      const rawText = await response.text();
      let payload: {
        record?: ModerationRecord;
        notification?: NotificationItem | null;
        recordsCount?: number;
        unreadNotifications?: number;
        note?: string;
        error?: string;
      } = {};
      try {
        payload = rawText ? JSON.parse(rawText) : {};
      } catch {
        payload = {
          error: response.ok
            ? 'Received an invalid response from the moderation server.'
            : `Moderation server error (HTTP ${response.status}).`,
        };
      }

      if (scanSeq !== scanSeqRef.current) return;

      if (!response.ok || !payload.record) {
        throw new Error(payload.error || 'Moderation pipeline request failed.');
      }

      const rec = payload.record;
      const apiMs = Math.max(1, Math.round(performance.now() - apiStarted));

      const completedStages = createInitialStages(effectiveMode === 'live_analysis', s3Ready, s3Bucket, awsGatewayReady).map(
        (stage, idx) => {
          switch (idx) {
            case 0:
              return { ...stage, status: 'completed' as const, durationMs: 8 };
            case 1:
              return {
                ...stage,
                status:
                  !rec.s3UploadedReal && rec.classification !== 'SAFE'
                    ? ('skipped' as const)
                    : ('completed' as const),
                durationMs: rec.s3UploadedReal ? apiMs : rec.classification !== 'SAFE' ? 0 : 12,
                detail: rec.s3UploadedReal
                  ? rec.s3Bucket === 'aws-lambda-s3'
                    ? rec.classification === 'SAFE'
                      ? `Confirmed SAFE S3 upload via AWS Lambda (${rec.s3Key}).`
                      : `Lambda returned S3 key (${rec.s3Key}). Update Lambda to store SAFE images only.`
                    : `Confirmed PutObject in Amazon S3 bucket "${rec.s3Bucket}".`
                  : rec.classification !== 'SAFE'
                    ? 'Skipped S3 upload — only SAFE images are stored in the bucket.'
                    : 'Simulated private S3 object key (configure AWS_S3_BUCKET to upload live).',
              };
            case 2:
              return {
                ...stage,
                status: 'completed' as const,
                durationMs: awsGatewayReady && effectiveMode === 'live_analysis' ? apiMs : 6,
                detail:
                  awsGatewayReady && effectiveMode === 'live_analysis'
                    ? `Confirmed POST /moderate response via AWS API Gateway.`
                    : stage.detail,
              };
            case 3:
              return {
                ...stage,
                status: 'completed' as const,
                durationMs: apiMs,
                detail:
                  effectiveMode === 'live_analysis'
                    ? `Real visual analysis complete (${rec.labels.length} label${rec.labels.length === 1 ? '' : 's'}).`
                    : `Demo simulation returned ${rec.labels.length} sample label${rec.labels.length === 1 ? '' : 's'}.`,
              };
            case 4:
              return {
                ...stage,
                status: 'completed' as const,
                durationMs: 2,
                detail: `Classified as ${rec.classification.replace('_', ' ')} (${rec.maxConfidence}%).`,
              };
            case 5:
              return {
                ...stage,
                status: 'completed' as const,
                durationMs: 4,
                detail: `Saved locally using DynamoDB key ${rec.imageId}.`,
              };
            case 6:
              return {
                ...stage,
                status: rec.snsAlertSent ? ('completed' as const) : ('skipped' as const),
                durationMs: rec.snsAlertSent ? 2 : 0,
                detail: rec.snsAlertSent
                  ? 'Simulated SNS alert pushed to local Alerts & SNS feed.'
                  : 'No alert required for SAFE image.',
              };
            default:
              return stage;
          }
        }
      );

      setStages(completedStages);
      setProgress(100);
      setResult(rec);
      setResultNote(payload.note || '');
      onScanComplete(rec, payload.note || '', {
        notification: payload.notification,
        recordsCount: payload.recordsCount,
        unreadNotifications: payload.unreadNotifications,
      });
    } catch (err) {
      if (controller.signal.aborted || scanSeq !== scanSeqRef.current) {
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to complete moderation scan.';
      setError(msg);
      setStages((prev) =>
        prev.map((s) => (s.status === 'processing' ? { ...s, status: 'error', detail: msg } : s))
      );
      setProgress(0);
    } finally {
      if (scanSeq === scanSeqRef.current) {
        abortControllerRef.current = null;
        setScanning(false);
      }
    }
  }

  const meta = result ? classificationMeta(result.classification) : null;
  const chartData =
    result?.labels.map((l) => ({
      name: l.name.length > 22 ? `${l.name.slice(0, 20)}...` : l.name,
      confidence: l.confidence,
      color: l.severity === 'HIGH' ? '#EF4444' : l.severity === 'MEDIUM' ? '#F59E0B' : '#22C55E',
    })) ?? [];

  return (
    <div className="space-y-6">
      {/* Header & Honest Mode Toggle */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[#F8FAFC]">
            Upload &amp; Image Scanner
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {awsGatewayReady
              ? 'Connected to your AWS API Gateway & Lambda backend (/moderate) for live image moderation and SAFE-only S3 storage. Queue records and SNS alerts remain local.'
              : 'Inspect images through the automated moderation pipeline. AWS S3, Lambda, DynamoDB, and SNS stages are simulated locally until AWS credentials are connected.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div
            role="group"
            aria-label="Analysis execution mode"
            className="inline-flex items-center p-1 rounded-lg bg-[#10172A] border border-slate-800"
          >
            <button
              type="button"
              onClick={() => handleModeChange('demo_pipeline')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'demo_pipeline'
                  ? 'bg-[#3B82F6] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Demo Pipeline Preview
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('live_analysis')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'live_analysis'
                  ? 'bg-[#22D3EE]/20 text-[#22D3EE]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Live Vision Analysis
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowThresholds((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 border border-slate-700/80 hover:border-slate-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Thresholds</span>
          </button>
        </div>
      </div>

      {/* Collapsible Threshold Sliders */}
      <AnimatePresence>
        {showThresholds && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="glass-panel rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <label htmlFor="threshold-review" className="text-slate-300 font-medium">
                    Manual Review Minimum Confidence
                  </label>
                  <span className="font-mono text-[#F59E0B] tabular-nums">
                    {thresholds.manualReviewMinConfidence}%
                  </span>
                </div>
                <input
                  id="threshold-review"
                  type="range"
                  min={25}
                  max={75}
                  value={thresholds.manualReviewMinConfidence}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setThresholds((t) => ({
                      ...t,
                      manualReviewMinConfidence: Math.min(v, t.inappropriateMinConfidence - 5),
                    }));
                  }}
                  className="w-full accent-[#F59E0B]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <label htmlFor="threshold-flag" className="text-slate-300 font-medium">
                    Inappropriate High-Risk Threshold
                  </label>
                  <span className="font-mono text-[#EF4444] tabular-nums">
                    {thresholds.inappropriateMinConfidence}%
                  </span>
                </div>
                <input
                  id="threshold-flag"
                  type="range"
                  min={60}
                  max={98}
                  value={thresholds.inappropriateMinConfidence}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setThresholds((t) => ({
                      ...t,
                      inappropriateMinConfidence: Math.max(v, t.manualReviewMinConfidence + 5),
                    }));
                  }}
                  className="w-full accent-[#EF4444]"
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Dropzone + Sample Selector + Run Button */}
        <div className="lg:col-span-7 space-y-5">
          {/* Drag-and-Drop Zone */}
          <div
            onDragEnter={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`relative rounded-2xl border-2 border-dashed transition-all overflow-hidden ${
              dragActive
                ? 'border-[#22D3EE] bg-[#22D3EE]/8 shadow-[0_0_32px_rgba(34,211,238,0.18)]'
                : previewUrl
                  ? 'border-slate-700/80 bg-[#10172A]/75'
                  : 'border-slate-700/70 bg-[#10172A]/45 hover:border-[#3B82F6]/60'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => handleIncomingFile(e.target.files?.[0])}
              className="sr-only"
              aria-label="Upload image file for moderation"
            />

            {!previewUrl ? (
              <div className="px-6 py-14 flex flex-col items-center text-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-[#3B82F6]/12 border border-[#3B82F6]/30 flex items-center justify-center">
                  <UploadCloud className="w-7 h-7 text-[#22D3EE]" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-semibold text-[#F8FAFC]">
                    Drop an image here or browse from your device
                  </h2>
                  <p className="text-xs text-slate-400">
                    Supports JPEG, PNG, and WebP &middot; Maximum size 10 MB
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="mt-1 px-5 py-2.5 text-sm font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Choose Image
                </button>
              </div>
            ) : (
              <div className="p-4 space-y-4">
                <div className="relative rounded-xl overflow-hidden bg-[#080B18] border border-slate-800 max-h-[380px] flex items-center justify-center">
                  <img
                    src={previewUrl}
                    alt={previewName || 'Selected preview'}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full max-h-[380px] object-contain"
                  />

                  {/* Lightweight laser scanning overlay (GPU transform/opacity only, no blur) */}
                  {scanning && (
                    <div className="absolute inset-0 bg-[#080B18]/40 pointer-events-none">
                      <div className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-[#22D3EE]/40 via-[#3B82F6]/15 to-transparent border-t-2 border-[#22D3EE] animate-laser-sweep" />
                      <div className="absolute inset-x-4 bottom-4 flex items-center justify-between px-4 py-2.5 rounded-lg bg-[#080B18]/92 border border-[#22D3EE]/40">
                        <span className="inline-flex items-center gap-2 text-xs font-medium text-[#22D3EE]">
                          <ScanLine className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>
                            {mode === 'live_analysis'
                              ? awsGatewayReady
                                ? 'Moderating image via AWS API Gateway...'
                                : 'Analyzing image content on server...'
                              : 'Running demo pipeline simulation...'}
                          </span>
                        </span>
                        <span className="font-mono text-xs text-[#F8FAFC] tabular-nums">{progress}%</span>
                      </div>
                    </div>
                  )}

                  {/* Subtle corner classification frame after result */}
                  {result && meta && !scanning && (
                    <div
                      className="pointer-events-none absolute inset-0 border-2 rounded-xl"
                      style={{ borderColor: `${meta.colorHex}80` }}
                    />
                  )}
                </div>

                {/* Selected File Info & Actions */}
                <div className="flex flex-wrap items-center justify-between gap-4 px-1">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileImage className="w-5 h-5 text-[#22D3EE] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#F8FAFC] truncate max-w-[260px]">
                        {previewName}
                      </div>
                      <div className="text-xs text-slate-400 font-mono tabular-nums">
                        {formatBytes(previewSize)}
                        {selectedFile?.optimized && selectedFile.analysisBytes > 0
                          ? ` -> ${formatBytes(selectedFile.analysisBytes)} optimized`
                          : ''}
                        {preparingFile ? ' · Preparing...' : selectedSample ? ' · Sample Asset' : ' · Local Upload'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                      className="px-3.5 py-2 text-xs font-medium text-slate-300 border border-slate-700 hover:border-slate-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={resetSelection}
                      className="p-2 text-slate-400 hover:text-[#F8FAFC] rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
                      aria-label="Clear selected image"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={runModerationPipeline}
                      disabled={scanning || preparingFile}
                      className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      {preparingFile ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span>Preparing...</span>
                        </>
                      ) : scanning ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span>Analyzing...</span>
                        </>
                      ) : (
                        <>
                          <ScanLine className="w-4 h-4" aria-hidden="true" />
                          <span>Run Moderation</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 text-sm text-[#FCA5A5]"
            >
              <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Quick-pick Sample Test Images */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Sample Test Images</h3>
              <span className="text-xs text-slate-400">One click to load safe, review, or flagged examples</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {SAMPLE_TEST_ASSETS.map((sample) => {
                const isSelected = selectedSample?.id === sample.id;
                const smMeta = classificationMeta(sample.expectedOutcome);
                return (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => handlePickSample(sample)}
                    className={`group text-left rounded-xl overflow-hidden border transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[#3B82F6] bg-[#10172A] shadow-[0_0_20px_rgba(59,130,246,0.18)]'
                        : 'border-slate-800 bg-[#10172A]/60 hover:border-slate-600'
                    }`}
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-[#080B18]">
                      <img
                        src={sample.imageUrl}
                        alt={sample.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                    <div className="p-3">
                      <div className="text-xs font-semibold text-[#F8FAFC] truncate">{sample.title}</div>
                      <div className="flex items-center justify-between text-[11px] mt-1">
                        <span className="text-slate-400 truncate">{sample.category}</span>
                        <span className={`${smMeta.textClass} font-medium shrink-0 ml-1`}>
                          {smMeta.label}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Real-Time Pipeline Progress */}
        <div className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">Pipeline Execution Trace</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {mode === 'live_analysis'
                  ? awsGatewayReady
                    ? 'Live AWS API Gateway, Lambda & S3 + local queue/alerts'
                    : 'Live vision step + simulated AWS storage/alerts'
                  : 'All AWS cloud stages simulated locally for demo'}
              </p>
            </div>
            <span className="font-mono text-xs text-[#22D3EE] tabular-nums">{progress}%</span>
          </div>

          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-[#3B82F6] via-[#22D3EE] to-[#8B5CF6]"
              initial={{ width: '0%' }}
              animate={{ width: `${progress}%` }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>

          <ol className="space-y-3">
            {stages.map((stage) => {
              const Icon = stageIcon(stage.id);
              const isDone = stage.status === 'completed';
              const isRunning = stage.status === 'processing';
              const isError = stage.status === 'error';
              const isSkipped = stage.status === 'skipped';

              return (
                <li
                  key={stage.id}
                  className={`flex items-start gap-3 p-3 rounded-xl border transition-colors ${
                    isRunning
                      ? 'border-[#22D3EE]/50 bg-[#22D3EE]/5'
                      : isError
                        ? 'border-[#EF4444]/40 bg-[#EF4444]/5'
                        : isDone
                          ? 'border-slate-800 bg-[#080B18]/65'
                          : 'border-slate-800/60 bg-[#080B18]/30'
                  }`}
                >
                  <div className="mt-0.5 shrink-0">
                    {isRunning ? (
                      <Loader2 className="w-4 h-4 text-[#22D3EE] animate-spin" aria-hidden="true" />
                    ) : isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-[#22C55E]" aria-hidden="true" />
                    ) : isError ? (
                      <AlertCircle className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
                    ) : (
                      <Icon className="w-4 h-4 text-slate-500" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-semibold ${
                          isSkipped ? 'text-slate-500' : 'text-[#F8FAFC]'
                        }`}
                      >
                        {stage.label}
                      </span>
                      {stage.durationMs > 0 && (
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                          {stage.durationMs} ms
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {stage.awsService}
                      <span aria-hidden="true"> &middot; </span>
                      <span
                        className={
                          stage.executionMode === 'server_ai'
                            ? 'text-[#22D3EE]'
                            : stage.executionMode === 'local_real'
                              ? 'text-[#22C55E]'
                              : 'text-[#F59E0B]'
                        }
                      >
                        {stage.executionMode === 'server_ai'
                          ? 'Live server AI'
                          : stage.executionMode === 'local_real'
                            ? 'Real local step'
                            : 'Simulated'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">{stage.detail}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      {/* Animated Classification Result Reveal */}
      <AnimatePresence>
        {result && meta && (
          <motion.section
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            aria-label="Moderation analysis results"
            className={`glass-panel rounded-2xl p-6 lg:p-7 border ${meta.borderClass} space-y-6`}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="font-mono text-slate-300">{result.imageId}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>{dataSourceText(result.dataSource)}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span className="font-mono tabular-nums">{result.processingTimeMs} ms</span>
                </div>
                <div className="text-2xl lg:text-3xl font-bold tracking-tight flex items-center gap-3">
                  <ClassificationLabel classification={result.classification} uppercase />
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">{result.summary}</p>
                <p className="text-xs text-slate-400">
                  Recommended action: <span className="text-slate-200">{result.recommendedAction}</span>
                </p>
                {resultNote && (
                  <p className="text-xs text-[#22D3EE]/90 pt-1">{resultNote}</p>
                )}
                <p className="font-mono text-[11px] text-slate-400 pt-0.5 break-all">
                  Amazon S3:{' '}
                  {result.s3UploadedReal
                    ? result.s3Bucket === 'aws-lambda-s3'
                      ? result.classification === 'SAFE'
                        ? 'Uploaded via AWS Lambda'
                        : 'Returned by Lambda (update Lambda to skip non-SAFE)'
                      : 'Uploaded (AES256)'
                    : result.classification !== 'SAFE'
                      ? 'Not stored (only SAFE images are saved)'
                      : 'Key prepared (local demo)'}
                  {!result.s3UploadedReal && result.classification !== 'SAFE' ? (
                    ''
                  ) : (
                    <>
                      {' '}
                      &middot;{' '}
                      {result.s3Bucket === 'aws-lambda-s3'
                        ? result.s3Key
                        : `${result.s3Bucket}/${result.s3Key}`}
                    </>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-6 shrink-0">
                <ConfidenceGauge
                  value={result.maxConfidence}
                  label="Confidence"
                  color={meta.colorHex}
                  sublabel={meta.label}
                />
                <ConfidenceGauge
                  value={result.riskScore}
                  label="Risk Score"
                  color={result.riskScore >= 80 ? '#EF4444' : result.riskScore >= 40 ? '#F59E0B' : '#22C55E'}
                  sublabel="0–100"
                  unit=""
                />
              </div>
            </div>

            {/* Labels Breakdown Chart + Table */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-5 border-t border-slate-800/80">
              <div className="lg:col-span-6 space-y-3">
                <h3 className="text-sm font-semibold text-[#F8FAFC]">Confidence Breakdown</h3>
                <div className="h-[220px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} layout="vertical" margin={{ top: 4, right: 20, bottom: 4, left: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" horizontal={false} />
                      <XAxis type="number" domain={[0, 100]} stroke="#64748B" fontSize={11} unit="%" />
                      <YAxis type="category" dataKey="name" width={132} stroke="#94A3B8" fontSize={11} />
                      <Tooltip
                        cursor={{ fill: 'rgba(59,130,246,0.08)' }}
                        contentStyle={{
                          backgroundColor: '#0B1120',
                          borderColor: 'rgba(148,163,184,0.2)',
                          borderRadius: 10,
                          fontSize: 12,
                          color: '#F8FAFC',
                        }}
                      />
                      <Bar dataKey="confidence" radius={[0, 6, 6, 0]} barSize={20} isAnimationActive={false}>
                        {chartData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-6 space-y-3">
                <h3 className="text-sm font-semibold text-[#F8FAFC]">Detected Moderation Labels</h3>
                <div className="divide-y divide-slate-800/80 border border-slate-800/80 rounded-xl overflow-hidden bg-[#080B18]/50">
                  {result.labels.map((label, idx) => (
                    <div key={`${label.name}-${idx}`} className="px-4 py-3 flex items-start justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium text-[#F8FAFC]">{label.name}</div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {label.parentName} &middot; Level {label.taxonomyLevel} &middot; {label.severity}
                        </div>
                        {label.note && <p className="text-xs text-slate-500 mt-1">{label.note}</p>}
                      </div>
                      <span className="font-mono text-sm font-semibold text-[#F8FAFC] tabular-nums shrink-0">
                        {label.confidence.toFixed(1)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-800/80">
              <button
                type="button"
                onClick={() => setShowJson((v) => !v)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-300 border border-slate-700 hover:border-slate-500 rounded-lg transition-colors cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5 text-[#22D3EE]" aria-hidden="true" />
                <span>{showJson ? 'Hide DynamoDB Schema JSON' : 'Inspect DynamoDB Schema JSON'}</span>
              </button>

              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-xs text-[#22C55E]">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  Saved to local Moderation Queue
                </span>
                <button
                  type="button"
                  onClick={() => onOpenInQueue(result)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Review in Queue</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {showJson && (
              <pre className="p-4 rounded-xl bg-[#040711] border border-slate-800 font-mono text-xs text-slate-300 overflow-x-auto max-h-72">
                {JSON.stringify(
                  {
                    imageId: result.imageId,
                    fileName: result.fileName,
                    dataSource: result.dataSource,
                    s3Bucket: result.s3Bucket,
                    s3Key: result.s3Key,
                    s3UploadedReal: Boolean(result.s3UploadedReal),
                    classification: result.classification,
                    maxConfidence: result.maxConfidence,
                    riskScore: result.riskScore,
                    reviewStatus: result.reviewStatus,
                    awsPipelineState: result.awsPipelineState,
                    snsAlertSent: result.snsAlertSent,
                    snsMessageId: result.snsMessageId,
                    labels: result.labels,
                    processingTimeMs: result.processingTimeMs,
                    timestamp: result.timestamp,
                  },
                  null,
                  2
                )}
              </pre>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
