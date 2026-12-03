import { BarChart3, Briefcase, Building2, LogOut, UserPlus, Users } from "lucide-react";
import { Link, Navigate, Outlet, ScrollRestoration, useLocation } from "react-router-dom";
import { BrandMark } from "@/components/layout/BrandMark";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState, PageLoading } from "@/components/ui/States";
import { useLogout, useSession } from "@/hooks/useSession";
import { cn } from "@/lib/cn";

// Requirements is the home page, so it stays highlighted on a requirement and its candidates.
const NAV = [
  { to: "/recruiter", label: "Requirements", icon: Briefcase },
  { to: "/recruiter/clients", label: "Clients", icon: Building2 },
  { to: "/recruiter/pool", label: "Talent pool", icon: Users },
  { to: "/recruiter/reports", label: "Reports", icon: BarChart3 },
  { to: "/recruiter/team", label: "Team", icon: UserPlus },
];

/**
 * The recruiter portal's frame: its own header and navigation, separate from the job seeker
 * app. Only recruiter accounts get in; a job seeker who lands here is told so.
 */
export function RecruiterShell() {
  const session = useSession();
  const logout = useLogout();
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
          action={<ButtonLink to={user.account_type === "client" ? "/client" : "/"} variant="primary">{user.account_type === "client" ? "Go to my company's portal" : "Back to my dashboard"}</ButtonLink>}
        />
      </div>
    );
  }
  return (
    <div className="min-h-dvh bg-surface">
      <header className="sticky top-0 z-10 border-b border-hairline bg-surface/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1180px] items-center gap-4 px-4 sm:px-6">
          <Link to="/recruiter" className="flex shrink-0 items-center gap-2">
            <BrandMark />
            <span className="hidden whitespace-nowrap rounded-full bg-primary-fixed px-2.5 py-0.5 text-label-sm font-semibold text-on-primary-fixed sm:inline">for Recruiters</span>
          </Link>
          <nav aria-label="Recruiter" className="ml-2 flex gap-1">
            {NAV.filter((n) => n.to !== "/recruiter/team" || !user.team_owner_id).map(({ to, label, icon: Icon }) => {
              const active = to === "/recruiter" ? !/^\/recruiter\/(clients|pool|reports|team)/.test(pathname) : pathname.startsWith(to);
              return (
                <Link
                  key={to}
                  to={to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-control px-2.5 py-1.5 text-body-md transition-colors",
                    active ? "bg-primary-fixed font-medium text-on-primary-fixed" : "text-on-surface-variant hover:bg-surface-container-low",
                  )}
                >
                  <Icon className="size-4" aria-hidden /> <span className="hidden whitespace-nowrap lg:inline">{label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden max-w-56 truncate text-label-md text-on-surface-variant 2xl:inline">
              {user.display_name}{user.company_name ? ` · ${user.company_name}` : ""}
            </span>
            <ThemeToggle />
            <Button variant="ghost" size="sm" icon={<LogOut className="size-4" aria-hidden />} loading={logout.isPending} onClick={() => logout.mutate()}>
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-[1180px] px-4 pb-16 pt-6 sm:px-6 lg:pt-8">
        <Outlet />
        <ScrollRestoration />
      </main>
    </div>
  );
}
