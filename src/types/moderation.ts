export type Classification = 'SAFE' | 'MANUAL_REVIEW' | 'INAPPROPRIATE';

export type DataSource = 'seed' | 'demo_pipeline' | 'live_analysis';

export type ReviewStatus = 'AUTO_CLEARED' | 'PENDING_REVIEW' | 'APPROVED_SAFE' | 'CONFIRMED_FLAGGED';

export type LabelSeverity = 'LOW' | 'MEDIUM' | 'HIGH';

export interface ModerationLabel {
  name: string;
  parentName: string;
  confidence: number; // 0 - 100
  severity: LabelSeverity;
  taxonomyLevel: number;
  note?: string;
}

export interface PipelineStageState {
  id: 'upload' | 's3' | 'lambda' | 'rekognition' | 'classification' | 'dynamodb' | 'sns';
  label: string;
  awsService: string;
  executionMode: 'local_real' | 'server_ai' | 'simulated_aws';
  status: 'pending' | 'processing' | 'completed' | 'skipped' | 'error';
  detail: string;
  durationMs: number;
}

export interface ModerationRecord {
  imageId: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  imageUrl: string;
  s3Bucket: string;
  s3Key: string;
  classification: Classification;
  maxConfidence: number;
  riskScore: number;
  labels: ModerationLabel[];
  summary: string;
  recommendedAction: string;
  dataSource: DataSource;
  awsPipelineState: 'SIMULATED_LOCAL' | 'LIVE_ANALYSIS_LOCAL_STORE' | 'S3_UPLOADED_LOCAL_STORE';
  s3UploadedReal?: boolean;
  s3UploadNote?: string;
  snsAlertSent: boolean;
  snsMessageId: string | null;
  reviewStatus: ReviewStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  processingTimeMs: number;
  timestamp: string;
}

export interface NotificationItem {
  id: string;
  imageId: string;
  fileName: string;
  classification: Classification;
  maxConfidence: number;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  channel: 'SNS_EMAIL' | 'SNS_WEBHOOK' | 'ADMIN_QUEUE';
  topicArn: string;
  message: string;
  simulated: boolean;
  read: boolean;
  timestamp: string;
}

export interface ThresholdConfig {
  inappropriateMinConfidence: number; // default 80
  manualReviewMinConfidence: number; // default 50
}

export interface SampleAsset {
  id: string;
  title: string;
  fileName: string;
  category: string;
  description: string;
  expectedOutcome: Classification;
  imageUrl: string;
  mimeType: string;
  fileSizeBytes: number;
  demoLabels: ModerationLabel[];
  demoSummary: string;
}

export interface AwsBlueprint {
  id: string;
  title: string;
  fileName: string;
  language: string;
  service: string;
  description: string;
  content: string;
}

export interface HealthStatus {
  status: 'ok';
  awsConfigured: boolean;
  s3Configured: boolean;
  awsApiGatewayConfigured?: boolean;
  awsApiGatewayEndpoint?: string | null;
  s3Bucket: string | null;
  awsRegion: string;
  storageMode: 'local_json_dynamodb_schema';
  visionEngineAvailable: boolean;
  visionEngineLabel: string;
  recordsCount: number;
  unreadNotifications: number;
}

export interface AdminSession {
  signedIn: boolean;
  id?: string;
  name: string;
  email: string;
  role: 'Lead Moderator' | 'Cloud Architect' | 'BTech Reviewer';
  sessionType: 'server_auth';
}

export type AppView = 'landing' | 'dashboard' | 'auth';
export type AuthMode = 'signin' | 'signup';
export type DashboardTab = 'overview' | 'scanner' | 'queue' | 'alerts' | 'architecture';
