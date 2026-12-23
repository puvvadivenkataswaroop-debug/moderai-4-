interface BrandMarkProps {
  className?: string;
}

export function BrandMark({ className = 'w-7 h-7' }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="moderaiShieldGrad" x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="55%" stopColor="#22D3EE" />
          <stop offset="100%" stopColor="#8B5CF6" />
        </linearGradient>
      </defs>
      <path
        d="M16 2.5L5.5 7V15.2C5.5 21.85 10.02 27.6 16 29.5C21.98 27.6 26.5 21.85 26.5 15.2V7L16 2.5Z"
        fill="rgba(16, 23, 42, 0.9)"
        stroke="url(#moderaiShieldGrad)"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle
        cx="16"
        cy="15.5"
        r="5.25"
        stroke="#22D3EE"
        strokeWidth="1.5"
      />
      <circle cx="16" cy="15.5" r="2" fill="#3B82F6" />
      <path
        d="M9.5 15.5H10.8M21.2 15.5H22.5M16 9V10.3M16 20.7V22"
        stroke="rgba(248, 250, 252, 0.5)"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
