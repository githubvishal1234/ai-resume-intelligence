import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, BriefcaseBusiness, FileText, Search, Sparkles, UserCheck, UserX, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { ApiErrorText } from "@/components/ui/ApiErrorText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { Pill } from "@/components/ui/Pill";
import { StatTile } from "@/components/ui/StatTile";
import { EmptyState, ErrorState, PageLoading } from "@/components/ui/States";
import { Tabs } from "@/components/ui/Tabs";
import { useSession } from "@/hooks/useSession";
import { formatDate, PageHeader } from "@/pages/resumes/common";
import { adminService, type AdminAction, type AdminUser } from "@/services/adminService";

const PER_PAGE = 25;
const TABS = [
  { id: "overview", label: "Overview" },
  { id: "users", label: "Users" },
  { id: "audit", label: "Audit log" },
];
const ACTION_LABEL: Record<string, string> = {
  "admin.user_suspended": "Suspended a user",
  "admin.user_reactivated": "Reactivated a user",
  "admin.user_deleted": "Deleted a user",
  "admin.granted": "Admin granted",
  "admin.revoked": "Admin removed",
};

/**
 * Platform admin for Cortracker staff: usage, accounts and the audit trail. Shows accounts and
 * usage counts only, never anyone's resumes, jobs or applications. The API answers 404 to
 * non-admins, and this page shows the same "not found" to them.
 */
export function AdminPage() {
  const session = useSession();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get("tab")) ? params.get("tab")! : "overview";

  if (session.isPending) return <PageLoading label="Loading" />;
  if (!session.data?.user.is_admin) {
    return <EmptyState title="Page not found" description="This page doesn't exist or you don't have access to it." />;
  }
  return (
    <div>
      <PageHeader title="Admin" description="Usage, accounts and the record of admin actions. Users' resumes and applications are never shown here." />
      <Tabs tabs={TABS} value={tab} onChange={(id) => setParams({ tab: id })} label="Admin sections">
        {tab === "overview" ? <Overview /> : tab === "users" ? <UserList /> : <AuditLog />}
      </Tabs>
    </div>
  );
}

function Overview() {
  const overview = useQuery({ queryKey: ["admin", "overview"], queryFn: adminService.overview });
  if (overview.isPending) return <PageLoading label="Loading usage" />;
  if (overview.isError) return <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />;
  const o = overview.data;
  return (
    <div className="space-y-6 pt-4">
      <section aria-label="Accounts" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Users" value={o.users_total} icon={<Users className="size-4" aria-hidden />} hint={`${o.signups_7d} joined in the last 7 days`} />
        <StatTile label="Signed in (7 days)" value={o.signed_in_7d} icon={<Activity className="size-4" aria-hidden />} hint={`${o.users_suspended} suspended`} />
        <StatTile label="Resumes" value={o.resumes} icon={<FileText className="size-4" aria-hidden />} />
        <StatTile label="Applications" value={o.applications} icon={<BriefcaseBusiness className="size-4" aria-hidden />} />
      </section>
      <section aria-label="Paid usage" className="grid gap-3 sm:grid-cols-2">
        <StatTile
          label="AI requests (Groq)"
          value={`${o.ai_today} today`}
          icon={<Sparkles className="size-4" aria-hidden />}
          hint={`${o.ai_month} this month · limit ${o.ai_daily_limit || "none"} per user per day`}
        />
        <StatTile
          label="Job searches (JSearch)"
          value={`${o.searches_today} today`}
          icon={<Search className="size-4" aria-hidden />}
          hint={`${o.searches_month} this month · each page of 10 openings is one paid request`}
        />
      </section>
      <Card>
        <h2 className="font-display text-headline-sm text-on-surface">Top users this month</h2>
        <p className="mt-1 text-body-sm text-on-surface-variant">By AI requests plus job searches: who uses the paid services most.</p>
        {o.top_users.length === 0 ? (
          <p className="mt-4 text-body-md text-on-surface-variant">No paid usage yet this month.</p>
        ) : (
          <ol className="mt-4 divide-y divide-hairline">
            {o.top_users.map((u) => (
              <li key={u.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
                <span className="min-w-0">
                  <span className="font-medium text-on-surface">{u.display_name}</span>{" "}
                  <span className="text-body-sm text-on-surface-variant">{u.email}</span>
                </span>
                <span className="text-body-sm text-on-surface-variant tnum">
                  {u.ai_month} AI · {u.searches_month} searches
                </span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}

function UserList() {
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const users = useQuery({ queryKey: ["admin", "users", q, offset], queryFn: () => adminService.users(q, offset, PER_PAGE) });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setQ(draft);
    setOffset(0);
  };
  return (
    <div className="space-y-4 pt-4">
      <form onSubmit={submit} className="flex max-w-xl items-end gap-2" role="search">
        <div className="flex-1">
          <Field label="Search by email or name">
            {({ id }) => <Input id={id} value={draft} maxLength={120} onChange={(e) => setDraft(e.target.value)} />}
          </Field>
        </div>
        <Button type="submit" icon={<Search className="size-4" aria-hidden />}>Search</Button>
      </form>
      {users.isPending ? (
        <PageLoading label="Loading users" />
      ) : users.isError ? (
        <ErrorState error={users.error} onRetry={() => void users.refetch()} />
      ) : users.data.items.length === 0 ? (
        <EmptyState title="No users found" description="Try another email or name." />
      ) : (
        <>
          <p className="text-body-sm text-on-surface-variant">
            <span className="tnum">{users.data.total}</span> users · newest first · usage is this month
          </p>
          <ul className="space-y-3">
            {users.data.items.map((u) => (
              <li key={u.id}>
                <UserRow user={u} />
              </li>
            ))}
          </ul>
          <nav aria-label="User pages" className="flex justify-between">
            <Button variant="secondary" size="sm" disabledReason={offset === 0 ? "This is the first page." : undefined} onClick={() => setOffset(offset - PER_PAGE)}>
              Previous
            </Button>
            <Button variant="secondary" size="sm" disabledReason={offset + PER_PAGE >= users.data.total ? "No more users." : undefined} onClick={() => setOffset(offset + PER_PAGE)}>
              Next
            </Button>
          </nav>
        </>
      )}
    </div>
  );
}

function UserRow({ user }: { user: AdminUser }) {
  const [action, setAction] = useState<AdminAction | null>(null);
  const [password, setPassword] = useState("");
  const client = useQueryClient();
  const act = useMutation({
    mutationFn: () => adminService.act(user.id, action!, password),
    onSuccess: () => {
      setAction(null);
      setPassword("");
      void client.invalidateQueries({ queryKey: ["admin"] });
    },
  });
  const protectedUser = user.is_admin;
  const confirmText: Record<AdminAction, string> = {
    suspend: "They are signed out everywhere at once and can't sign in until reactivated. Their data stays.",
    reactivate: "They can sign in again.",
    delete: "Removes the account and everything in it: resumes, files, jobs, applications. This cannot be undone.",
  };
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-on-surface">
            {user.display_name} <span className="text-body-sm font-normal text-on-surface-variant">{user.email}</span>
          </p>
          <p className="mt-0.5 text-body-sm text-on-surface-variant">
            Joined {formatDate(user.created_at)} · {user.last_login_at ? `last sign-in ${formatDate(user.last_login_at)}` : "never signed in"} ·{" "}
            <span className="tnum">{user.resumes}</span> resumes · <span className="tnum">{user.ai_month}</span> AI ·{" "}
            <span className="tnum">{user.searches_month}</span> searches
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {user.is_admin ? <Pill tone="matched">Admin</Pill> : null}
          {!user.is_active ? <Pill tone="missing">Suspended</Pill> : null}
          {protectedUser ? null : user.is_active ? (
            <Button variant="secondary" size="sm" icon={<UserX className="size-4" aria-hidden />} onClick={() => setAction("suspend")}>
              Suspend
            </Button>
          ) : (
            <Button variant="secondary" size="sm" icon={<UserCheck className="size-4" aria-hidden />} onClick={() => setAction("reactivate")}>
              Reactivate
            </Button>
          )}
          {protectedUser ? null : (
            <Button variant="destructive" size="sm" onClick={() => setAction("delete")}>
              Delete
            </Button>
          )}
        </div>
      </div>
      {action ? (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (password) act.mutate();
          }}
          className="mt-4 max-w-md space-y-3 border-t border-hairline pt-4"
        >
          <Notice tone={action === "delete" ? "critical" : "info"} title={`${action[0]!.toUpperCase()}${action.slice(1)} ${user.email}?`}>
            {act.isError ? <ApiErrorText error={act.error} /> : confirmText[action]}
          </Notice>
          <Field label="Your admin password, to confirm">
            {({ id }) => <Input id={id} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant={action === "delete" ? "destructive" : "primary"} loading={act.isPending} disabledReason={password ? undefined : "Enter your password."}>
              {action === "delete" ? "Delete permanently" : action === "suspend" ? "Suspend" : "Reactivate"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setAction(null);
                setPassword("");
                act.reset();
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
    </Card>
  );
}

function AuditLog() {
  const [offset, setOffset] = useState(0);
  const audit = useQuery({ queryKey: ["admin", "audit", offset], queryFn: () => adminService.audit(offset) });
  if (audit.isPending) return <PageLoading label="Loading the audit log" />;
  if (audit.isError) return <ErrorState error={audit.error} onRetry={() => void audit.refetch()} />;
  if (audit.data.items.length === 0) return <EmptyState title="No admin actions yet" description="Every suspend, reactivate, delete and admin change is recorded here." />;
  return (
    <div className="space-y-3 pt-4">
      <Card className="p-0">
        <ol className="divide-y divide-hairline">
          {audit.data.items.map((e) => (
            <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-3">
              <span className="min-w-0">
                <span className="font-medium text-on-surface">{ACTION_LABEL[e.action] ?? e.action}</span>
                {e.outcome === "failure" ? <Pill tone="missing" className="ml-2">Wrong password</Pill> : null}
                <span className="block text-body-sm text-on-surface-variant">
                  By {e.admin_email ?? "the command line"} · {e.target_email ?? (e.target_id ? "deleted account" : "—")}
                </span>
              </span>
              <span className="text-body-sm text-on-surface-variant">{formatDate(e.created_at)}</span>
            </li>
          ))}
        </ol>
      </Card>
      <nav aria-label="Audit pages" className="flex justify-between">
        <Button variant="secondary" size="sm" disabledReason={offset === 0 ? "This is the first page." : undefined} onClick={() => setOffset(offset - 50)}>
          Newer
        </Button>
        <Button variant="secondary" size="sm" disabledReason={offset + 50 >= audit.data.total ? "No older entries." : undefined} onClick={() => setOffset(offset + 50)}>
          Older
        </Button>
      </nav>
    </div>
  );
}
