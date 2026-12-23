import { AlertTriangle, CheckCircle2, Clock, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { Classification, DataSource, ReviewStatus } from '../types/moderation';

export function classificationMeta(classification: Classification) {
  if (classification === 'SAFE') {
    return {
      label: 'Safe',
      upper: 'SAFE',
      textClass: 'text-[#22C55E]',
      borderClass: 'border-[#22C55E]/35',
      surfaceClass: 'bg-[#22C55E]/8',
      colorHex: '#22C55E',
      Icon: ShieldCheck,
    };
  }
  if (classification === 'MANUAL_REVIEW') {
    return {
      label: 'Manual Review',
      upper: 'MANUAL REVIEW',
      textClass: 'text-[#F59E0B]',
      borderClass: 'border-[#F59E0B]/35',
      surfaceClass: 'bg-[#F59E0B]/8',
      colorHex: '#F59E0B',
      Icon: AlertTriangle,
    };
  }
  return {
    label: 'Inappropriate',
    upper: 'INAPPROPRIATE',
    textClass: 'text-[#EF4444]',
    borderClass: 'border-[#EF4444]/35',
    surfaceClass: 'bg-[#EF4444]/8',
    colorHex: '#EF4444',
    Icon: ShieldAlert,
  };
}

export function ClassificationLabel({
  classification,
  uppercase = false,
  className = '',
}: {
  classification: Classification;
  uppercase?: boolean;
  className?: string;
}) {
  const { label, upper, textClass, Icon } = classificationMeta(classification);
  return (
    <span className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${textClass} ${className}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{uppercase ? upper : label}</span>
    </span>
  );
}

export function ReviewStatusLabel({ status }: { status: ReviewStatus }) {
  if (status === 'AUTO_CLEARED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-300 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E] shrink-0" aria-hidden="true" />
        Auto-cleared
      </span>
    );
  }
  if (status === 'APPROVED_SAFE') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-[#22C55E] whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Approved Safe
      </span>
    );
  }
  if (status === 'CONFIRMED_FLAGGED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-[#EF4444] whitespace-nowrap">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        Confirmed Flagged
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-[#F59E0B] whitespace-nowrap">
      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      Pending Review
    </span>
  );
}

export function dataSourceText(source: DataSource): string {
  if (source === 'live_analysis') return 'Live Vision AI';
  if (source === 'demo_pipeline') return 'Demo Pipeline';
  return 'Seed Dataset';
}
