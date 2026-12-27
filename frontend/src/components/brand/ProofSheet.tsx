import type { ReactNode } from "react";
import { ProofRows, type ProofRow } from "@/components/brand/Proof";
import { cn } from "@/lib/cn";

/**
 * An example on paper: what is asked for, and the lines of a resume that prove it.
 */
export function ProofSheet({ title, note, rows, label, foot, className }: { title: string; note: string; rows: ProofRow[]; label: string; foot?: ReactNode; className?: string }) {
  return (
    <div className={cn("paper rounded-sm px-6 pb-4 pt-6 sm:px-8 sm:pt-7", className)}>
      <p className="font-display text-headline-sm font-semibold">{title}</p>
      <p className="text-body-md text-on-surface-variant">{note}</p>
      <ProofRows rows={rows} label={label} className="mt-3 text-body-lg" />
      {foot ? <div className="border-t border-hairline pb-2 pt-4 text-body-md text-on-surface-variant">{foot}</div> : null}
    </div>
  );
}
