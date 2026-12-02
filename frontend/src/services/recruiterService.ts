import type { components } from "@/types/api";
import { api, apiUrl } from "./apiClient";

export type RecruiterJobSummary = components["schemas"]["RecruiterJobSummaryOut"];
export type RecruiterJob = components["schemas"]["RecruiterJobOut"];
export type RecruiterJobInput = components["schemas"]["RecruiterJobIn"];
export type RecruiterJobPatch = components["schemas"]["RecruiterJobPatch"];
export type ApplicantSummary = components["schemas"]["ApplicantSummaryOut"];
export type Applicant = components["schemas"]["ApplicantOut"];
export type ApplicantStatus = "new" | "shortlisted" | "rejected" | "hired";
export type PublicJob = components["schemas"]["PublicJobOut"];

export const APPLICANT_STATUSES: [ApplicantStatus, string][] = [
  ["new", "New"],
  ["shortlisted", "Shortlisted"],
  ["rejected", "Rejected"],
  ["hired", "Hired"],
];

export const recruiterService = {
  jobs: () => api.get<RecruiterJobSummary[]>("/recruiter/jobs"),
  job: (id: string) => api.get<RecruiterJob>(`/recruiter/jobs/${id}`),
  createJob: (input: RecruiterJobInput) => api.post<RecruiterJob>("/recruiter/jobs", input),
  updateJob: (id: string, patch: RecruiterJobPatch) => api.patch<RecruiterJob>(`/recruiter/jobs/${id}`, patch),
  deleteJob: (id: string) => api.delete<void>(`/recruiter/jobs/${id}`),
  applicants: (jobId: string, status?: ApplicantStatus) =>
    api.get<ApplicantSummary[]>(`/recruiter/jobs/${jobId}/applicants${status ? `?status=${status}` : ""}`),
  applicant: (id: string) => api.get<Applicant>(`/recruiter/applicants/${id}`),
  updateApplicant: (id: string, patch: { status?: ApplicantStatus; notes?: string }) =>
    api.patch<Applicant>(`/recruiter/applicants/${id}`, patch),
  resumeUrl: (id: string) => apiUrl(`/recruiter/applicants/${id}/resume`),
};

/** The public side of a posting: anyone with the link, no account. */
export const careersService = {
  job: (token: string) => api.get<PublicJob>(`/careers/${encodeURIComponent(token)}`),
  apply: (token: string, input: { name: string; email: string; phone: string; consent: boolean; file: File }) => {
    const form = new FormData();
    form.set("name", input.name);
    form.set("email", input.email);
    if (input.phone.trim()) form.set("phone", input.phone);
    form.set("consent", String(input.consent));
    form.set("file", input.file);
    return api.post<{ job_title: string; company: string }>(`/careers/${encodeURIComponent(token)}/apply`, form);
  },
};

/** The full public link a recruiter shares, e.g. https://corcareer.in/careers/abc… */
export function applyLink(token: string): string {
  return `${window.location.origin}/careers/${token}`;
}
