/**
 * What each page is called. The menu, the page titles, links from one page to another and the
 * public site all take the name from here, so renaming a page is one line. The AI assistant has its
 * own copy (backend/app/assistant/router.py), which a test compares with this one.
 */
export const PAGE = {
  dashboard: "My Career Desk",
  resumes: "Resume Locker",
  quick: "Quick Builder",
  analysis: "Resume Health Check",
  builder: "Design & Download",
  findJobs: "Jobs That Fit",
  jobs: "Job Explainer",
  match: "My Job Scorecard",
  tailor: "Rewrite for a Job",
  apply: "Application Pack",
  letters: "Cover Letter Drafts",
  applications: "Where I Applied",
  interview: "Practice with Ananya",
  gaps: "Missing Skills",
  market: "Market Map",
  insights: "Callback Insights",
  proofs: "Proof Board",
  stories: "Story Bank",
  cv: "Academic CV",
  profile: "About Me Writer",
} as const;
