import type { ResumeDoc } from "@/services/resumeService";

/**
 * Search pages on job sites that the app links to but never reads (their terms forbid
 * automated reading). Each opens the site's own search in a new tab.
 */
export type JobQuery = { what: string; where: string };

/** The resume's own search words, as the backend picks them (`ranking.default_query`). */
export function defaultQuery(doc: ResumeDoc): JobQuery {
  const title = doc.experience.find((e) => e.title.trim())?.title ?? "";
  const what = title || doc.contact.headline || doc.skills.slice(0, 3).map((s) => s.name).join(" ");
  const tidy = (s: string) => s.split(/\s+/).filter(Boolean).join(" ").slice(0, 100);
  return { what: tidy(what), where: tidy(doc.contact.location.split(",")[0] ?? "") };
}

export function linkedInUrl({ what, where }: JobQuery): string {
  const query = new URLSearchParams({ keywords: what.trim() });
  if (where.trim()) query.set("location", where.trim());
  return `https://www.linkedin.com/jobs/search/?${query}`;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** Naukri's own form: /senior-software-engineer-jobs-in-bengaluru?k=…&l=… */
export function naukriUrl({ what, where }: JobQuery): string {
  const w = what.trim();
  const l = where.trim();
  const path = `${slug(w) || "search"}-jobs${l && slug(l) ? `-in-${slug(l)}` : ""}`;
  return `https://www.naukri.com/${path}?k=${encodeURIComponent(w)}${l ? `&l=${encodeURIComponent(l)}` : ""}`;
}
