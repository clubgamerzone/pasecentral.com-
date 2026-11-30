import { BRAND_MARK_PATH, BRAND_NAME } from "@/lib/brand";

export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`pc-brand-mark ${className}`}
      viewBox="0 0 96 96"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path fillRule="evenodd" d={BRAND_MARK_PATH} />
    </svg>
  );
}

export function Brand({ tagline = true }: { tagline?: boolean }) {
  return (
    <span className="pc-brand">
      <BrandMark />
      <span className="pc-brand-copy">
        <span className="pc-brand-name">{BRAND_NAME}</span>
        {tagline && <small className="pc-brand-tagline">VIVE EL MOMENTO</small>}
      </span>
    </span>
  );
}
