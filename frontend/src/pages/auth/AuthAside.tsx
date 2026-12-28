import type { ReactNode } from "react";

/** The right half of the recruiter and employer sign-in pages on wide screens: a promise, and an example that shows it. */
export function AuthAside({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  return (
    <aside aria-label={label} className="hidden overflow-hidden bg-band lg:flex lg:flex-col lg:justify-center lg:gap-10 lg:px-12 lg:py-14 xl:px-20">
      <p className="max-w-xl font-display text-display-lg font-semibold text-balance text-on-ink">{title}</p>
      <div className="max-w-2xl">{children}</div>
    </aside>
  );
}
