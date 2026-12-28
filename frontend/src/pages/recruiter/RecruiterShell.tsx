import { BarChart3, Briefcase, Building2, UserPlus, Users } from "lucide-react";
import { Link, Navigate, Outlet, ScrollRestoration, useLocation } from "react-router-dom";
import { AccountMenu } from "@/components/layout/AccountMenu";
import { BrandMark } from "@/components/layout/BrandMark";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, PageLoading } from "@/components/ui/States";
import { PAGE } from "@/constants/pages";
import { useSession } from "@/hooks/useSession";
import { cn } from "@/lib/cn";

// Requirements is the home page, so it stays highlighted on a requirement and its candidates.
// `short` labels the phone tab bar, where "Requirements" doesn't fit.
const NAV = [
  { to: "/recruiter", label: "Requirements", short: "Jobs", icon: Briefcase },
  { to: "/recruiter/clients", label: "Clients", short: "Clients", icon: Building2 },
  { to: "/recruiter/pool", label: "Talent pool", short: "Pool", icon: Users },
  { to: "/recruiter/reports", label: "Reports", short: "Reports", icon: BarChart3 },
  { to: "/recruiter/team", label: "Team", short: "Team", icon: UserPlus },
];

/**
 * The recruiter portal's frame: its own header and navigation, separate from the job seeker
 * app. Only recruiter accounts get in; a job seeker who lands here is told so.
 */
export function RecruiterShell() {
  const session = useSession();
  const { pathname } = useLocation();
  if (session.isPending) return <div className="p-6"><PageLoading label="Checking your session" /></div>;
  if (!session.data) return <Navigate to="/recruiter/login" replace />;
  const user = session.data.user;
  if (user.account_type !== "recruiter") {
    return (
      <div className="mx-auto max-w-xl p-6 pt-16">
        <EmptyState
          title="This area is for recruiter accounts"
          description={user.account_type === "client" ? "You're signed in with a client company account." : "You're signed in with a job seeker account. Recruiters sign in separately."}
          action={<ButtonLink to={user.account_type === "client" ? "/client" : "/"} variant="primary">{user.account_type === "client" ? "Go to my company's portal" : `Back to ${PAGE.dashboard}`}</ButtonLink>}
        />
      </div>
    );
  }
  const items = NAV.filter((n) => n.to !== "/recruiter/team" || !user.team_owner_id);
  const active = (to: string) =>
    to === "/recruiter" ? !/^\/recruiter\/(clients|pool|reports|team|settings)/.test(pathname) : pathname.startsWith(to);
  return (
    <div className="min-h-dvh bg-surface">
      <header className="sticky top-0 z-10 border-b border-hairline bg-surface/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1180px] items-center gap-4 px-4 sm:px-6">
          <Link to="/recruiter" className="flex shrink-0 items-center gap-2">
            <BrandMark />
            {/* Hidden while the full menu shares the header with less room (1024 to 1279 px). */}
            <span className="hidden whitespace-nowrap rounded-full bg-primary-fixed px-2.5 py-0.5 text-label-sm font-semibold text-on-primary-fixed sm:inline lg:hidden xl:inline">for Recruiters</span>
          </Link>
          {/* Wide screens have it here; phones and tablets, in the tab bar at the bottom. */}
          <nav aria-label="Recruiter" className="ml-2 hidden gap-1 lg:flex">
            {items.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                aria-current={active(to) ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-control px-2.5 py-1.5 text-body-md transition-colors",
                  active(to) ? "bg-primary-fixed font-medium text-on-primary-fixed" : "text-on-surface-variant hover:bg-surface-container-low",
                )}
              >
                <Icon className="size-4" aria-hidden /> {label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <AccountMenu user={{ display_name: user.display_name, email: user.email }} settingsTo="/recruiter/settings" />
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-[1180px] px-4 pb-24 pt-6 sm:px-6 lg:pb-16 lg:pt-8">
        <Outlet />
        <ScrollRestoration />
      </main>
      <nav
        aria-label="Recruiter"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-surface-container-lowest pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="grid auto-cols-fr grid-flow-col">
          {items.map(({ to, short, icon: Icon }) => (
            <li key={to}>
              <Link
                to={to}
                aria-current={active(to) ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-label-sm",
                  active(to) ? "font-semibold text-primary" : "text-on-surface-variant",
                )}
              >
                <Icon className="size-5" aria-hidden />
                {short}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
