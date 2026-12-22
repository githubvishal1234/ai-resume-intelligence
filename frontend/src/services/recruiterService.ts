import type { components } from "@/types/api";
import { api, apiUrl } from "./apiClient";

type S = components["schemas"];
export type RecruiterJobSummary = S["RecruiterJobSummaryOut"];
export type RecruiterJob = S["RecruiterJobOut"];
export type RecruiterJobInput = S["RecruiterJobIn"];
export type RecruiterJobPatch = S["RecruiterJobPatch"];
export type ApplicantSummary = S["ApplicantSummaryOut"];
export type Applicant = S["ApplicantOut"];
export type VendorClient = S["ClientOut"];
export type PoolCandidate = S["PoolCandidateOut"];
export type PoolUpload = S["PoolUploadOut"];
export type PoolMatch = S["PoolMatchOut"];
export type PublicJob = S["PublicJobOut"];
export type ClientJob = S["ClientJobOut"];
export type ClientJobDetail = S["ClientJobDetailOut"];
export type ClientCandidate = S["ClientCandidateOut"];
export type ClientCandidateDetail = S["ClientCandidateDetailOut"];
export type Activity = S["ActivityOut"];
export type ActivityKind = S["ActivityIn"]["kind"];
export type Priority = NonNullable<S["RecruiterJobPatch"]["priority"]>;
export type Team = S["TeamOut"];
export type ReportRow = S["ReportRowOut"];
type Interview = Partial<Pick<S["ApplicantPatch"], "interview_at" | "interview_round" | "interview_note">>;

/** Where a person is in a requirement's pipeline (the vendor's side). */
export type PipelineStatus = "new" | "contacted" | "interested" | "not_interested" | "forwarded" | "rejected";
export const PIPELINE: [PipelineStatus, string][] = [
  ["new", "New"],
  ["contacted", "Contacted"],
  ["interested", "Interested"],
  ["not_interested", "Not interested"],
  ["forwarded", "Forwarded"],
  ["rejected", "Rejected"],
];
/** What the vendor sets directly; "Interested" comes from recording consent, "Forwarded" from forwarding. */
export type VendorStatus = "new" | "contacted" | "not_interested" | "rejected";
export const VENDOR_STATUSES: [VendorStatus, string][] = [
  ["new", "New"],
  ["contacted", "Contacted"],
  ["not_interested", "Not interested"],
  ["rejected", "Rejected"],
];
/** The client company's decision on a forwarded profile. */
export type Decision = "interview" | "selected" | "rejected";
export const DECISIONS: [Decision, string][] = [
  ["interview", "Interview"],
  ["selected", "Selected"],
  ["rejected", "Rejected"],
];
/** What agencies send with a profile; free text such as "18 LPA" or "30 days". */
export type SubmissionField = "current_ctc" | "expected_ctc" | "notice_period";
export const SUBMISSION_FIELDS: [SubmissionField, string, string][] = [
  ["current_ctc", "Current CTC", "e.g. 18 LPA"],
  ["expected_ctc", "Expected CTC", "e.g. 24 LPA"],
  ["notice_period", "Notice period", "e.g. 30 days"],
];
export const pipelineLabel =(s: string) => PIPELINE.find(([v]) => v === s)?.[1] ?? s;
export const decisionLabel = (s: string | null | undefined) =>
  !s || s === "pending" ? "Awaiting decision" : (DECISIONS.find(([v]) => v === s)?.[1] ?? s);

export const recruiterService = {
  jobs: () => api.get<RecruiterJobSummary[]>("/recruiter/jobs"),
  job: (id: string) => api.get<RecruiterJob>(`/recruiter/jobs/${id}`),
  createJob: (input: RecruiterJobInput) => api.post<RecruiterJob>("/recruiter/jobs", input),
  updateJob: (id: string, patch: RecruiterJobPatch) => api.patch<RecruiterJob>(`/recruiter/jobs/${id}`, patch),
  deleteJob: (id: string) => api.delete<void>(`/recruiter/jobs/${id}`),
  matches: (jobId: string) => api.get<PoolMatch[]>(`/recruiter/jobs/${jobId}/matches`),
  addToPipeline: (jobId: string, poolCandidateId: string) =>
    api.post<Applicant>(`/recruiter/jobs/${jobId}/pipeline`, { pool_candidate_id: poolCandidateId }),
  applicants: (jobId: string, status?: PipelineStatus) =>
    api.get<ApplicantSummary[]>(`/recruiter/jobs/${jobId}/applicants${status ? `?status=${status}` : ""}`),
  applicant: (id: string) => api.get<Applicant>(`/recruiter/applicants/${id}`),
  deleteApplicant: (id: string) => api.delete<void>(`/recruiter/applicants/${id}`),
  updateApplicant: (id: string, patch: { status?: VendorStatus; notes?: string } & Partial<Record<SubmissionField, string>> & Interview) =>
    api.patch<Applicant>(`/recruiter/applicants/${id}`, patch),
  recordConsent: (id: string, note: string) => api.post<Applicant>(`/recruiter/applicants/${id}/consent`, { note }),
  forward: (id: string) => api.post<Applicant>(`/recruiter/applicants/${id}/forward`),
  resumeUrl: (id: string) => apiUrl(`/recruiter/applicants/${id}/resume`),
  activities: (id: string) => api.get<Activity[]>(`/recruiter/applicants/${id}/activities`),
  addActivity: (id: string, input: S["ActivityIn"]) => api.post<Activity>(`/recruiter/applicants/${id}/activities`, input),
  team: () => api.get<Team>("/recruiter/team"),
  newTeamInvite: () => api.post<Team>("/recruiter/team/invite"),
  removeMember: (id: string) => api.delete<void>(`/recruiter/team/${id}`),
  report: () => api.get<ReportRow[]>("/recruiter/reports"),
  clients: () => api.get<VendorClient[]>("/recruiter/clients"),
  createClient: (name: string) => api.post<VendorClient>("/recruiter/clients", { name }),
  resetInvite: (id: string) => api.post<VendorClient>(`/recruiter/clients/${id}/invite`),
  deleteClient: (id: string) => api.delete<void>(`/recruiter/clients/${id}`),
  pool: (q = "", minYears?: number) => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (minYears) params.set("min_years", String(minYears));
    const query = params.toString();
    return api.get<PoolCandidate[]>(`/recruiter/pool${query ? `?${query}` : ""}`);
  },
  uploadPool: (files: File[]) => {
    const form = new FormData();
    for (const file of files) form.append("files", file);
    return api.post<PoolUpload>("/recruiter/pool", form);
  },
  updatePool: (id: string, patch: { name?: string; email?: string; phone?: string }) =>
    api.patch<PoolCandidate>(`/recruiter/pool/${id}`, patch),
  deletePool: (id: string) => api.delete<void>(`/recruiter/pool/${id}`),
  poolResumeUrl: (id: string) => apiUrl(`/recruiter/pool/${id}/resume`),
};

/** The client company's portal. */
export const clientService = {
  jobs: () => api.get<ClientJob[]>("/client/jobs"),
  job: (id: string) => api.get<ClientJobDetail>(`/client/jobs/${id}`),
  addJob: (input: S["ClientJobIn"]) => api.post<ClientJobDetail>("/client/jobs", input),
  candidates: (jobId: string) => api.get<ClientCandidate[]>(`/client/jobs/${jobId}/candidates`),
  candidate: (id: string) => api.get<ClientCandidateDetail>(`/client/candidates/${id}`),
  decide: (id: string, patch: { client_status?: Decision; client_feedback?: string } & Interview) =>
    api.patch<ClientCandidateDetail>(`/client/candidates/${id}`, patch),
  invite: (token: string) => api.get<{ client_name: string; vendor_company: string | null }>(`/client-invites/${encodeURIComponent(token)}`),
  resumeUrl: (id: string) => apiUrl(`/client/candidates/${id}/resume`),
};

/** The public side of a requirement: anyone with the link, no account. */
export const careersService = {
  job: (token: string) => api.get<PublicJob>(`/careers/${encodeURIComponent(token)}`),
  apply: (token: string, input: { name: string; email: string; phone: string; consent: boolean; file: File }) => {
    const form = new FormData();
    form.set("name", input.name);
    form.set("email", input.email);
    if (input.phone.trim()) form.set("phone", input.phone);
    form.set("consent", String(input.consent));
    form.set("file", input.file);
    return api.post<S["AppliedOut"]>(`/careers/${encodeURIComponent(token)}/apply`, form);
  },
};

/** Full links for sharing, on whatever address the app runs. */
export const applyLink = (token: string) => `${window.location.origin}/careers/${token}`;
export const inviteLink = (token: string) => `${window.location.origin}/client/join/${token}`;
export const teamLink = (token: string) => `${window.location.origin}/recruiter/join/${token}`;
export const teamInvite = (token: string) =>
  api.get<S["TeamInviteOut"]>(`/team-invites/${encodeURIComponent(token)}`);
