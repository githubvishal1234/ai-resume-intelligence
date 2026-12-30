import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PAGE } from "@/constants/pages";
import { SAMPLE_RESUME } from "@/lib/resumeHelpers";
import { mockApi, NOT_AUTHED, renderApp, SESSION } from "@/test/utils";

const { said, stop } = vi.hoisted(() => ({ said: [] as string[], stop: vi.fn() }));
const { filmOf } = vi.hoisted(() => ({ filmOf: vi.fn((): { url: string; starts: number[] } | null => null) })); // this PC may have films, GitHub has none
vi.mock("@/components/interview/films", async (original) => ({ ...(await original<typeof import("@/components/interview/films")>()), filmOf }));
vi.mock("@/lib/speech", async (original) => ({
  ...(await original<typeof import("@/lib/speech")>()),
  speak: (text: string) => {
    said.push(text);
    return { done: new Promise(() => undefined), stop, said: () => 0 };
  },
}));

describe("Landing page", () => {
  it("is what a signed-out visitor sees at the site root", async () => {
    mockApi([{ path: "/auth/me", ...NOT_AUTHED }]);
    const { router } = renderApp("/");
    expect(await screen.findByRole("heading", { level: 1, name: /Build a resume that gets read/ })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/welcome");
    // A showcase of templates with the sample resume, and a link to the full gallery.
    for (const name of ["Classic", "Banner · Forest", "Stripe · Charcoal"]) {
      expect(screen.getByRole("img", { name: `Sample resume in the ${name} template` })).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: /Browse all templates/ })).toHaveAttribute("href", "/templates");
    for (const link of screen.getAllByRole("link", { name: /Build my resume/ })) expect(link).toHaveAttribute("href", "/register");
    expect(screen.getAllByRole("link", { name: "Sign in" })[0]).toHaveAttribute("href", "/login");
  });

  it("holds one resume against three jobs, and calls a line proven only when the resume has it", async () => {
    mockApi([{ path: "/auth/me", ...NOT_AUTHED }]);
    renderApp("/welcome");
    const bullets = SAMPLE_RESUME.experience.flatMap((e) => e.bullets);
    for (const [job, verdict] of [["Backend Engineer", "3 of 5 proven"], ["Engineering Manager", "2 of 4 proven"], ["DevOps Engineer", "1 of 5 proven"]] as const) {
      await userEvent.click(await screen.findByRole("button", { name: new RegExp(job) }));
      const rows = within(screen.getByRole("list", { name: `What the ${job} job asks for` })).getAllByRole("listitem");
      const proven = rows.map((r) => r.textContent!.split("Proven: ")[1]).filter(Boolean);
      expect(screen.getByText(new RegExp(verdict))).toBeInTheDocument();
      expect(`${proven.length} of ${rows.length} proven`).toBe(verdict);
      for (const line of proven) expect(bullets).toContain(line);
    }
  });

  it("lets a visitor hear Ananya ask, and stops her when they leave", async () => {
    mockApi([{ path: "/auth/me", ...NOT_AUTHED }]);
    const { router, unmount } = renderApp("/welcome");
    await userEvent.click(await screen.findByRole("button", { name: "Your salary" }));
    expect(said).toEqual([]); // choosing a question makes no sound until someone wants to hear her
    await userEvent.click(screen.getByRole("button", { name: "About your work" }));
    await userEvent.click(screen.getByRole("button", { name: "Hear her ask" }));
    await waitFor(() => expect(said).toEqual(["Tell me about something you built that had to stay up."]));
    stop.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(stop).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Hear her ask" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Your weakness" }));
    await waitFor(() => expect(said.at(-1)).toBe("What is your biggest weakness?"));
    await userEvent.click(screen.getByRole("button", { name: "How should I answer?" }));
    await waitFor(() => expect(said.at(-1)).toMatch(/^Name a real one/));
    expect(screen.getByRole("link", { name: "Practice for my own job" })).toHaveAttribute("href", "/register");
    stop.mockClear();
    expect(router.state.location.pathname).toBe("/welcome");
    unmount();
    expect(stop).toHaveBeenCalledOnce();
  });

  it("plays her film where there is one, and her voice alone where it doesn't play", async () => {
    mockApi([{ path: "/auth/me", ...NOT_AUTHED }]);
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
    filmOf.mockReturnValue({ url: "/film.mp4", starts: [0.1, 3] });
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue();
    said.length = 0;
    const { container, unmount } = renderApp("/welcome");
    await userEvent.click(await screen.findByRole("button", { name: "Hear her ask" }));
    const film = await waitFor(() => container.querySelector<HTMLVideoElement>('video[src="/film.mp4"]')!);
    await waitFor(() => expect(film).toHaveClass("opacity-100"));
    expect(said).toEqual([]);
    film.dispatchEvent(new Event("ended"));
    await waitFor(() => expect(film).toHaveClass("opacity-0"));
    expect(screen.getByRole("button", { name: "Hear her ask" })).toBeInTheDocument();

    play.mockRejectedValue(new Error("not supported"));
    await userEvent.click(screen.getByRole("button", { name: "Hear her ask" }));
    await waitFor(() => expect(said).toEqual(["Tell me about something you built that had to stay up."]));
    pause.mockClear();
    unmount();
    expect(pause.mock.contexts).toContain(film);
    filmOf.mockReturnValue(null);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("says who makes it, and what it does with people's data", async () => {
    mockApi([{ path: "/auth/me", ...NOT_AUTHED }]);
    const { router } = renderApp("/welcome");
    const footer = await screen.findByRole("contentinfo");
    expect(footer).toHaveTextContent("Made by Cortracker");
    await userEvent.click(within(footer).getByRole("link", { name: "Privacy" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Privacy" })).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole("contentinfo")).getByRole("link", { name: "Terms" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Terms" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/terms");
  });

  it("offers the dashboard and the builder to a signed-in user", async () => {
    mockApi([{ path: "/auth/me", body: SESSION }]);
    renderApp("/welcome");
    expect(await screen.findByRole("link", { name: `Open ${PAGE.dashboard}` })).toHaveAttribute("href", "/");
    expect(screen.getAllByRole("link", { name: /Build my resume/ })[0]).toHaveAttribute("href", "/resumes/new");
  });

  it("still sends deep links to sign-in", async () => {
    mockApi([{ path: "/auth/me", ...NOT_AUTHED }]);
    const { router } = renderApp("/jobs");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/login");
  });
});
