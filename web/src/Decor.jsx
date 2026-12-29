export function Emblem() {
  return (
    <svg className="emblem" viewBox="0 0 40 40" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4">
      <circle cx="20" cy="20" r="18" />
      <circle cx="20" cy="20" r="13" opacity="0.45" />
      <path d="M8 23.5c4-1 6-6.5 11.5-6.5S28 22 32 23" strokeLinecap="round" />
      <path d="M10.5 25h19" strokeLinecap="round" opacity="0.6" />
      <circle cx="14.5" cy="25" r="1.8" fill="currentColor" stroke="none" />
      <circle cx="26" cy="25" r="1.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function CarSketch({ className = '' }) {
  return (
    <svg className={`car-sketch ${className}`} viewBox="0 0 640 220" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M40 160c-10-2-14-10-12-22l4-20c2-8 8-12 18-13l92-8c30-24 66-44 118-46 48-2 82 8 118 30l22 14c58 4 120 10 170 22 22 6 34 18 36 34l2 8c0 2-4 3-8 3h-58" />
      <path d="M462 162H214" />
      <path d="M134 162c-30 0-64 0-94-2" />
      <path d="M168 98c26-20 56-34 94-35l-8 35z" />
      <path d="M274 98l7-35c34 1 62 12 92 35z" />
      <path d="M70 120c120 6 330 4 500-2" opacity="0.5" />
      <path d="M330 124l-4 22h-56" opacity="0.5" />
      <path d="M34 124l40-3" />
      <path d="M560 128l40 6" />
      <circle cx="174" cy="162" r="34" />
      <circle cx="174" cy="162" r="20" opacity="0.6" />
      <circle cx="174" cy="162" r="4" />
      <path d="M174 142v40M154 162h40" opacity="0.45" />
      <circle cx="502" cy="162" r="34" />
      <circle cx="502" cy="162" r="20" opacity="0.6" />
      <circle cx="502" cy="162" r="4" />
      <path d="M502 142v40M482 162h40" opacity="0.45" />
      <path d="M0 200h640" strokeDasharray="2 8" opacity="0.5" />
    </svg>
  );
}

export function UploadIcon() {
  return (
    <svg className="upload-icon" viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="7" y="11" width="34" height="27" rx="2" />
      <circle cx="17" cy="19.5" r="3" />
      <path d="M8 34l10-9 7 6 6-5 9 8" />
    </svg>
  );
}
