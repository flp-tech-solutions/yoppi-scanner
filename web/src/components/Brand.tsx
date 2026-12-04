export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="logo">
      <defs>
        <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b8cff" />
          <stop offset="1" stopColor="#38e1ff" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="11" fill="none" stroke="url(#logo-g)" strokeWidth="2" />
      <ellipse cx="16" cy="16" rx="4.6" ry="11" fill="none" stroke="url(#logo-g)" strokeWidth="1.4" opacity="0.8" />
      <path d="M5.5 12.5h21M5.5 19.5h21" stroke="url(#logo-g)" strokeWidth="1.2" opacity="0.6" />
      <path d="M16 2.5a13.5 13.5 0 0 1 13.5 13.5" fill="none" stroke="#38e1ff" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="29.5" cy="16" r="1.8" fill="#38e1ff" />
    </svg>
  );
}
