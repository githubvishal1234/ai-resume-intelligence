import { COMPANY_NAME, PRODUCT_NAME } from "@/constants/branding";

/**
 * "Verified line": two resume lines, and the last line turns into a tick.
 * Keep in sync with public/favicon.svg.
 */
export function BrandIcon({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="7" fill="#047857" />
      <path d="M8 10h16M8 15.5h11" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M8 21h5l3 3.2 8-9" stroke="#fbbf24" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function BrandMark({ byline = false }: { byline?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {/* Phone headers are tight: the old, smaller size there; a touch larger from tablets up. */}
      <BrandIcon className="size-7 shrink-0 sm:size-8" />
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-display text-[15px] font-semibold sm:text-[16px] leading-tight tracking-[-0.01em] text-on-surface">{PRODUCT_NAME}</span>
        {byline ? <span className="truncate text-[11px] font-medium leading-tight tracking-[0.04em] text-outline">by {COMPANY_NAME}</span> : null}
      </span>
    </div>
  );
}
