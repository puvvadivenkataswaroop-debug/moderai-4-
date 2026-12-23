import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  BellRing,
  Cloud,
  Code2,
  Cpu,
  Database,
  Eye,
  Gauge,
  KeyRound,
  Layers,
  LayoutDashboard,
  Lock,
  Menu,
  ScanLine,
  Server,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import type { AdminSession, DashboardTab } from '../types/moderation';
import { ASSET_PATHS } from '../data/seedData';
import { BrandMark } from './BrandMark';

interface LandingPageProps {
  onOpenDashboard: (tab?: DashboardTab) => void;
  onOpenSignIn: () => void;
  onOpenSignUp: () => void;
  session: AdminSession;
}

const WORKFLOW_STAGES = [
  {
    id: 'upload',
    step: '01',
    title: 'Upload',
    service: 'Client · Pre-Signed URL',
    icon: UploadCloud,
    accent: '#3B82F6',
    modeLabel: 'Real local file input',
    summary:
      'JPEG, PNG, and WebP images up to 10 MB are validated client-side and sent through a short-lived pre-signed upload flow without exposing IAM keys.',
    output: 'Object key: incoming/{imageId}/{filename}',
  },
  {
    id: 's3',
    step: '02',
    title: 'Amazon S3',
    service: 'Object Storage & Event Trigger',
    icon: Cloud,
    accent: '#22D3EE',
    modeLabel: 'Simulated locally',
    summary:
      'Private SSE-KMS encrypted bucket blocks public access and emits an s3:ObjectCreated:* event notification to trigger serverless moderation.',
    output: 'Trigger: s3:ObjectCreated:Put → moderai-uploads',
  },
  {
    id: 'lambda',
    step: '03',
    title: 'AWS Lambda',
    service: 'Python 3.12 · Boto3 Runtime',
    icon: Cpu,
    accent: '#8B5CF6',
    modeLabel: 'Blueprint included',
    summary:
      'Event-driven Python handler decodes the S3 object key, invokes Rekognition with minimum confidence filters, and coordinates storage and alerting.',
    output: 'Handler: lambda_function.lambda_handler',
  },
  {
    id: 'rekognition',
    step: '04',
    title: 'AWS Rekognition',
    service: 'DetectModerationLabels API',
    icon: Eye,
    accent: '#22D3EE',
    modeLabel: 'Optional live vision AI',
    summary:
      'Deep learning computer vision extracts hierarchical moderation taxonomy labels with confidence percentages across violence, explicit content, drugs, and weapons.',
    output: 'Returns: ParentName, Name, Confidence, TaxonomyLevel',
  },
  {
    id: 'classification',
    step: '05',
    title: 'Classification',
    service: 'Policy Threshold Engine',
    icon: ShieldCheck,
    accent: '#22C55E',
    modeLabel: 'Real deterministic logic',
    summary:
      'Evaluates top label severity against configurable thresholds: SAFE (auto-clear), MANUAL REVIEW (50–79%), or INAPPROPRIATE (high-severity ≥ 80% quarantine).',
    output: 'Verdict: SAFE | MANUAL_REVIEW | INAPPROPRIATE',
  },
  {
    id: 'dashboard',
    step: '06',
    title: 'Dashboard',
    service: 'DynamoDB · SNS · Admin Queue',
    icon: LayoutDashboard,
    accent: '#3B82F6',
    modeLabel: 'Local DynamoDB schema',
    summary:
      'Stores structured moderation records, publishes flagged alerts to administrators, and renders interactive analytics, audit trails, and CSV exports.',
    output: 'Index: ClassificationTimestampIndex (GSI)',
  },
];

const FEATURES = [
  {
    num: '01',
    title: 'Intelligent AI Detection',
    description:
      'Detects explicit content, violence, weapons, drugs, hate symbols, and contextual cues using hierarchical moderation taxonomy labels.',
    icon: Eye,
    span: 'md:col-span-2',
    accent: '#22D3EE',
  },
  {
    num: '02',
    title: 'Real-Time Cloud Processing',
    description:
      'Serverless event pipeline scales automatically from single uploads to batch ingestion with structured processing stage visibility.',
    icon: Cpu,
    span: 'md:col-span-1',
    accent: '#8B5CF6',
  },
  {
    num: '03',
    title: 'Automated Classification',
    description:
      'Routes every image deterministically into Safe, Manual Review, or Inappropriate tiers with tunable confidence thresholds.',
    icon: ShieldAlert,
    span: 'md:col-span-1',
    accent: '#22C55E',
  },
  {
    num: '04',
    title: 'Confidence Analysis',
    description:
      'Inspect per-label confidence percentages, composite risk scores, taxonomy levels, and threshold trigger explanations for every scan.',
    icon: Gauge,
    span: 'md:col-span-2',
    accent: '#3B82F6',
  },
  {
    num: '05',
    title: 'Secure Image Storage',
    description:
      'Private Amazon S3 bucket architecture with KMS encryption, quarantine isolation, and least-privilege IAM execution policies.',
    icon: Lock,
    span: 'md:col-span-1',
    accent: '#F59E0B',
  },
  {
    num: '06',
    title: 'Admin Monitoring',
    description:
      'Dedicated review queue, human-in-the-loop override actions, reviewer audit notes, SNS alert payloads, and CSV report export.',
    icon: BellRing,
    span: 'md:col-span-2',
    accent: '#EF4444',
  },
];

const AWS_SERVICES = [
  { name: 'Amazon S3', role: 'Encrypted object ingestion & quarantine storage', icon: Cloud },
  { name: 'Amazon Rekognition', role: 'Moderation label detection & confidence scoring', icon: Eye },
  { name: 'AWS Lambda', role: 'Python Boto3 serverless orchestration handler', icon: Cpu },
  { name: 'Amazon DynamoDB', role: 'Low-latency moderation records & GSI querying', icon: Database },
  { name: 'Amazon API Gateway', role: 'REST endpoints for uploads, reads & admin actions', icon: Server },
  { name: 'Amazon SNS', role: 'Real-time email & webhook alerts for flagged media', icon: BellRing },
  { name: 'Amazon CloudWatch', role: 'Structured execution logs & error-rate alarms', icon: Activity },
  { name: 'AWS IAM', role: 'Least-privilege scoped execution role policies', icon: KeyRound },
];

const PARTICLES = [
  { x: '8%', y: '18%', size: 3, duration: 7, delay: 0 },
  { x: '22%', y: '72%', size: 2, duration: 9, delay: 1.2 },
  { x: '44%', y: '12%', size: 2, duration: 8, delay: 0.6 },
  { x: '68%', y: '28%', size: 3, duration: 10, delay: 2.0 },
  { x: '84%', y: '16%', size: 2, duration: 7.5, delay: 0.4 },
  { x: '91%', y: '62%', size: 3, duration: 8.5, delay: 1.5 },
  { x: '56%', y: '80%', size: 2, duration: 9.5, delay: 0.8 },
  { x: '15%', y: '48%', size: 2, duration: 11, delay: 2.4 },
];

export function LandingPage({ onOpenDashboard, onOpenSignIn, onOpenSignUp, session }: LandingPageProps) {
  const [activeStageIndex, setActiveStageIndex] = useState(3);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeStage = WORKFLOW_STAGES[activeStageIndex];
  const ActiveStageIcon = activeStage.icon;

  return (
    <div className="min-h-screen bg-[#080B18] text-[#F8FAFC] relative overflow-x-clip">
      {/* Subtle Ambient Background Gradients & Floating Particles */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
        <div className="absolute -top-48 left-1/4 w-[680px] h-[680px] rounded-full bg-[#3B82F6]/12 blur-[140px]" />
        <div className="absolute top-1/3 -right-32 w-[520px] h-[520px] rounded-full bg-[#8B5CF6]/10 blur-[140px]" />
        <div className="absolute bottom-0 left-0 w-[460px] h-[460px] rounded-full bg-[#22D3EE]/8 blur-[130px]" />
        <div className="absolute inset-0 subtle-grid-bg opacity-55" />
        {PARTICLES.map((p, i) => (
          <motion.span
            key={i}
            style={{ left: p.x, top: p.y, width: p.size, height: p.size }}
            className="absolute rounded-full bg-[#22D3EE]/45"
            animate={{ y: [0, -18, 0], opacity: [0.25, 0.7, 0.25] }}
            transition={{
              duration: p.duration,
              delay: p.delay,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
          />
        ))}
      </div>

      {/* Top Navigation — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-800/70 bg-[#080B18]/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="#home"
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <BrandMark className="w-7 h-7" />
            <span>MODERAI</span>
          </a>

          {/* Zone 2: Navigation Links */}
          <nav aria-label="Primary" className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a href="#home" className="hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0">
              Home
            </a>
            <a href="#how-it-works" className="hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#features" className="hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#technology" className="hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0">
              Technology
            </a>
            <button
              type="button"
              onClick={() => onOpenDashboard('overview')}
              className="hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Dashboard
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenSignIn}
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {session.signedIn ? session.name.split(' ')[0] : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/5"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="md:hidden overflow-hidden border-t border-slate-800/70 bg-[#080B18]/95 backdrop-blur-xl"
            >
              <div className="px-6 py-4 flex flex-col gap-3 text-sm font-medium text-slate-300">
                <a href="#home" onClick={() => setMobileMenuOpen(false)} className="py-1.5 hover:text-white">
                  Home
                </a>
                <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)} className="py-1.5 hover:text-white">
                  How It Works
                </a>
                <a href="#features" onClick={() => setMobileMenuOpen(false)} className="py-1.5 hover:text-white">
                  Features
                </a>
                <a href="#technology" onClick={() => setMobileMenuOpen(false)} className="py-1.5 hover:text-white">
                  Technology
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenDashboard('overview');
                  }}
                  className="text-left py-1.5 hover:text-white"
                >
                  Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenSignIn();
                  }}
                  className="mt-2 px-4 py-2.5 text-sm font-medium text-white bg-[#3B82F6] rounded-lg text-center"
                >
                  {session.signedIn ? `Signed in: ${session.name}` : 'Sign In'}
                </button>
                {!session.signedIn && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenSignUp();
                    }}
                    className="px-4 py-2 text-sm font-medium text-[#22D3EE] border border-slate-700 rounded-lg text-center"
                  >
                    Create Account
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main className="relative z-10">
        {/* Hero Section */}
        <section id="home" className="max-w-7xl mx-auto px-6 pt-16 pb-20 lg:pt-24 lg:pb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            <div className="lg:col-span-6 space-y-7">
              <motion.p
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                className="text-xs font-medium tracking-wide text-[#22D3EE]"
              >
                See the Risk &middot; Detect the Content &middot; Protect the Digital World
              </motion.p>

              <motion.h1
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
                className="text-[clamp(2.35rem,4.4vw,3.85rem)] font-bold leading-[1.08] tracking-tight text-[#F8FAFC] [text-wrap:balance]"
              >
                Cloud Based Image Moderation. A Safer Digital World.
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
                className="text-base lg:text-lg text-slate-300 leading-relaxed max-w-xl"
              >
                Detect inappropriate visual content in seconds using intelligent cloud-based image analysis powered by AWS Rekognition.
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="flex flex-wrap items-center gap-4 pt-1"
              >
                <button
                  type="button"
                  onClick={() => onOpenDashboard('scanner')}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded-lg transition-colors shadow-[0_8px_30px_rgba(59,130,246,0.28)] cursor-pointer whitespace-nowrap"
                >
                  <span>Start Moderating</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <a
                  href="#technology"
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-slate-200 border border-slate-700/80 hover:border-slate-500 hover:bg-white/5 rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>Explore Technology</span>
                </a>
              </motion.div>

              <div className="pt-4 border-t border-slate-800/80 grid grid-cols-3 gap-6 max-w-lg">
                <div>
                  <div className="font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">3 Tiers</div>
                  <div className="text-xs text-slate-400 mt-1">Safe, Review, Flagged</div>
                </div>
                <div>
                  <div className="font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">8 AWS</div>
                  <div className="text-xs text-slate-400 mt-1">Cloud Services Modeled</div>
                </div>
                <div>
                  <div className="font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">&le; 10 MB</div>
                  <div className="text-xs text-slate-400 mt-1">JPEG, PNG, WebP</div>
                </div>
              </div>
            </div>

            {/* Futuristic AI Shield Illustration */}
            <div className="lg:col-span-6 relative flex items-center justify-center">
              <motion.div
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                className="relative w-full max-w-[490px] aspect-square rounded-3xl overflow-hidden border border-slate-700/50 bg-[#080B18] shadow-[0_24px_80px_rgba(34,211,238,0.12)]"
              >
                <img
                  src={ASSET_PATHS.heroShield}
                  alt="MODERAI translucent AI security shield with optical lens core"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#080B18]/80 via-transparent to-[#080B18]/30 pointer-events-none" />

                {/* Subtle Optical Scanning Beam */}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[#22D3EE]/25 via-[#3B82F6]/10 to-transparent border-t border-[#22D3EE]/70 animate-laser-sweep" />

                {/* Floating Glassmorphism Readout 1 */}
                <motion.div
                  animate={{ y: [0, -6, 0] }}
                  transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute left-4 top-5 glass-panel rounded-xl px-4 py-3 max-w-[200px]"
                >
                  <div className="text-[11px] text-slate-400 mb-1">Example Verdict</div>
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#22C55E]">
                    <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>SAFE</span>
                  </div>
                  <div className="font-mono text-xs text-slate-300 tabular-nums mt-0.5">Confidence: 98.7%</div>
                </motion.div>

                {/* Floating Glassmorphism Readout 2 */}
                <motion.div
                  animate={{ y: [0, 6, 0] }}
                  transition={{ duration: 5.8, delay: 0.7, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute right-4 bottom-5 glass-panel rounded-xl px-4 py-3 max-w-[220px]"
                >
                  <div className="text-[11px] text-slate-400 mb-1">Example Alert (Demo)</div>
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#F59E0B]">
                    <ScanLine className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>MANUAL REVIEW</span>
                  </div>
                  <div className="font-mono text-xs text-slate-300 tabular-nums mt-0.5">Queued for Admin Audit</div>
                </motion.div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* Animated 6-Stage Cloud Workflow */}
        <section id="how-it-works" className="max-w-7xl mx-auto px-6 py-20 border-t border-slate-800/70">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-medium text-[#22D3EE] mb-2">Pipeline Architecture</p>
            <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-[#F8FAFC] [text-wrap:balance]">
              From Upload to Admin Verdict in Six Stages
            </h2>
            <p className="text-slate-400 mt-3 leading-relaxed">
              Select any stage below to inspect the exact AWS service role, output payload, and whether it executes locally or simulates cloud confirmation in this preview.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6" role="tablist" aria-label="Moderation pipeline stages">
            {WORKFLOW_STAGES.map((stage, idx) => {
              const Icon = stage.icon;
              const active = idx === activeStageIndex;
              return (
                <button
                  key={stage.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveStageIndex(idx)}
                  className={`relative text-left p-4 rounded-xl border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#10172A] border-[#3B82F6] shadow-[0_0_24px_rgba(59,130,246,0.18)]'
                      : 'bg-[#10172A]/50 border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-mono text-xs text-slate-400 tabular-nums">{stage.step}</span>
                    <Icon className="w-4 h-4 shrink-0" style={{ color: active ? stage.accent : '#94A3B8' }} aria-hidden="true" />
                  </div>
                  <div className="text-sm font-semibold text-[#F8FAFC] leading-snug">{stage.title}</div>
                  <div className="text-[11px] text-slate-400 mt-1 line-clamp-1">{stage.service}</div>
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={activeStage.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="glass-panel rounded-2xl p-6 lg:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
            >
              <div className="space-y-2.5 max-w-2xl">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <ActiveStageIcon className="w-4 h-4" style={{ color: activeStage.accent }} aria-hidden="true" />
                  <span>Stage {activeStage.step}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span>{activeStage.service}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span className="text-[#22D3EE]">{activeStage.modeLabel}</span>
                </div>
                <h3 className="text-xl font-semibold text-[#F8FAFC]">{activeStage.title}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{activeStage.summary}</p>
              </div>
              <div className="lg:text-right shrink-0">
                <div className="text-xs text-slate-400 mb-1.5">Interface Contract</div>
                <code className="block font-mono text-xs text-[#22D3EE] bg-[#080B18] border border-slate-800 rounded-lg px-4 py-2.5">
                  {activeStage.output}
                </code>
              </div>
            </motion.div>
          </AnimatePresence>
        </section>

        {/* Feature Cards — Asymmetric Bento */}
        <section id="features" className="max-w-7xl mx-auto px-6 py-20 border-t border-slate-800/70">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-medium text-[#8B5CF6] mb-2">Core Capabilities</p>
            <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-[#F8FAFC] [text-wrap:balance]">
              Built for Auditable, High-Trust Content Safety
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {FEATURES.map((feature, idx) => {
              const Icon = feature.icon;
              return (
                <motion.div
                  key={feature.num}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.4, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
                  className={`${feature.span} glass-panel glass-panel-hover rounded-2xl p-7 flex flex-col justify-between gap-6`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <span className="font-mono text-xs text-slate-400 tabular-nums">{feature.num}</span>
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center border border-slate-700/60 bg-[#080B18]"
                    >
                      <Icon className="w-5 h-5" style={{ color: feature.accent }} aria-hidden="true" />
                    </div>
                  </div>
                  <div>
                    <h3 className="text-xl font-semibold text-[#F8FAFC] mb-2">{feature.title}</h3>
                    <p className="text-sm text-slate-300 leading-relaxed max-w-xl">{feature.description}</p>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </section>

        {/* Technology & AWS Services */}
        <section id="technology" className="max-w-7xl mx-auto px-6 py-20 border-t border-slate-800/70">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-[#22D3EE] mb-2">Cloud Architecture Stack</p>
              <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-[#F8FAFC] [text-wrap:balance]">
                Eight AWS Services. One Deployment Blueprint.
              </h2>
              <p className="text-slate-400 mt-3 leading-relaxed">
                This application pairs an interactive moderation workspace with copyable Python Boto3 Lambda code, DynamoDB schemas, IAM least-privilege policies, and SAM CloudFormation templates ready for AWS deployment.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenDashboard('architecture')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#F8FAFC] border border-[#3B82F6]/50 hover:bg-[#3B82F6]/10 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Code2 className="w-4 h-4 text-[#22D3EE]" aria-hidden="true" />
              <span>View Python &amp; AWS Blueprints</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {AWS_SERVICES.map((svc) => {
              const Icon = svc.icon;
              return (
                <div
                  key={svc.name}
                  className="p-5 rounded-xl bg-[#10172A]/70 border border-slate-800/80 hover:border-slate-700 transition-colors"
                >
                  <Icon className="w-5 h-5 text-[#22D3EE] mb-3" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-[#F8FAFC]">{svc.name}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed mt-1.5">{svc.role}</p>
                </div>
              );
            })}
          </div>

          {/* Closing CTA Banner */}
          <div className="mt-16 glass-panel rounded-2xl p-8 lg:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-xl">
              <div className="flex items-center gap-2 text-xs text-slate-400 mb-2">
                <Layers className="w-3.5 h-3.5 text-[#3B82F6]" aria-hidden="true" />
                <span>Interactive Moderation Workspace</span>
              </div>
              <h3 className="text-2xl font-bold text-[#F8FAFC] tracking-tight">
                Test Sample Images or Upload Your Own Right Now
              </h3>
              <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                Explore real-time scanning visuals, inspect label confidence scores, and manage flagged records in the administrator review queue. Demo AWS steps are clearly labeled separately from live analysis.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              {!session.signedIn && (
                <button
                  type="button"
                  onClick={onOpenSignUp}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-200 border border-slate-700 hover:border-slate-500 hover:bg-white/5 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Create Account</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenDashboard('scanner')}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Open Moderation Studio</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="relative z-10 border-t border-slate-800/80 mt-8">
        <div className="max-w-7xl mx-auto px-6 py-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6 text-sm text-slate-400">
          <div className="flex items-center gap-2.5">
            <BrandMark className="w-6 h-6" />
            <span className="font-semibold text-[#F8FAFC]">MODERAI</span>
            <span aria-hidden="true" className="text-slate-600">&middot;</span>
            <span className="text-xs">Cloud-Based Automated Image Moderation Pipeline</span>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs">
            <a href="#how-it-works" className="hover:text-slate-200 transition-colors">
              Workflow
            </a>
            <a href="#features" className="hover:text-slate-200 transition-colors">
              Features
            </a>
            <a href="#technology" className="hover:text-slate-200 transition-colors">
              AWS Stack
            </a>
            <button
              type="button"
              onClick={() => onOpenDashboard('overview')}
              className="hover:text-slate-200 transition-colors cursor-pointer"
            >
              Dashboard
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
