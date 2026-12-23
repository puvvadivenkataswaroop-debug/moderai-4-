import { useState } from 'react';
import {
  Activity,
  BellRing,
  Check,
  Cloud,
  Copy,
  Cpu,
  Database,
  Download,
  Eye,
  KeyRound,
  Server,
} from 'lucide-react';
import type { AwsBlueprint, HealthStatus } from '../types/moderation';

interface AwsArchitectureViewProps {
  blueprints: AwsBlueprint[];
  health: HealthStatus | null;
}

const SERVICE_INVENTORY = [
  { name: 'Amazon S3', role: 'Encrypted object storage, pre-signed PUT intake, and quarantine bucket.', icon: Cloud },
  { name: 'Amazon Rekognition', role: 'DetectModerationLabels API returning taxonomy labels and confidences.', icon: Eye },
  { name: 'AWS Lambda', role: 'Python 3.12 + Boto3 event-driven orchestration function.', icon: Cpu },
  { name: 'Amazon DynamoDB', role: 'Serverless table storing results with ClassificationTimestampIndex GSI.', icon: Database },
  { name: 'Amazon API Gateway', role: 'REST interface serving dashboard queries and admin verdicts.', icon: Server },
  { name: 'Amazon SNS', role: 'Publishes critical alerts for flagged and manual-review images.', icon: BellRing },
  { name: 'Amazon CloudWatch', role: 'Structured JSON logs and Lambda error-rate alarms.', icon: Activity },
  { name: 'AWS IAM', role: 'Least-privilege execution role scoped to exact actions and ARNs.', icon: KeyRound },
];

export function AwsArchitectureView({ blueprints, health }: AwsArchitectureViewProps) {
  const [selectedId, setSelectedId] = useState(blueprints[0]?.id || 'lambda-python');
  const [copied, setCopied] = useState(false);

  const active = blueprints.find((b) => b.id === selectedId) || blueprints[0];

  async function handleCopy() {
    if (!active) return;
    try {
      await navigator.clipboard.writeText(active.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  function handleDownload() {
    if (!active) return;
    const blob = new Blob([active.content], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = active.fileName;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[#F8FAFC]">
          AWS Architecture &amp; Code Blueprints
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Deployment-ready Python Boto3 Lambda handler, DynamoDB schema, IAM policies, OpenAPI contract, and SAM CloudFormation template.
        </p>
      </div>

      {/* Honest Cloud Connection State */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-medium ${health?.s3Configured ? 'text-[#22C55E]' : 'text-[#22D3EE]'}`}>
              Amazon S3 Storage
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              {health?.s3Configured ? 'Connected' : 'Ready for credentials'}
            </span>
          </div>
          <p className="text-sm text-[#F8FAFC]">
            {health?.s3Configured && health.s3Bucket
              ? `Direct AES256 uploads active to bucket "${health.s3Bucket}".`
              : 'S3 SDK upload handler is installed and active once AWS_S3_BUCKET, AWS_REGION, AWS_ACCESS_KEY_ID, and AWS_SECRET_ACCESS_KEY are set on the server.'}
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#F59E0B]">
              Rekognition &amp; DynamoDB Status
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              {health?.awsRegion || 'us-east-1 (template)'}
            </span>
          </div>
          <p className="text-sm text-[#F8FAFC]">
            Moderation records use the DynamoDB schema locally while the Python Boto3 Lambda blueprints below deploy the full serverless pipeline.
          </p>
        </div>
      </div>

      {/* Service Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {SERVICE_INVENTORY.map((svc) => {
          const Icon = svc.icon;
          return (
            <div key={svc.name} className="p-4 rounded-xl bg-[#10172A]/70 border border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between">
                <Icon className="w-4 h-4 text-[#22D3EE]" aria-hidden="true" />
                <span className="text-[11px] text-slate-500">Blueprint</span>
              </div>
              <h2 className="text-sm font-semibold text-[#F8FAFC]">{svc.name}</h2>
              <p className="text-xs text-slate-400 leading-relaxed">{svc.role}</p>
            </div>
          );
        })}
      </div>

      {/* Blueprint Code Inspector */}
      {active && (
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-[#080B18]/60">
            <div
              role="tablist"
              aria-label="AWS backend blueprint files"
              className="flex flex-wrap items-center gap-1"
            >
              {blueprints.map((bp) => {
                const isActive = bp.id === active.id;
                return (
                  <button
                    key={bp.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      setSelectedId(bp.id);
                      setCopied(false);
                    }}
                    className={`px-3 py-1.5 text-xs font-mono rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-[#3B82F6] text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                    }`}
                  >
                    {bp.fileName}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 border border-slate-700 hover:border-slate-500 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download</span>
              </button>
            </div>
          </div>

          <div className="px-5 py-3 border-b border-slate-800/80 bg-[#0B1120] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">{active.title}</h3>
              <p className="text-xs text-slate-400 mt-0.5">{active.description}</p>
            </div>
            <span className="text-xs text-[#22D3EE] shrink-0">{active.service}</span>
          </div>

          <pre className="p-5 bg-[#040711] font-mono text-xs leading-relaxed text-slate-200 overflow-x-auto max-h-[480px]">
            <code>{active.content}</code>
          </pre>
        </div>
      )}
    </div>
  );
}
