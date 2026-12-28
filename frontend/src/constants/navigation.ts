import {
  BarChart3,
  BookOpen,
  BriefcaseBusiness,
  Compass,
  Send,
  FileSignature,
  FileText,
  GitCompareArrows,
  GraduationCap,
  Hammer,
  IdCard,
  LayoutDashboard,
  Map as MapIcon,
  Network,
  PenLine,
  ScanSearch,
  Settings,
  Sparkles,
  Telescope,
} from "lucide-react";
import type { ComponentType } from "react";
import { AnanyaIcon } from "@/components/interview/AnanyaIcon";
import { PAGE } from "@/constants/pages";

export type NavItem = {
  id: string;
  label: string;
  /** Shorter label for the mobile tab bar. Falls back to `label`. */
  shortLabel?: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  /** Route path when the screen exists; undefined while the feature is not built yet. */
  to?: string;
  /** Phase in which this screen is delivered (docs/PRODUCTION_IMPLEMENTATION_PLAN.md). */
  phase: number;
  phaseNote: string;
};

/** `collapsible` groups start folded unless the current page is inside them. */
export type NavGroup = { id: string; label: string; collapsible?: boolean; items: NavItem[] };

/** Grouped by the order people use them: resume, then a job, then applying. */
export const NAV_GROUPS: NavGroup[] = [
  {
    id: "home",
    label: "Home",
    items: [{ id: "dashboard", label: PAGE.dashboard, shortLabel: "Home", icon: LayoutDashboard, to: "/", phase: 1, phaseNote: "" }],
  },
  {
    id: "resume",
    label: "1 · Get ready",
    items: [
      { id: "resumes", label: PAGE.resumes, shortLabel: "Resumes", icon: FileText, to: "/resumes", phase: 2, phaseNote: "Master Resume" },
      { id: "analysis", label: PAGE.analysis, icon: ScanSearch, to: "/analysis", phase: 2, phaseNote: "Master Resume" },
      { id: "builder", label: PAGE.builder, icon: PenLine, to: "/builder", phase: 6, phaseNote: "Resume Output" },
    ],
  },
  {
    id: "job",
    label: "2 · Find & match",
    items: [
      { id: "find-jobs", label: PAGE.findJobs, icon: Compass, to: "/find-jobs", phase: 24, phaseNote: "Job search" },
      { id: "job-analyzer", label: PAGE.jobs, icon: Telescope, to: "/jobs", phase: 3, phaseNote: "Job Intelligence" },
      { id: "job-match", label: PAGE.match, icon: GitCompareArrows, to: "/match", phase: 4, phaseNote: "Matching" },
      { id: "tailor", label: PAGE.tailor, shortLabel: "Rewrite", icon: Sparkles, to: "/tailor", phase: 5, phaseNote: "Tailoring" },
    ],
  },
  {
    id: "apply",
    label: "3 · Apply & practice",
    items: [
      { id: "apply-assist", label: PAGE.apply, icon: Send, to: "/apply", phase: 25, phaseNote: "Apply Assist" },
      { id: "cover-letters", label: PAGE.letters, icon: FileSignature, to: "/cover-letters", phase: 22, phaseNote: "Builders" },
      { id: "applications", label: PAGE.applications, shortLabel: "Applied", icon: BriefcaseBusiness, to: "/applications", phase: 7, phaseNote: "Applications" },
      { id: "interview", label: PAGE.interview, icon: AnanyaIcon, to: "/interview", phase: 8, phaseNote: "Interview" },
    ],
  },
  {
    id: "more",
    label: "More tools",
    collapsible: true,
    items: [
      { id: "skill-gap", label: PAGE.gaps, icon: Network, to: "/skill-gaps", phase: 4, phaseNote: "Matching" },
      { id: "market", label: PAGE.market, icon: MapIcon, to: "/market", phase: 21, phaseNote: "Career intelligence" },
      { id: "insights", label: PAGE.insights, icon: BarChart3, to: "/insights", phase: 21, phaseNote: "Career intelligence" },
      { id: "proofs", label: PAGE.proofs, icon: Hammer, to: "/proofs", phase: 21, phaseNote: "Career intelligence" },
      { id: "stories", label: PAGE.stories, icon: BookOpen, to: "/stories", phase: 23, phaseNote: "Interview" },
      { id: "cv-builder", label: PAGE.cv, icon: GraduationCap, to: "/cv-builder", phase: 22, phaseNote: "Builders" },
      { id: "profile-builder", label: PAGE.profile, icon: IdCard, to: "/profile-builder", phase: 23, phaseNote: "Builders" },
    ],
  },
  {
    id: "system",
    label: "System",
    items: [{ id: "settings", label: "Settings", icon: Settings, to: "/settings", phase: 1, phaseNote: "" }],
  },
];

export const ALL_NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/** Bottom tab bar on small screens (Stitch mobile): five primary destinations. */
export const MOBILE_TAB_IDS = ["dashboard", "resumes", "tailor", "applications", "settings"] as const;

export function navDisabledReason(item: NavItem): string {
  return `Not available yet — planned for Phase ${item.phase} (${item.phaseNote}).`;
}
