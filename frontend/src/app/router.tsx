import type { ComponentType } from "react";
import { createBrowserRouter, createMemoryRouter, type RouteObject } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { AuthLayout } from "@/pages/auth/AuthLayout";
import { DashboardPage } from "@/pages/DashboardPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { PageLoading } from "@/components/ui/States";
import { RedirectIfAuthed, RequireAuth } from "./RequireAuth";

/**
 * Route-level code splitting: each screen loads on first visit. The shell, dashboard and
 * not-found page stay in the main bundle. The sign-in pages are split out too, so their form
 * libraries (zod, react-hook-form) stay off the landing page and the dashboard.
 */
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return { lazy: async () => ({ Component: (await load())[name] }) };
}

function AppLoading() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-surface">
      <PageLoading label="Loading the app" />
    </div>
  );
}

export const routes: RouteObject[] = [
  // Public product page; signed-out visitors to "/" land here (see RequireAuth).
  { path: "/welcome", HydrateFallback: AppLoading, ...page(() => import("@/pages/LandingPage"), "LandingPage") },
  { path: "/pricing", HydrateFallback: AppLoading, ...page(() => import("@/pages/PricingPage"), "PricingPage") },
  { path: "/privacy", HydrateFallback: AppLoading, ...page(() => import("@/pages/legal/LegalPages"), "PrivacyPage") },
  { path: "/terms", HydrateFallback: AppLoading, ...page(() => import("@/pages/legal/LegalPages"), "TermsPage") },
  { path: "/templates", HydrateFallback: AppLoading, ...page(() => import("@/pages/TemplatesPage"), "TemplatesPage") },
  // The public page behind a recruiter's apply link: no account, separate from both apps.
  { path: "/careers/:token", HydrateFallback: AppLoading, ...page(() => import("@/pages/careers/CareersPage"), "CareersPage") },
  // The recruiter portal: its own sign-in and frame, separate from the job seeker app.
  {
    HydrateFallback: AppLoading,
    ...page(() => import("@/pages/recruiter/RecruiterAuthPages"), "RecruiterAuthLayout"),
    children: [
      { path: "/recruiter/login", ...page(() => import("@/pages/recruiter/RecruiterAuthPages"), "RecruiterLoginPage") },
      { path: "/recruiter/register", ...page(() => import("@/pages/recruiter/RecruiterAuthPages"), "RecruiterRegisterPage") },
      { path: "/recruiter/join/:token", ...page(() => import("@/pages/recruiter/RecruiterAuthPages"), "RecruiterJoinTeamPage") },
      { path: "/recruiter/forgot-password", ...page(() => import("@/pages/auth/PasswordResetPages"), "ForgotPasswordPage") },
      { path: "/recruiter/reset-password", ...page(() => import("@/pages/auth/PasswordResetPages"), "ResetPasswordPage") },
    ],
  },
  {
    HydrateFallback: AppLoading,
    ...page(() => import("@/pages/recruiter/RecruiterShell"), "RecruiterShell"),
    children: [
      { path: "/recruiter", ...page(() => import("@/pages/recruiter/RecruiterJobPages"), "RecruiterJobsPage") },
      { path: "/recruiter/jobs/new", ...page(() => import("@/pages/recruiter/RecruiterJobPages"), "RecruiterNewJobPage") },
      { path: "/recruiter/jobs/:jobId", ...page(() => import("@/pages/recruiter/RecruiterJobPages"), "RecruiterJobPage") },
      { path: "/recruiter/applicants/:applicantId", ...page(() => import("@/pages/recruiter/RecruiterJobPages"), "RecruiterApplicantPage") },
      { path: "/recruiter/clients", ...page(() => import("@/pages/recruiter/RecruiterVendorPages"), "RecruiterClientsPage") },
      { path: "/recruiter/pool", ...page(() => import("@/pages/recruiter/RecruiterVendorPages"), "RecruiterPoolPage") },
      { path: "/recruiter/reports", ...page(() => import("@/pages/recruiter/RecruiterVendorPages"), "RecruiterReportsPage") },
      { path: "/recruiter/team", ...page(() => import("@/pages/recruiter/RecruiterVendorPages"), "RecruiterTeamPage") },
      { path: "/recruiter/settings", ...page(() => import("@/pages/SettingsPage"), "PortalSettingsPage") },
    ],
  },
  // The client company (employer) portal: its own sign-in, joined through the vendor's invite.
  {
    HydrateFallback: AppLoading,
    ...page(() => import("@/pages/client/ClientPages"), "ClientAuthLayout"),
    children: [
      { path: "/client/login", ...page(() => import("@/pages/client/ClientPages"), "ClientLoginPage") },
      { path: "/client/join/:token", ...page(() => import("@/pages/client/ClientPages"), "ClientJoinPage") },
      { path: "/client/forgot-password", ...page(() => import("@/pages/auth/PasswordResetPages"), "ForgotPasswordPage") },
      { path: "/client/reset-password", ...page(() => import("@/pages/auth/PasswordResetPages"), "ResetPasswordPage") },
    ],
  },
  {
    HydrateFallback: AppLoading,
    ...page(() => import("@/pages/client/ClientPages"), "ClientShell"),
    children: [
      { path: "/client", ...page(() => import("@/pages/client/ClientPages"), "ClientJobsPage") },
      { path: "/client/jobs/new", ...page(() => import("@/pages/client/ClientPages"), "ClientNewJobPage") },
      { path: "/client/jobs/:jobId", ...page(() => import("@/pages/client/ClientPages"), "ClientJobPage") },
      { path: "/client/candidates/:candidateId", ...page(() => import("@/pages/client/ClientPages"), "ClientCandidatePage") },
      { path: "/client/settings", ...page(() => import("@/pages/SettingsPage"), "PortalSettingsPage") },
    ],
  },
  {
    HydrateFallback: AppLoading,
    element: <RedirectIfAuthed />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: "/login", ...page(() => import("@/pages/auth/LoginPage"), "LoginPage") },
          { path: "/register", ...page(() => import("@/pages/auth/RegisterPage"), "RegisterPage") },
          { path: "/forgot-password", ...page(() => import("@/pages/auth/PasswordResetPages"), "ForgotPasswordPage") },
        ],
      },
    ],
  },
  {
    // A reset link works whether or not this browser is signed in.
    HydrateFallback: AppLoading,
    element: <AuthLayout />,
    children: [{ path: "/reset-password", ...page(() => import("@/pages/auth/PasswordResetPages"), "ResetPasswordPage") }],
  },
  {
    HydrateFallback: AppLoading,
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, path: "/", element: <DashboardPage /> },
          { path: "/settings", ...page(() => import("@/pages/SettingsPage"), "SettingsPage") },
          { path: "/admin", ...page(() => import("@/pages/admin/AdminPage"), "AdminPage") },
          { path: "/resumes", ...page(() => import("@/pages/resumes/ResumesPage"), "ResumesPage") },
          { path: "/resumes/upload", ...page(() => import("@/pages/resumes/UploadPage"), "UploadPage") },
          { path: "/resumes/new", ...page(() => import("@/pages/resumes/QuickBuilderPage"), "QuickBuilderPage") },
          { path: "/resumes/imports/:importId", ...page(() => import("@/pages/resumes/ImportReviewPage"), "ImportReviewPage") },
          { path: "/resumes/:resumeId", ...page(() => import("@/pages/resumes/ResumeDetailPage"), "ResumeDetailPage") },
          { path: "/resumes/:resumeId/edit", ...page(() => import("@/pages/resumes/ResumeEditPage"), "ResumeEditPage") },
          { path: "/resumes/:resumeId/versions", ...page(() => import("@/pages/resumes/VersionsPage"), "VersionsPage") },
          { path: "/resumes/:resumeId/analysis", ...page(() => import("@/pages/resumes/AnalysisPage"), "AnalysisPage") },
          { path: "/analysis", ...page(() => import("@/pages/resumes/AnalysisPage"), "AnalysisRedirect") },
          { path: "/jobs", ...page(() => import("@/pages/jobs/JobsPage"), "JobsPage") },
          { path: "/jobs/new", ...page(() => import("@/pages/jobs/JobNewPage"), "JobNewPage") },
          { path: "/apply", ...page(() => import("@/pages/apply/ApplyAssistPage"), "ApplyAssistPage") },
          { path: "/find-jobs", ...page(() => import("@/pages/jobs/FindJobsPage"), "FindJobsPage") },
          { path: "/jobs/:jobId", ...page(() => import("@/pages/jobs/JobDetailPage"), "JobDetailPage") },
          { path: "/jobs/:jobId/match", ...page(() => import("@/pages/match/MatchPages"), "MatchPage") },
          { path: "/jobs/:jobId/gaps", ...page(() => import("@/pages/match/MatchPages"), "GapPage") },
          { path: "/match", ...page(() => import("@/pages/match/MatchPages"), "MatchIndexPage") },
          { path: "/skill-gaps", ...page(() => import("@/pages/match/MatchPages"), "GapIndexPage") },
          { path: "/tailor", ...page(() => import("@/pages/tailor/TailorIndexPage"), "TailorIndexPage") },
          { path: "/cv-builder", ...page(() => import("@/pages/builder/BuilderPage"), "CvBuilderPage") },
          { path: "/profile-builder", ...page(() => import("@/pages/builder/ProfileBuilderPage"), "ProfileBuilderPage") },
          { path: "/cover-letters", ...page(() => import("@/pages/letters/CoverLetterPages"), "CoverLettersPage") },
          { path: "/cover-letters/:letterId", ...page(() => import("@/pages/letters/CoverLetterPages"), "CoverLetterEditPage") },
          { path: "/builder", ...page(() => import("@/pages/builder/BuilderPage"), "BuilderPage") },
          { path: "/tailor/:sessionId", ...page(() => import("@/pages/tailor/TailorReviewPage"), "TailorReviewPage") },
          { path: "/applications", ...page(() => import("@/pages/applications/ApplicationPages"), "ApplicationsPage") },
          { path: "/applications/new", ...page(() => import("@/pages/applications/ApplicationPages"), "ApplicationNewPage") },
          { path: "/applications/:applicationId", ...page(() => import("@/pages/applications/ApplicationPages"), "ApplicationDetailPage") },
          { path: "/notifications", ...page(() => import("@/pages/applications/NotificationsPage"), "NotificationsPage") },
          { path: "/insights", ...page(() => import("@/pages/insights/CallbackInsightsPage"), "CallbackInsightsPage") },
          { path: "/market", ...page(() => import("@/pages/insights/MarketMapPage"), "MarketMapPage") },
          { path: "/proofs", ...page(() => import("@/pages/insights/ProofBoardPage"), "ProofBoardPage") },
          { path: "/stories", ...page(() => import("@/pages/stories/StoryBankPage"), "StoryBankPage") },
          { path: "/interview", ...page(() => import("@/pages/interview/InterviewPages"), "InterviewIndexPage") },
          { path: "/interview/:prepId", ...page(() => import("@/pages/interview/InterviewPages"), "PrepPage") },
          { path: "/interview/sessions/:sessionId", ...page(() => import("@/pages/interview/InterviewPages"), "PracticePage") },
          { path: "/interview/sessions/:sessionId/live", ...page(() => import("@/pages/interview/LiveInterviewPage"), "LiveInterviewPage") },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}

/** For tests: same route table, in-memory history. */
export function createTestRouter(initialPath: string) {
  return createMemoryRouter(routes, { initialEntries: [initialPath] });
}
