import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { proofOf, ProofRows, ProofText, proves } from "./Proof";

it("marks a proven line without changing its words", () => {
  const { container } = render(<ProofText>Cut checkout errors by 38%.</ProofText>);
  expect(container.textContent).toBe("Cut checkout errors by 38%.");
  expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
});

it("lets a line without spaces wrap", () => {
  const { container } = render(<ProofText>https://example.com/a/very/long/address/to/a/portfolio</ProofText>);
  expect(container.querySelector(".whitespace-nowrap")!.textContent).toHaveLength(20);
});

it("calls something proven only when a line of work shows it", () => {
  expect(proofOf("strong", [{ kind: "experience" }])).toBe("proven");
  expect(proofOf("strong", [])).toBe("partly"); // met by similar words alone
  expect(proofOf("partial", [{ kind: "skill" }, { kind: "summary" }])).toBe("listed");
  expect(proofOf("partial", [{ kind: "experience" }, { kind: "skill" }])).toBe("partly"); // one skill of two
  expect(proofOf("partial", [{ kind: "education" }])).toBe("partly"); // a lower degree
  expect(proofOf("missing", [])).toBe("missing");
  expect(["experience", "project", "education", "certification", "skill", "summary"].filter(proves)).toEqual(["experience", "project", "education", "certification"]);
});

it("says in words what the marks show", () => {
  render(
    <ProofRows
      label="Asked for"
      rows={[{ ask: "Python", state: "proven", line: <ProofText>Built it in Python.</ProofText> }, { ask: "Docker", state: "listed" }, { ask: "AWS", state: "missing" }]}
    />,
  );
  const rows = within(screen.getByRole("list", { name: "Asked for" })).getAllByRole("listitem");
  expect(rows[0]).toHaveTextContent("PythonProven: Built it in Python.");
  expect(within(rows[1]!).getAllByText("Only listed")[0]).toHaveClass("sr-only");
  expect(within(rows[2]!).getAllByText("Missing")[0]).toHaveClass("sr-only");
});
