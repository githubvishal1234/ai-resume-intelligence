import type { ResumeDoc } from "@/services/resumeService";

/** A fixed resume for tests; the gallery's own sample (lib/resumeHelpers.ts) can change freely. */
export const SAMPLE_RESUME: ResumeDoc = {
  contact: { full_name: "Aarav Mehta", headline: "", email: "aarav.mehta@example.com", phone: "+91 98765 43210", location: "Pune, India", links: ["linkedin.com/in/aarav-example"] },
  summary: "Backend engineer with 6+ years of experience, currently at Northwind Retail. Skilled in Python, PostgreSQL, AWS and Docker. Holds a B.Tech in Computer Science.",
  experience: [
    { id: "s-e1", title: "Senior Backend Engineer", company: "Northwind Retail", location: "Pune", start_date: "Mar 2022", end_date: "", current: true, bullets: ["Led the move of order processing to an event-driven service, cutting checkout errors by 38%.", "Built a PostgreSQL reporting layer used by 120 store managers every day.", "Mentored 4 engineers through code reviews and weekly pairing."] },
    { id: "s-e2", title: "Software Engineer", company: "Contoso Labs", location: "Bengaluru", start_date: "Jul 2019", end_date: "Feb 2022", current: false, bullets: ["Designed REST APIs serving 2M requests a day with 99.95% uptime.", "Automated deployments with Docker and GitHub Actions, saving 6 hours a week."] },
  ],
  education: [{ id: "s-d1", institution: "University of Pune", degree: "B.Tech", field_of_study: "Computer Science", start_date: "2015", end_date: "2019", details: [] }],
  skills: ["Python", "PostgreSQL", "AWS", "Docker", "REST APIs", "Kafka", "Git", "Unit testing"].map((name, i) => ({ id: `s-s${i}`, name, category: "" })),
  projects: [],
  certifications: [{ id: "s-c1", name: "AWS Certified Developer – Associate", issuer: "Amazon Web Services", date: "2023" }],
  other: [],
  section_order: [],
};
