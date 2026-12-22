import { zodResolver } from "@hookform/resolvers/zod";
import { ListChecks, Link2, Users } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import { z } from "zod";
import { BrandMark } from "@/components/layout/BrandMark";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { EmptyState, PageLoading } from "@/components/ui/States";
import { useAuthOptions, useLogin, useLogout, useRegisterRecruiter, useRegisterTeam, useSession } from "@/hooks/useSession";
import { applyServerErrors } from "@/lib/formErrors";
import { PASSWORD_MIN } from "@/pages/auth/RegisterPage";
import { teamInvite } from "@/services/recruiterService";

const PROMISES = [
  { icon: Link2, title: "Your clients' requirements in one place", body: "Paste each client's JD; candidates can also apply through a link." },
  { icon: Users, title: "Your talent pool, matched", body: "Every resume you hold is ranked against each requirement, with the lines that prove it." },
  { icon: ListChecks, title: "Forward with consent", body: "Record each candidate's interest, forward them, and see the client's decision." },
];

/** The recruiter portal's own sign-in pages: separate from the job seeker sign-in at /login. */
export function RecruiterAuthLayout() {
  const session = useSession();
  const { pathname } = useLocation();
  if (session.isPending) return <div className="p-6"><PageLoading label="Loading" /></div>;
  // A reset link works whether or not this browser is signed in.
  if (session.data?.user.account_type === "recruiter" && pathname !== "/recruiter/reset-password") return <Navigate to="/recruiter" replace />;
  return (
    <div className="grid min-h-dvh bg-surface lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col px-4 py-8 sm:px-10">
        <div className="flex items-center gap-2">
          <BrandMark />
          <span className="rounded-full bg-primary-fixed px-2.5 py-0.5 text-label-sm font-semibold text-on-primary-fixed">for Recruiters</span>
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <main className="w-full max-w-md animate-rise">
            <Outlet />
          </main>
        </div>
        <p className="text-center text-body-sm text-on-surface-variant lg:text-left">
          Looking for a job? <Link to="/login" className="font-medium text-primary hover:underline">Job seeker sign-in</Link>
        </p>
      </div>
      <aside aria-label="What recruiters get" className="hidden bg-ink-deep lg:block">
        <div className="flex h-full flex-col justify-end gap-8 p-12 xl:p-16">
          <p className="max-w-lg font-display text-display-lg text-on-ink">Hire on evidence, not keywords.</p>
          <ul className="max-w-lg space-y-5">
            {PROMISES.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-on-ink/10 ring-1 ring-on-ink/20">
                  <Icon className="size-5 text-on-ink" aria-hidden />
                </span>
                <div>
                  <p className="font-semibold text-on-ink">{title}</p>
                  <p className="mt-0.5 text-body-md text-on-ink-muted">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}

const loginSchema = z.object({
  email: z.string().trim().min(1, "Enter your email.").email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password.").max(128, "Password is too long."),
});

export function RecruiterLoginPage() {
  const login = useLogin();
  const canReset = useAuthOptions().data?.password_reset === true;
  const logout = useLogout();
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });
  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const session = await login.mutateAsync(values);
      if (session.user.account_type !== "recruiter") {
        // A job seeker's account: sign it out again and point them to their own sign-in.
        await logout.mutateAsync();
        setFormError(
          session.user.account_type === "client"
            ? "This is a client company account. Use the client sign-in instead."
            : "This is a job seeker account. Use the job seeker sign-in instead.",
        );
        return;
      }
      navigate("/recruiter", { replace: true });
    } catch (error) {
      setFormError(applyServerErrors(error, ["email", "password"], setError));
    }
  });
  return (
    <>
      <h1 className="font-display text-headline-lg text-on-surface">Recruiter sign-in</h1>
      <p className="mt-1 text-body-md text-on-surface-variant">For staffing vendors: your clients, requirements and talent pool.</p>
      {formError ? (
        <Notice tone="critical" title="Could not sign in" className="mt-5">{formError}</Notice>
      ) : null}
      <form noValidate onSubmit={onSubmit} className="mt-6 space-y-4">
        <Field label="Work email" error={errors.email?.message}>
          {({ id, describedBy, invalid }) => (
            <Input id={id} type="email" autoComplete="email" aria-describedby={describedBy} invalid={invalid} {...register("email")} />
          )}
        </Field>
        <Field label="Password" error={errors.password?.message}>
          {({ id, describedBy, invalid }) => (
            <Input id={id} type="password" autoComplete="current-password" aria-describedby={describedBy} invalid={invalid} {...register("password")} />
          )}
        </Field>
        {canReset ? (
          <p className="-mt-2 text-right text-body-sm">
            <Link to="/recruiter/forgot-password" className="font-medium text-primary hover:underline">Forgot your password?</Link>
          </p>
        ) : null}
        <Button type="submit" className="w-full" loading={login.isPending || logout.isPending}>
          Sign in
        </Button>
      </form>
      <p className="mt-6 text-center text-body-md text-on-surface-variant">
        New here?{" "}
        <Link to="/recruiter/register" className="font-medium text-primary hover:underline">Create a recruiter account</Link>
      </p>
    </>
  );
}

const registerSchema = z
  .object({
    display_name: z.string().trim().min(1, "Enter your name.").max(120, "Name is too long."),
    company_name: z.string().trim().min(1, "Enter your company's name.").max(200, "Company name is too long."),
    email: z.string().trim().min(1, "Enter your email.").email("Enter a valid email address."),
    password: z.string().min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`).max(128, "Password is too long."),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match." });

export function RecruiterRegisterPage() {
  const registerRecruiter = useRegisterRecruiter();
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: { display_name: "", company_name: "", email: "", password: "", confirm: "" },
  });
  const onSubmit = handleSubmit(async ({ confirm: _confirm, ...values }) => {
    setFormError(null);
    try {
      await registerRecruiter.mutateAsync(values);
      navigate("/recruiter", { replace: true });
    } catch (error) {
      setFormError(applyServerErrors(error, ["display_name", "company_name", "email", "password"], setError));
    }
  });
  const fields = [
    { name: "display_name", label: "Your name", type: "text", auto: "name" },
    { name: "company_name", label: "Company", type: "text", auto: "organization" },
    { name: "email", label: "Work email", type: "email", auto: "email" },
    { name: "password", label: "Password", type: "password", auto: "new-password", hint: `At least ${PASSWORD_MIN} characters.` },
    { name: "confirm", label: "Confirm password", type: "password", auto: "new-password" },
  ] as const;
  return (
    <>
      <h1 className="font-display text-headline-lg text-on-surface">Create a recruiter account</h1>
      <p className="mt-1 text-body-md text-on-surface-variant">For staffing vendors who fill requirements for client companies.</p>
      {formError ? (
        <Notice tone="critical" title="Could not create the account" className="mt-5">{formError}</Notice>
      ) : null}
      <form noValidate onSubmit={onSubmit} className="mt-6 space-y-4">
        {fields.map((f) => (
          <Field key={f.name} label={f.label} hint={"hint" in f ? f.hint : undefined} error={errors[f.name]?.message}>
            {({ id, describedBy, invalid }) => (
              <Input id={id} type={f.type} autoComplete={f.auto} aria-describedby={describedBy} invalid={invalid} {...register(f.name)} />
            )}
          </Field>
        ))}
        <Button type="submit" className="w-full" loading={registerRecruiter.isPending}>
          Create recruiter account
        </Button>
      </form>
      <p className="mt-6 text-center text-body-md text-on-surface-variant">
        Already have one?{" "}
        <Link to="/recruiter/login" className="font-medium text-primary hover:underline">Sign in</Link>
      </p>
    </>
  );
}

const joinSchema = z
  .object({
    display_name: z.string().trim().min(1, "Enter your name.").max(120, "Name is too long."),
    email: z.string().trim().min(1, "Enter your email.").email("Enter a valid email address."),
    password: z.string().min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`).max(128, "Password is too long."),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match." });

/** /recruiter/join/<token>: a recruiter joins a colleague's agency from its team invite. */
export function RecruiterJoinTeamPage() {
  const { token = "" } = useParams();
  const invite = useQuery({ queryKey: ["team-invite", token], queryFn: () => teamInvite(token), retry: false });
  const join = useRegisterTeam();
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<z.infer<typeof joinSchema>>({
    resolver: zodResolver(joinSchema),
    defaultValues: { display_name: "", email: "", password: "", confirm: "" },
  });
  const onSubmit = handleSubmit(async ({ confirm: _c, ...values }) => {
    setFormError(null);
    try {
      await join.mutateAsync({ ...values, invite_token: token });
      navigate("/recruiter", { replace: true });
    } catch (error) {
      setFormError(applyServerErrors(error, ["display_name", "email", "password"], setError));
    }
  });
  if (invite.isPending) return <PageLoading label="Checking your invite" />;
  if (invite.isError) return <EmptyState title="This invite link isn't valid" description="It may have been replaced. Ask your colleague for the current link." />;
  const agency = invite.data.company_name ?? `${invite.data.owner_name}'s agency`;
  const fields = [
    { name: "display_name", label: "Your name", type: "text", auto: "name" },
    { name: "email", label: "Work email", type: "email", auto: "email" },
    { name: "password", label: "Password", type: "password", auto: "new-password" },
    { name: "confirm", label: "Confirm password", type: "password", auto: "new-password" },
  ] as const;
  return (
    <>
      <h1 className="font-display text-headline-lg text-on-surface">Join {agency}</h1>
      <p className="mt-1 text-body-md text-on-surface-variant">{invite.data.owner_name} invited you to share their clients, requirements and talent pool.</p>
      {formError ? <Notice tone="critical" title="Could not create the account" className="mt-5">{formError}</Notice> : null}
      <form noValidate onSubmit={onSubmit} className="mt-6 space-y-4">
        {fields.map((f) => (
          <Field key={f.name} label={f.label} hint={f.name === "password" ? `At least ${PASSWORD_MIN} characters.` : undefined} error={errors[f.name]?.message}>
            {({ id, describedBy, invalid }) => <Input id={id} type={f.type} autoComplete={f.auto} aria-describedby={describedBy} invalid={invalid} {...register(f.name)} />}
          </Field>
        ))}
        <Button type="submit" className="w-full" loading={join.isPending}>Join the team</Button>
      </form>
    </>
  );
}
