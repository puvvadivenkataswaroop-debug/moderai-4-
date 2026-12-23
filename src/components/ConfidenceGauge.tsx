import { motion } from 'framer-motion';

interface ConfidenceGaugeProps {
  value: number;
  label: string;
  color: string;
  size?: number;
  strokeWidth?: number;
  sublabel?: string;
  unit?: string;
}

export function ConfidenceGauge({
  value,
  label,
  color,
  size = 124,
  strokeWidth = 9,
  sublabel,
  unit = '%',
}: ConfidenceGaugeProps) {
  const clamped = Math.max(0, Math.min(100, value));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(148, 163, 184, 0.14)"
            strokeWidth={strokeWidth}
          />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: dashOffset }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono text-xl font-semibold text-[#F8FAFC] tabular-nums leading-none">
            {clamped.toFixed(1)}{unit}
          </span>
          {sublabel && (
            <span className="text-[11px] text-slate-400 mt-1 leading-none">{sublabel}</span>
          )}
        </div>
      </div>
      <span className="text-xs font-medium text-slate-300">{label}</span>
    </div>
  );
}
