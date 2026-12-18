import React from 'react';

interface BrandMarkProps {
  darkText?: boolean;
  compact?: boolean;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ darkText = true, compact = false }) => {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        width={compact ? 26 : 30}
        height={compact ? 26 : 30}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="64" height="64" rx="12" fill="#0B192C" />
        <rect x="16" y="14" width="32" height="7" rx="1.5" fill="#FFFFFF" />
        <rect x="16" y="14" width="8" height="36" rx="1.5" fill="#FFFFFF" />
        <rect x="16" y="29" width="23" height="6.5" rx="1.5" fill="#3B82F6" />
        <rect x="35" y="43" width="13" height="7" rx="1.5" fill="#1D4ED8" />
      </svg>
      <span
        className={`font-bold tracking-tight text-base ${
          darkText ? 'text-slate-900 dark:text-white' : 'text-white'
        }`}
        style={{ fontFamily: 'var(--font-display)' }}
      >
        FIXBYTE INDIA
      </span>
    </span>
  );
};
