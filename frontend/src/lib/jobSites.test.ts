import { describe, expect, it } from "vitest";
import { emptyResume } from "@/services/resumeService";
import { defaultQuery, JOB_SITES, linkedInUrl, naukriUrl } from "./jobSites";

describe("job site links", () => {
  it("builds Naukri's own search address, with and without a location", () => {
    expect(naukriUrl({ what: "Senior Software Engineer", where: "Bengaluru" })).toBe(
      "https://www.naukri.com/senior-software-engineer-jobs-in-bengaluru?k=Senior%20Software%20Engineer&l=Bengaluru",
    );
    expect(naukriUrl({ what: "C++ / .NET developer", where: " " })).toBe(
      "https://www.naukri.com/c-net-developer-jobs?k=C%2B%2B%20%2F%20.NET%20developer",
    );
  });

  it("builds LinkedIn's job search address", () => {
    expect(linkedInUrl({ what: "Data Engineer", where: "Pune" })).toBe(
      "https://www.linkedin.com/jobs/search/?keywords=Data+Engineer&location=Pune",
    );
    expect(linkedInUrl({ what: "Data Engineer", where: "" })).toBe("https://www.linkedin.com/jobs/search/?keywords=Data+Engineer");
  });

  it("takes the resume's latest title and city, like the backend", () => {
    const doc = emptyResume();
    doc.contact.location = "Bengaluru, India";
    doc.contact.headline = "Backend engineer";
    expect(defaultQuery(doc)).toEqual({ what: "Backend engineer", where: "Bengaluru" });
    doc.experience = [{ id: "e1", title: "  Senior   Software Engineer ", company: "", location: "", start_date: "", end_date: "", current: true, bullets: [] }];
    expect(defaultQuery(doc).what).toBe("Senior Software Engineer");
  });

  it("builds each site's search for the same words", () => {
    const urls = Object.fromEntries(JOB_SITES.map((s) => [s.name, s.url({ what: "GenAI Engineer", where: "Hyderabad" })]));
    expect(Object.keys(urls)).toEqual(["LinkedIn", "Naukri", "Indeed", "Glassdoor", "Foundit", "Shine", "Google Jobs"]);
    expect(urls.Indeed).toBe("https://in.indeed.com/jobs?q=GenAI%20Engineer&l=Hyderabad");
    expect(urls.Glassdoor).toBe("https://www.glassdoor.co.in/Job/jobs.htm?sc.keyword=GenAI%20Engineer%20Hyderabad");
    expect(urls.Foundit).toBe("https://www.foundit.in/srp/results?query=GenAI%20Engineer&locations=Hyderabad");
    expect(urls.Shine).toBe("https://www.shine.com/job-search/genai-engineer-jobs-in-hyderabad");
    expect(urls["Google Jobs"]).toBe("https://www.google.com/search?q=GenAI%20Engineer%20jobs%20in%20Hyderabad&udm=8");
    const anywhere = Object.fromEntries(JOB_SITES.map((s) => [s.name, s.url({ what: "Data Engineer", where: "" })]));
    expect(anywhere.Indeed).toBe("https://in.indeed.com/jobs?q=Data%20Engineer");
    expect(anywhere.Shine).toBe("https://www.shine.com/job-search/data-engineer-jobs");
    const remote = Object.fromEntries(JOB_SITES.map((s) => [s.name, s.url({ what: "QA", where: "Pune", type: "contract", mode: "remote" })]));
    expect(remote.LinkedIn).toBe("https://www.linkedin.com/jobs/search/?keywords=QA&location=Pune&f_JT=C&f_WT=2");
    expect(remote.Indeed).toBe("https://in.indeed.com/jobs?q=QA%20remote&l=Pune&jt=contract");
    expect(remote.Naukri).toBe("https://www.naukri.com/qa-remote-contract-jobs-in-pune?k=QA%20remote%20contract&l=Pune");
    const intern = Object.fromEntries(JOB_SITES.map((s) => [s.name, s.url({ what: "QA", where: "", type: "internship" })]));
    expect(intern.LinkedIn).toBe("https://www.linkedin.com/jobs/search/?keywords=QA&f_JT=I");
    expect(intern.Indeed).toBe("https://in.indeed.com/jobs?q=QA&jt=internship");
    expect(intern.Naukri).toBe("https://www.naukri.com/qa-internship-jobs?k=QA%20internship");
    const fullTime = { what: "QA", where: "", type: "full_time", mode: "onsite" } as const;
    expect(JOB_SITES.find((s) => s.name === "Foundit")!.url(fullTime)).toBe("https://www.foundit.in/srp/results?query=QA");
    expect(JOB_SITES.find((s) => s.name === "Google Jobs")!.url(fullTime)).toBe("https://www.google.com/search?q=QA%20full%20time%20jobs&udm=8");
    expect(anywhere["Google Jobs"]).toBe("https://www.google.com/search?q=Data%20Engineer%20jobs&udm=8");
  });
});
