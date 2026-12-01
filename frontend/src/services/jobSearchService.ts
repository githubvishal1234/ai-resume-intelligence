import type { components } from "@/types/api";
import type { JobType, WorkMode } from "@/lib/jobSites";
import { api } from "./apiClient";

export type JobSearch = components["schemas"]["JobSearchOut"];
export type JobListing = components["schemas"]["JobListingOut"];
export type JobSearchParams = { resumeId: string; what?: string; where?: string; type?: JobType; mode?: WorkMode; cursor?: string };

export const jobSearchService = {
  /**
   * One page of live openings for a resume. `what`/`where` left out = the resume's own title and
   * city; `cursor` is the previous page's `next_cursor`.
   */
  search: ({ resumeId, what, where, type, mode, cursor }: JobSearchParams) => {
    const query = new URLSearchParams();
    if (what !== undefined) query.set("what", what);
    if (where !== undefined) query.set("where", where);
    if (type) query.set("job_type", type);
    if (mode) query.set("work_mode", mode);
    if (cursor) query.set("cursor", cursor);
    const qs = query.toString();
    return api.get<JobSearch>(`/resumes/${resumeId}/jobs${qs ? `?${qs}` : ""}`);
  },
};
