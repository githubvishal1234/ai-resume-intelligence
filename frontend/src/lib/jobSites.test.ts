import { describe, expect, it } from "vitest";
import { emptyResume } from "@/services/resumeService";
import { defaultQuery, linkedInUrl, naukriUrl } from "./jobSites";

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
});
