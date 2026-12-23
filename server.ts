import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { GoogleGenAI } from '@google/genai';
import {
  normalizeEmail,
  validateSignInForm,
  validateSignUpForm,
} from './src/utils/authRules';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  type SessionTokenPayload,
} from './src/utils/authServer';
import type {
  Classification,
  ModerationLabel,
  ModerationRecord,
  NotificationItem,
  ReviewStatus,
} from './src/types/moderation';
import {
  buildDynamoDbItem,
  validateImageFile,
} from './src/utils/moderationRules';
import {
  MAX_STORED_PREVIEW_CHARS,
  pickStoredPreviewUrl,
} from './src/utils/imageOptimize';
import {
  buildAwsModerateRequest,
  DEFAULT_AWS_MODERATE_API_URL,
  formatAwsEndpointHost,
  formatAwsGatewayError,
  mapAwsLambdaModerationResponse,
  validateAwsGatewayUrl,
  type AwsLambdaResponsePayload,
} from './src/utils/awsGatewayMapper';
import { AWS_BLUEPRINTS } from './src/data/blueprints';
import {
  createInitialSeedNotifications,
  createInitialSeedRecords,
  SAMPLE_TEST_ASSETS,
} from './src/data/seedData';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Initialize server-side Gemini client when key is configured
const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || '';
const ai = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const awsRegion = process.env.AWS_REGION?.trim() || '';
const awsS3Bucket = process.env.AWS_S3_BUCKET?.trim() || '';
const awsAccessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim() || '';
const awsSecretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim() || '';

const awsConfigured = Boolean(awsAccessKeyId && awsSecretAccessKey && awsRegion);
const s3Configured = Boolean(awsConfigured && awsS3Bucket);

const rawAwsModerateApiUrl =
  process.env.AWS_MODERATE_API_URL?.trim() || DEFAULT_AWS_MODERATE_API_URL;
const awsModerateApiUrl = validateAwsGatewayUrl(rawAwsModerateApiUrl);
const awsModerateApiHost = formatAwsEndpointHost(awsModerateApiUrl);
const AWS_GATEWAY_TIMEOUT_MS = 45_000;

const s3Client = s3Configured
  ? new S3Client({
      region: awsRegion,
      credentials: {
        accessKeyId: awsAccessKeyId,
        secretAccessKey: awsSecretAccessKey,
      },
    })
  : null;

const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const revokedTokenIds = new Set<string>();

interface StoredUser {
  id: string;
  name: string;
  email: string;
  role: 'Lead Moderator' | 'Cloud Architect' | 'BTech Reviewer';
  passwordHash: string;
  createdAt: string;
}

interface StoreSchema {
  records: ModerationRecord[];
  notifications: NotificationItem[];
  users: StoredUser[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'moderai-store.json');
const STORE_TMP_PATH = path.join(DATA_DIR, 'moderai-store.json.tmp');

let saveQueue: Promise<void> = Promise.resolve();

function compactRecordPreview(record: ModerationRecord): ModerationRecord {
  if (
    typeof record.imageUrl === 'string' &&
    record.imageUrl.startsWith('data:image/') &&
    record.imageUrl.length > MAX_STORED_PREVIEW_CHARS
  ) {
    return { ...record, imageUrl: '' };
  }
  return record;
}

function loadStore(): StoreSchema {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8')) as Partial<StoreSchema>;
      if (Array.isArray(parsed.records) && Array.isArray(parsed.notifications)) {
        const compacted = parsed.records.map(compactRecordPreview);
        const didCompact = compacted.some((r, idx) => r !== parsed.records![idx]);
        const loaded: StoreSchema = {
          records: compacted,
          notifications: parsed.notifications,
          users: Array.isArray(parsed.users) ? parsed.users : [],
        };
        if (didCompact) {
          saveStore(loaded);
        }
        return loaded;
      }
    }
  } catch (err) {
    console.warn('Could not read local store; regenerating seed dataset:', err);
  }
  const records = createInitialSeedRecords();
  const notifications = createInitialSeedNotifications(records);
  const initial: StoreSchema = { records, notifications, users: [] };
  saveStore(initial);
  return initial;
}

async function flushStoreAsync(data: StoreSchema): Promise<void> {
  const payload = JSON.stringify(data);
  const run = saveQueue
    .catch(() => {})
    .then(async () => {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      await fs.promises.writeFile(STORE_TMP_PATH, payload, 'utf-8');
      await fs.promises.rename(STORE_TMP_PATH, STORE_PATH);
    });
  saveQueue = run;
  try {
    await run;
  } catch (err) {
    console.warn('Failed to persist local store:', err);
  }
}

function saveStore(data: StoreSchema): void {
  void flushStoreAsync(data);
}

const store = loadStore();

function appendNotificationForRecord(record: ModerationRecord): NotificationItem | null {
  if (record.classification === 'SAFE') return null;
  const note: NotificationItem = {
    id: `notif-${crypto.randomUUID().slice(0, 8)}`,
    imageId: record.imageId,
    fileName: record.fileName,
    classification: record.classification,
    maxConfidence: record.maxConfidence,
    severity: record.classification === 'INAPPROPRIATE' ? 'CRITICAL' : 'WARNING',
    channel: record.classification === 'INAPPROPRIATE' ? 'SNS_EMAIL' : 'ADMIN_QUEUE',
    topicArn: 'arn:aws:sns:us-east-1:000000000000:moderai-flagged-alerts (demo)',
    message:
      record.classification === 'INAPPROPRIATE'
        ? `Flagged ${record.fileName} (${record.maxConfidence}% confidence). Primary trigger: ${record.labels[0]?.name ?? 'Policy Flag'}.`
        : `Queued ${record.fileName} for manual review (${record.maxConfidence}% confidence). Primary trigger: ${record.labels[0]?.name ?? 'Contextual Review'}.`,
    simulated: true,
    read: false,
    timestamp: record.timestamp,
  };
  store.notifications.unshift(note);
  store.notifications = store.notifications.slice(0, 50);
  return note;
}

const ALLOWED_CLASSIFICATIONS = new Set<Classification>(['SAFE', 'MANUAL_REVIEW', 'INAPPROPRIATE']);
const ALLOWED_REVIEW_STATUS = new Set<ReviewStatus>([
  'AUTO_CLEARED',
  'PENDING_REVIEW',
  'APPROVED_SAFE',
  'CONFIRMED_FLAGGED',
]);

const VISION_MODELS = ['gemini-helium', 'gemini-3.5-flash-lite'] as const;
const VISION_TIMEOUT_MS = 18_000;

async function callWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('Live visual analysis timed out.');
          (err as Error & { statusCode?: number }).statusCode = 504;
          reject(err);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function analyzeImageWithCloudVision(params: {
  base64Data: string;
  mimeType: string;
}): Promise<{ labels: ModerationLabel[]; summary: string }> {
  if (!ai) {
    const err = new Error('Live image analysis is not configured on the server.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const prompt = `You are an automated image content moderation engine modeled on AWS Rekognition DetectModerationLabels taxonomy.
Inspect the provided image carefully and identify any safety risks across these categories:
Explicit Nudity, Suggestive, Violence, Visually Disturbing, Rude Gestures, Drugs & Tobacco, Alcohol, Gambling, Hate Symbols, Weapons & Gear.

Be objective, accurate, and conservative:
- If the image is completely safe (nature, everyday objects, safe portraits, food, architecture, clean graphics), return one label: {"name": "Safe Content", "parentName": "Clean Media", "confidence": 95-99, "severity": "LOW", "taxonomyLevel": 1, "note": "..."}.
- If ambiguous, suggestive, contains alcohol signage, smoking, theatrical props, or mild risk, return relevant labels with severity "MEDIUM" and realistic confidence (50-79).
- If clearly depicting explicit violence, weapons used threateningly, nudity, hate symbols, or severe danger, return relevant labels with severity "HIGH" and confidence (80-99).

Return strictly JSON matching the provided schema.`;

  let lastError: unknown = null;
  let text: string | undefined;

  for (const model of VISION_MODELS) {
    try {
      const interaction = await callWithTimeout(
        ai.interactions.create({
          model,
          input: [
            {
              type: 'image',
              mime_type: params.mimeType,
              data: params.base64Data,
            },
            {
              type: 'text',
              text: prompt,
            },
          ],
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                summary: {
                  type: 'string',
                  description: 'One concise objective sentence summarizing the moderation finding.',
                },
                labels: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      name: { type: 'string' },
                      parentName: { type: 'string' },
                      confidence: { type: 'number' },
                      severity: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH'] },
                      taxonomyLevel: { type: 'integer' },
                      note: { type: 'string' },
                    },
                    required: ['name', 'parentName', 'confidence', 'severity', 'taxonomyLevel'],
                  },
                },
              },
              required: ['summary', 'labels'],
            },
          },
        }),
        VISION_TIMEOUT_MS
      );

      const candidate = interaction.output_text?.trim();
      if (candidate) {
        text = candidate;
        break;
      }
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('429') ||
        msg.includes('high demand') ||
        msg.includes('timed out') ||
        msg.includes('UNAVAILABLE');
      console.warn(`Live vision attempt failed (${model}):`, msg.slice(0, 140));
      if (!isTransient) break;
    }
  }

  if (!text) {
    const rawMsg = lastError instanceof Error ? lastError.message : '';
    const isBusy =
      rawMsg.includes('503') ||
      rawMsg.includes('429') ||
      rawMsg.includes('high demand') ||
      rawMsg.includes('timed out') ||
      rawMsg.includes('UNAVAILABLE');
    const err = new Error(
      isBusy
        ? 'Live visual analysis is temporarily busy. Please try again in a moment or use Demo Pipeline Preview.'
        : 'Live visual analysis could not complete for this image. Please try another image or Demo Pipeline Preview.'
    );
    (err as Error & { statusCode?: number }).statusCode = isBusy ? 503 : 502;
    throw err;
  }

  const parsed = JSON.parse(text) as { summary?: string; labels?: ModerationLabel[] };
  if (!parsed || !Array.isArray(parsed.labels)) {
    throw new Error('Analysis engine returned unexpected response structure.');
  }

  const sanitizedLabels: ModerationLabel[] = parsed.labels.slice(0, 8).map((l) => ({
    name: String(l.name || 'Content Label').slice(0, 64),
    parentName: String(l.parentName || 'General').slice(0, 64),
    confidence: Math.max(0, Math.min(100, Number(l.confidence) || 0)),
    severity: l.severity === 'HIGH' || l.severity === 'MEDIUM' ? l.severity : 'LOW',
    taxonomyLevel: Number.isInteger(l.taxonomyLevel) ? l.taxonomyLevel : 1,
    note: l.note ? String(l.note).slice(0, 180) : undefined,
  }));

  return {
    summary: String(parsed.summary || 'Image content inspection completed.').slice(0, 280),
    labels: sanitizedLabels,
  };
}

async function analyzeImageWithAwsGateway(params: {
  base64Data: string;
  mimeType: string;
}): Promise<{
  imageId: string | null;
  s3Key: string | null;
  classification: Classification;
  labels: ModerationLabel[];
  summary: string;
}> {
  if (!awsModerateApiUrl) {
    const err = new Error('AWS API Gateway moderation endpoint is not configured.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const reqPayload = buildAwsModerateRequest({
    imageBase64: params.base64Data,
    mimeType: params.mimeType,
  });
  if (!reqPayload.ok) {
    const err = new Error(reqPayload.error);
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AWS_GATEWAY_TIMEOUT_MS);

  let upstreamRes: globalThis.Response;
  try {
    upstreamRes = await fetch(awsModerateApiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(reqPayload.payload),
      signal: controller.signal,
    });
  } catch (fetchErr) {
    const isTimeout = fetchErr instanceof Error && fetchErr.name === 'AbortError';
    const err = new Error(formatAwsGatewayError({ isTimeout }));
    (err as Error & { statusCode?: number }).statusCode = isTimeout ? 504 : 502;
    throw err;
  } finally {
    clearTimeout(timer);
  }

  const rawText = await upstreamRes.text();
  let parsedBody: AwsLambdaResponsePayload | null = null;
  try {
    parsedBody = rawText ? (JSON.parse(rawText) as AwsLambdaResponsePayload) : null;
  } catch {
    parsedBody = null;
  }

  if (!upstreamRes.ok) {
    const bodyError =
      (typeof parsedBody?.error === 'string' && parsedBody.error) ||
      (typeof parsedBody?.message === 'string' && parsedBody.message) ||
      undefined;
    const statusCode =
      upstreamRes.status >= 400 && upstreamRes.status < 500
        ? upstreamRes.status
        : upstreamRes.status === 503 || upstreamRes.status === 504
          ? upstreamRes.status
          : 502;
    const err = new Error(formatAwsGatewayError({ status: upstreamRes.status, bodyError }));
    (err as Error & { statusCode?: number }).statusCode = statusCode;
    throw err;
  }

  if (!parsedBody) {
    const err = new Error('AWS moderation backend returned an invalid JSON response.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  const mapped = mapAwsLambdaModerationResponse(parsedBody);
  if (!mapped.ok) {
    const err = new Error(mapped.error);
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  return {
    imageId: mapped.data.imageId,
    s3Key: mapped.data.s3Key,
    classification: mapped.data.classification,
    labels: mapped.data.labels,
    summary: mapped.data.summary,
  };
}

const ALLOWED_ROLES = new Set<StoredUser['role']>([
  'Lead Moderator',
  'Cloud Architect',
  'BTech Reviewer',
]);

interface AuthenticatedRequest extends Request {
  user?: SessionTokenPayload;
}

function getBearerPayload(req: Request): SessionTokenPayload | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token, SESSION_SECRET);
  if (!payload || revokedTokenIds.has(payload.jti)) return null;
  return payload;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const payload = getBearerPayload(req);
  if (!payload) {
    res.status(401).json({ error: 'Please sign in to perform administrator review actions.' });
    return;
  }
  req.user = payload;
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      awsConfigured,
      s3Configured,
      awsApiGatewayConfigured: Boolean(awsModerateApiUrl),
      awsApiGatewayEndpoint: awsModerateApiHost,
      s3Bucket: s3Configured ? awsS3Bucket : null,
      awsRegion: awsRegion || (awsModerateApiUrl ? 'ap-southeast-2 (API Gateway)' : 'us-east-1 (template)'),
      storageMode: 'local_json_dynamodb_schema',
      visionEngineAvailable: Boolean(awsModerateApiUrl || ai),
      visionEngineLabel: awsModerateApiUrl
        ? `AWS API Gateway connected (${awsModerateApiHost})`
        : ai
          ? s3Configured
            ? 'Amazon S3 connected + server-side vision analysis ready'
            : 'Live server-side vision analysis ready (S3 & Rekognition not connected)'
          : 'Demo pipeline mode (AWS services not connected)',
      recordsCount: store.records.length,
      unreadNotifications: store.notifications.filter((n) => !n.read).length,
    });
  });

  // Authentication Endpoints
  app.post('/api/auth/signup', (req, res) => {
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
    const rawConfirm = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : rawPassword;
    const rawRole = typeof req.body?.role === 'string' ? req.body.role : 'BTech Reviewer';

    const validationError = validateSignUpForm({
      name: rawName,
      email: rawEmail,
      password: rawPassword,
      confirmPassword: rawConfirm,
    });
    if (validationError) {
      res.status(400).json({ error: validationError });
      return;
    }

    const email = normalizeEmail(rawEmail);
    if (store.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
      return;
    }

    const role: StoredUser['role'] = ALLOWED_ROLES.has(rawRole as StoredUser['role'])
      ? (rawRole as StoredUser['role'])
      : 'BTech Reviewer';

    const user: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name: rawName.slice(0, 80),
      email,
      role,
      passwordHash: hashPassword(rawPassword),
      createdAt: new Date().toISOString(),
    };

    store.users.push(user);
    saveStore(store);

    const token = signSessionToken(
      { sub: user.id, email: user.email, name: user.name, role: user.role },
      SESSION_SECRET
    );

    res.status(201).json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        sessionType: 'server_auth' as const,
      },
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';

    const validationError = validateSignInForm({ email: rawEmail, password: rawPassword });
    if (validationError) {
      res.status(400).json({ error: validationError });
      return;
    }

    const email = normalizeEmail(rawEmail);
    const user = store.users.find((u) => u.email === email);
    if (!user || !verifyPassword(rawPassword, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signSessionToken(
      { sub: user.id, email: user.email, name: user.name, role: user.role },
      SESSION_SECRET
    );

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        sessionType: 'server_auth' as const,
      },
    });
  });

  app.get('/api/auth/me', (req, res) => {
    const payload = getBearerPayload(req);
    if (!payload) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }
    res.json({
      user: {
        id: payload.sub,
        name: payload.name,
        email: payload.email,
        role: payload.role,
        sessionType: 'server_auth' as const,
      },
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const payload = getBearerPayload(req);
    if (payload) {
      revokedTokenIds.add(payload.jti);
    }
    res.json({ signedOut: true });
  });

  app.get('/api/records', (req, res) => {
    const classificationFilter = String(req.query.classification || '').toUpperCase();
    let list = [...store.records];
    if (ALLOWED_CLASSIFICATIONS.has(classificationFilter as Classification)) {
      list = list.filter((r) => r.classification === classificationFilter);
    }
    res.json({ records: list, storageMode: 'local_json_dynamodb_schema' });
  });

  app.patch('/api/records/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    const idx = store.records.findIndex((r) => r.imageId === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Moderation record not found.' });
      return;
    }

    const { reviewStatus, reviewNote, classification } = req.body ?? {};
    const existing = store.records[idx];
    const nextReviewStatus: ReviewStatus =
      reviewStatus && ALLOWED_REVIEW_STATUS.has(reviewStatus)
        ? reviewStatus
        : existing.reviewStatus;
    const nextClassification: Classification =
      classification && ALLOWED_CLASSIFICATIONS.has(classification)
        ? classification
        : existing.classification;

    const updated: ModerationRecord = {
      ...existing,
      reviewStatus: nextReviewStatus,
      classification: nextClassification,
      reviewedBy: req.user ? `${req.user.name} (${req.user.role})` : existing.reviewedBy,
      reviewedAt: new Date().toISOString(),
      reviewNote: typeof reviewNote === 'string' ? reviewNote.trim().slice(0, 400) : existing.reviewNote,
    };

    store.records[idx] = updated;
    saveStore(store);
    res.json({ record: updated });
  });

  app.delete('/api/records/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    const target = store.records.find((r) => r.imageId === id);
    if (!target) {
      res.status(404).json({ error: 'Moderation record not found.' });
      return;
    }
    if (s3Client && target.s3UploadedReal && target.s3Bucket === awsS3Bucket) {
      try {
        await s3Client.send(
          new DeleteObjectCommand({ Bucket: awsS3Bucket, Key: target.s3Key })
        );
      } catch (err) {
        console.warn('S3 delete skipped:', err instanceof Error ? err.message : err);
      }
    }
    store.records = store.records.filter((r) => r.imageId !== id);
    store.notifications = store.notifications.filter((n) => n.imageId !== id);
    saveStore(store);
    res.json({ deleted: true, imageId: id });
  });

  app.get('/api/notifications', (_req, res) => {
    res.json({ notifications: store.notifications });
  });

  app.patch('/api/notifications/:id/read', requireAuth, (req, res) => {
    const item = store.notifications.find((n) => n.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    item.read = true;
    saveStore(store);
    res.json({ notification: item });
  });

  app.post('/api/notifications/mark-all-read', requireAuth, (_req, res) => {
    for (const n of store.notifications) {
      n.read = true;
    }
    saveStore(store);
    res.json({ notifications: store.notifications });
  });

  app.get('/api/blueprints', (_req, res) => {
    res.json({ blueprints: AWS_BLUEPRINTS });
  });

  app.post('/api/moderate', async (req, res) => {
    const started = Date.now();
    const {
      mode,
      sampleId,
      fileName,
      mimeType,
      fileSizeBytes,
      imageDataUrl,
      imageBase64,
      thumbnailDataUrl,
      thresholds,
    } = req.body ?? {};

    const hasDirectBase64 = typeof imageBase64 === 'string' && imageBase64.trim().length > 0;
    const executionMode: 'demo_pipeline' | 'live_analysis' =
      mode === 'demo_pipeline'
        ? 'demo_pipeline'
        : mode === 'live_analysis' || (hasDirectBase64 && awsModerateApiUrl)
          ? 'live_analysis'
          : 'demo_pipeline';

    const imageId = `mod-${new Date().getUTCFullYear()}-${crypto.randomUUID().slice(0, 8)}`;

    try {
      const defaultExt =
        mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
      let resolvedFileName = String(fileName || `uploaded-image.${defaultExt}`).slice(0, 120);
      let resolvedMime = String(mimeType || 'image/jpeg');
      let resolvedSize = Number(fileSizeBytes) || 0;
      let resolvedPreviewUrl = '';
      let labels: ModerationLabel[] = [];
      let summary = '';
      let awsHandled = false;
      let awsImageId: string | null = null;
      let awsS3Key: string | null = null;

      if (sampleId) {
        const sample = SAMPLE_TEST_ASSETS.find((s) => s.id === sampleId);
        if (!sample) {
          res.status(400).json({ error: 'Unknown sample image identifier.' });
          return;
        }
        resolvedFileName = sample.fileName;
        resolvedMime = sample.mimeType;
        resolvedSize = sample.fileSizeBytes;
        resolvedPreviewUrl = sample.imageUrl;

        if (executionMode === 'live_analysis') {
          const safeBase = path.resolve(process.cwd(), 'src', 'assets', 'images') + path.sep;
          const diskPath = path.resolve(process.cwd(), sample.imageUrl.replace(/^\//, ''));
          if (!diskPath.startsWith(safeBase) || !fs.existsSync(diskPath)) {
            res.status(404).json({ error: 'Sample asset could not be read from disk for live analysis.' });
            return;
          }
          const base64Data = fs.readFileSync(diskPath).toString('base64');
          if (awsModerateApiUrl) {
            const awsResult = await analyzeImageWithAwsGateway({
              base64Data,
              mimeType: resolvedMime,
            });
            labels = awsResult.labels;
            summary = awsResult.summary;
            awsHandled = true;
            awsImageId = awsResult.imageId;
            awsS3Key = awsResult.s3Key;
          } else {
            const analysis = await analyzeImageWithCloudVision({
              base64Data,
              mimeType: resolvedMime,
            });
            labels = analysis.labels;
            summary = analysis.summary;
          }
        } else {
          labels = sample.demoLabels;
          summary = sample.demoSummary;
        }
      } else {
        let base64Data = '';
        let previewCandidate = '';

        if (hasDirectBase64) {
          const rawInput = imageBase64.trim();
          const dataUriMatch = rawInput.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/i);
          if (dataUriMatch) {
            resolvedMime = dataUriMatch[1].toLowerCase();
            base64Data = dataUriMatch[2].replace(/\s+/g, '');
          } else {
            resolvedMime = String(mimeType || '').trim().toLowerCase();
            base64Data = rawInput.replace(/\s+/g, '');
          }
          previewCandidate =
            typeof thumbnailDataUrl === 'string' && thumbnailDataUrl.startsWith('data:image/')
              ? thumbnailDataUrl
              : `data:${resolvedMime};base64,${base64Data}`;
        } else if (typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/')) {
          const match = imageDataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/i);
          if (!match) {
            res.status(400).json({ error: 'Malformed base64 image payload. Use JPEG, PNG, or WebP.' });
            return;
          }
          resolvedMime = match[1].toLowerCase();
          base64Data = match[2].replace(/\s+/g, '');
          previewCandidate = imageDataUrl;
        } else {
          res.status(400).json({ error: 'Please select a valid PNG, JPEG, or WebP image file to analyze.' });
          return;
        }

        if (!base64Data) {
          res.status(400).json({ error: 'Selected image data is empty. Please choose a valid image file.' });
          return;
        }

        if (!resolvedSize) {
          const pad = base64Data.endsWith('==') ? 2 : base64Data.endsWith('=') ? 1 : 0;
          resolvedSize = Math.max(0, Math.floor((base64Data.length * 3) / 4) - pad);
        }

        const validation = validateImageFile({
          name: resolvedFileName,
          type: resolvedMime,
          size: resolvedSize,
        });
        if (!validation.valid) {
          res.status(400).json({ error: validation.error });
          return;
        }

        // Store only the compact thumbnail preview to keep JSON store and React state fast.
        resolvedPreviewUrl = pickStoredPreviewUrl({
          thumbnailDataUrl,
          imageDataUrl: previewCandidate,
        });

        if (executionMode === 'live_analysis') {
          if (awsModerateApiUrl) {
            const awsResult = await analyzeImageWithAwsGateway({
              base64Data,
              mimeType: resolvedMime,
            });
            labels = awsResult.labels;
            summary = awsResult.summary;
            awsHandled = true;
            awsImageId = awsResult.imageId;
            awsS3Key = awsResult.s3Key;
          } else {
            const analysis = await analyzeImageWithCloudVision({
              base64Data,
              mimeType: resolvedMime,
            });
            labels = analysis.labels;
            summary = analysis.summary;
          }
        } else {
          // Deterministic demo preview clearly labeled as simulated pipeline output
          const nameLower = resolvedFileName.toLowerCase();
          if (nameLower.includes('fire') || nameLower.includes('weapon') || nameLower.includes('flag') || nameLower.includes('alert') || nameLower.includes('flare')) {
            labels = [
              { name: 'Simulated High-Risk Trigger', parentName: 'Demo Policy Rule', confidence: 88.5, severity: 'HIGH', taxonomyLevel: 2, note: 'Filename matched demo simulation rule.' },
            ];
            summary = 'Demo simulation only: filename rule triggered INAPPROPRIATE preview. Switch to Live Image Analysis for real visual inspection.';
          } else if (nameLower.includes('night') || nameLower.includes('crowd') || nameLower.includes('review') || nameLower.includes('market') || nameLower.includes('party')) {
            labels = [
              { name: 'Simulated Contextual Cue', parentName: 'Demo Policy Rule', confidence: 64.2, severity: 'MEDIUM', taxonomyLevel: 2, note: 'Filename matched demo review rule.' },
            ];
            summary = 'Demo simulation only: routed to MANUAL REVIEW preview. Switch to Live Image Analysis for real visual inspection.';
          } else {
            labels = [
              { name: 'Safe Content (Demo)', parentName: 'Clean Media', confidence: 96.4, severity: 'LOW', taxonomyLevel: 1, note: 'Simulated clean pass.' },
            ];
            summary = 'Demo simulation only: no real AWS Rekognition call occurred. Switch to Live Image Analysis to inspect pixels with server-side vision AI.';
          }
        }
      }

      const safeThresholds =
        awsHandled
          ? undefined
          : thresholds &&
              typeof thresholds.inappropriateMinConfidence === 'number' &&
              typeof thresholds.manualReviewMinConfidence === 'number'
            ? {
                inappropriateMinConfidence: Math.max(55, Math.min(99, thresholds.inappropriateMinConfidence)),
                manualReviewMinConfidence: Math.max(20, Math.min(85, thresholds.manualReviewMinConfidence)),
              }
            : undefined;

      const processingTimeMs = Math.max(1, Date.now() - started);
      const finalImageId = awsImageId || imageId;

      const baseRecord = buildDynamoDbItem({
        imageId: finalImageId,
        fileName: resolvedFileName,
        mimeType: resolvedMime,
        fileSizeBytes: resolvedSize,
        imageUrl: resolvedPreviewUrl,
        labels,
        summary,
        dataSource: executionMode,
        processingTimeMs,
        s3Bucket: awsHandled
          ? awsS3Bucket || 'aws-lambda-s3'
          : s3Configured
            ? awsS3Bucket
            : 'moderai-uploads-demo',
        thresholds: safeThresholds,
      });

      let s3UploadedReal = false;
      let s3UploadNote = 'Simulated Amazon S3 object key (set AWS_S3_BUCKET & credentials in Secrets to upload directly to S3).';

      if (awsHandled) {
        if (baseRecord.classification === 'SAFE') {
          s3UploadedReal = Boolean(awsS3Key);
          s3UploadNote = awsS3Key
            ? 'Uploaded to Amazon S3 via AWS API Gateway & Lambda (/moderate).'
            : 'Processed via AWS API Gateway & Lambda (/moderate).';
        } else if (awsS3Key) {
          s3UploadedReal = true;
          s3UploadNote =
            'SAFE-only S3 policy is enabled in the web app, but the deployed AWS Lambda still returned an S3 key. Update your Lambda handler to upload to S3 only when status is SAFE.';
        } else {
          s3UploadedReal = false;
          s3UploadNote = 'Skipped Amazon S3 upload — only SAFE images are stored in the bucket.';
        }
      } else if (s3Client && s3Configured) {
        if (baseRecord.classification !== 'SAFE') {
          s3UploadedReal = false;
          s3UploadNote = 'Skipped Amazon S3 upload — only SAFE images are stored in the bucket.';
        } else {
          let uploadBuffer: Buffer | null = null;
          if (sampleId) {
            const diskPath = path.resolve(process.cwd(), resolvedPreviewUrl.replace(/^\//, ''));
            const safeBase = path.resolve(process.cwd(), 'src', 'assets', 'images') + path.sep;
            if (diskPath.startsWith(safeBase) && fs.existsSync(diskPath)) {
              uploadBuffer = fs.readFileSync(diskPath);
            }
          } else if (typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/')) {
            const b64 = imageDataUrl.split(',')[1];
            if (b64) uploadBuffer = Buffer.from(b64, 'base64');
          } else if (hasDirectBase64 && typeof imageBase64 === 'string') {
            const clean = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/i, '').replace(/\s+/g, '');
            if (clean) uploadBuffer = Buffer.from(clean, 'base64');
          }

          if (uploadBuffer) {
            await s3Client.send(
              new PutObjectCommand({
                Bucket: awsS3Bucket,
                Key: baseRecord.s3Key,
                Body: uploadBuffer,
                ContentType: resolvedMime,
                ServerSideEncryption: 'AES256',
              })
            );
            s3UploadedReal = true;
            s3UploadNote = `Uploaded SAFE image to Amazon S3 bucket "${awsS3Bucket}" (${awsRegion}).`;
          }
        }
      }

      const record: ModerationRecord = {
        ...baseRecord,
        s3Key:
          awsS3Key ||
          (baseRecord.classification !== 'SAFE' && !s3UploadedReal
            ? 'not-stored-non-safe'
            : baseRecord.s3Key),
        s3UploadedReal,
        s3UploadNote,
        awsPipelineState: s3UploadedReal || awsHandled
          ? 'S3_UPLOADED_LOCAL_STORE'
          : baseRecord.awsPipelineState,
      };

      store.records.unshift(record);
      // Guard disk file bloat from large uploaded data URLs
      if (store.records.length > 40) {
        store.records = store.records.slice(0, 40);
      }
      const createdNotification = appendNotificationForRecord(record);
      await flushStoreAsync(store);

      if (awsHandled) {
        console.log('[AWS /moderate]', {
          fileName: resolvedFileName,
          mimeType: resolvedMime,
          bytes: resolvedSize,
          imageId: record.imageId,
          s3Key: record.s3Key,
          s3UploadedReal: record.s3UploadedReal,
          classification: record.classification,
          previewSaved: Boolean(record.imageUrl),
        });
      }

      const awsNote =
        record.classification === 'SAFE'
          ? `Moderated live via AWS API Gateway & Lambda (${awsModerateApiHost}). ${
              awsS3Key ? 'SAFE image stored in Amazon S3; ' : ''
            }queue record persisted locally.`
          : awsS3Key
            ? `Moderated live via AWS API Gateway & Lambda (${awsModerateApiHost}) as ${record.classification.replace('_', ' ')}. Your deployed Lambda still returned an S3 key — update Lambda to upload only SAFE images.`
            : `Moderated live via AWS API Gateway & Lambda (${awsModerateApiHost}) as ${record.classification.replace('_', ' ')}. Not stored in Amazon S3 (SAFE-only policy).`;

      res.status(201).json({
        record,
        notification: createdNotification,
        recordsCount: store.records.length,
        unreadNotifications: store.notifications.filter((n) => !n.read).length,
        awsConfirmed: awsHandled || s3UploadedReal,
        s3UploadedReal,
        note: awsHandled
          ? awsNote
          : s3UploadedReal
            ? `SAFE image uploaded to Amazon S3 bucket "${awsS3Bucket}". ${
                executionMode === 'live_analysis'
                  ? 'Content analyzed via server-side vision AI.'
                  : 'Moderation labels simulated locally.'
              }`
            : executionMode === 'live_analysis'
              ? record.classification !== 'SAFE'
                ? `Image classified as ${record.classification.replace('_', ' ')}; skipped Amazon S3 upload (SAFE-only policy).`
                : 'Image content analyzed by server-side vision AI. S3, Lambda, Rekognition, DynamoDB, and SNS steps remain simulated locally until AWS credentials are connected.'
              : record.classification !== 'SAFE'
                ? `Demo pipeline preview classified image as ${record.classification.replace('_', ' ')}; S3 storage is skipped for non-SAFE images.`
                : 'Demo pipeline preview completed locally. No real AWS Rekognition or DynamoDB operation was performed.',
      });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode || 500;
      const message = err instanceof Error ? err.message : 'Unexpected server moderation error.';
      console.error('Moderation endpoint error:', message);
      res.status(status).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MODERAI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MODERAI server:', err);
  process.exit(1);
});
