import type { ResumeDoc } from "@/services/resumeService";

/**
 * Search pages on job sites that the app links to but never reads (their terms forbid
 * automated reading). Each opens the site's own search in a new tab.
 */
export type JobType = "full_time" | "part_time" | "contract" | "permanent";
export type WorkMode = "remote" | "hybrid" | "onsite";
export type JobQuery = { what: string; where: string; type?: JobType; mode?: WorkMode };

export const JOB_TYPES: [JobType, string][] = [["full_time", "Full time"], ["part_time", "Part time"], ["contract", "Contract"], ["permanent", "Permanent"]];
export const WORK_MODES: [WorkMode, string][] = [["remote", "Remote"], ["hybrid", "Hybrid"], ["onsite", "On-site"]];

/** The resume's own search words, as the backend picks them (`ranking.default_query`). */
export function defaultQuery(doc: ResumeDoc): JobQuery {
  const title = doc.experience.find((e) => e.title.trim())?.title ?? "";
  const what = title || doc.contact.headline || doc.skills.slice(0, 3).map((s) => s.name).join(" ");
  const tidy = (s: string) => s.split(/\s+/).filter(Boolean).join(" ").slice(0, 100);
  return { what: tidy(what), where: tidy(doc.contact.location.split(",")[0] ?? "") };
}

const LINKEDIN_TYPE: Record<JobType, string> = { full_time: "F", part_time: "P", contract: "C", permanent: "F" };
const LINKEDIN_MODE: Record<WorkMode, string> = { onsite: "1", remote: "2", hybrid: "3" };

export function linkedInUrl({ what, where, type, mode }: JobQuery): string {
  const query = new URLSearchParams({ keywords: what.trim() });
  if (where.trim()) query.set("location", where.trim());
  if (type) query.set("f_JT", LINKEDIN_TYPE[type]);
  if (mode) query.set("f_WT", LINKEDIN_MODE[mode]);
  return `https://www.linkedin.com/jobs/search/?${query}`;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/**
 * The search words plus the filters, for sites without a filter in their address. On-site and
 * full time add nothing: most listings are both, and few say so.
 */
const MODE_WORD: Record<WorkMode, string> = { remote: "remote", hybrid: "hybrid", onsite: "" };
const TYPE_WORD: Record<JobType, string> = { full_time: "full time", part_time: "part time", contract: "contract", permanent: "permanent" };
/** `allTypes`: also add "full time" and "permanent" (Google reads them; job boards mostly don't). */
const words = ({ what, type, mode }: JobQuery, allTypes = false) => {
  const typeWord = type && (allTypes || type === "part_time" || type === "contract") ? TYPE_WORD[type] : "";
  return [what.trim(), mode ? MODE_WORD[mode] : "", typeWord].filter(Boolean).join(" ");
};

/** Naukri's own form: /senior-software-engineer-jobs-in-bengaluru?k=…&l=… */
export function naukriUrl(query: JobQuery): string {
  const { where } = query;
  const w = words(query);
  const l = where.trim();
  const path = `${slug(w) || "search"}-jobs${l && slug(l) ? `-in-${slug(l)}` : ""}`;
  return `https://www.naukri.com/${path}?k=${encodeURIComponent(w)}${l ? `&l=${encodeURIComponent(l)}` : ""}`;
}

const q = (s: string) => encodeURIComponent(s.trim());
const inPlace = (query: JobQuery) => [words(query, true), query.where.trim() ? `jobs in ${query.where.trim()}` : "jobs"].join(" ");
const INDEED_TYPE: Record<JobType, string> = { full_time: "fulltime", part_time: "parttime", contract: "contract", permanent: "permanent" };

/**
 * Job sites with a public search page, in the order shown. India-first: the India site of each
 * where one exists. Each opens its own search in a new tab; the app never reads these sites.
 */
export const JOB_SITES: { name: string; url: (query: JobQuery) => string }[] = [
  { name: "LinkedIn", url: linkedInUrl },
  { name: "Naukri", url: naukriUrl },
  {
    name: "Indeed",
    url: (query) =>
      `https://in.indeed.com/jobs?q=${q(words({ ...query, type: undefined }))}${query.where.trim() ? `&l=${q(query.where)}` : ""}${query.type ? `&jt=${INDEED_TYPE[query.type]}` : ""}`,
  },
  { name: "Glassdoor", url: (query) => `https://www.glassdoor.co.in/Job/jobs.htm?sc.keyword=${q(`${words(query)} ${query.where}`)}` },
  { name: "Foundit", url: (query) => `https://www.foundit.in/srp/results?query=${q(words(query))}${query.where.trim() ? `&locations=${q(query.where)}` : ""}` },
  {
    name: "Shine",
    url: (query) => `https://www.shine.com/job-search/${slug(words(query)) || "all"}-jobs${slug(query.where) ? `-in-${slug(query.where)}` : ""}`,
  },
  { name: "Google Jobs", url: (query) => `https://www.google.com/search?q=${q(inPlace(query))}&udm=8` },
];
