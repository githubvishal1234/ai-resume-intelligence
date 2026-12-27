import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import { z } from "zod";
import { ProofText } from "@/components/brand/Proof";
import { ProofSheet } from "@/components/brand/ProofSheet";
import { BrandMark } from "@/components/layout/BrandMark";
import { AgreeNote, LegalLinks } from "@/components/layout/LegalLinks";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { EmptyState, PageLoading } from "@/components/ui/States";
import { useAuthOptions, useLogin, useLogout, useRegisterRecruiter, useRegisterTeam, useSession } from "@/hooks/useSession";
import { applyServerErrors } from "@/lib/formErrors";
import { AuthAside } from "@/pages/auth/AuthAside";
import { PASSWORD_MIN } from "@/pages/auth/RegisterPage";
import { teamInvite } from "@/services/recruiterService";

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
          <BrandMark byline />
          <span className="rounded-full bg-primary-fixed px-2.5 py-0.5 text-label-sm font-semibold text-on-primary-fixed">for Recruiters</span>
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <main className="w-full max-w-md animate-rise">
            <Outlet />
          </main>
        </div>
        <p className="text-center text-body-sm text-on-surface-variant lg:text-left">
          Looking for a job? <Link to="/login" className="font-medium text-primary hover:underline">Job seeker sign-in</Link>. <LegalLinks />
        </p>
      </div>
      <AuthAside label="An example of what recruiters get" title="Hire on evidence, not keywords.">
        <ProofSheet
          title="Priya Raman, for Senior Backend Engineer"
          note="An example from the talent pool: the client's requirements, and the lines that meet them"
          label="Example of a candidate checked against a client's requirements"
          rows={[
            { ask: "Python, 4+ years", state: "proven", line: <ProofText>Built FastAPI services for a lending product since 2020.</ProofText> },
            { ask: "PostgreSQL", state: "proven", line: <ProofText>Cut query latency by 40% by moving reports to PostgreSQL.</ProofText> },
            { ask: "Kafka", state: "missing" },
          ]}
          foot="Priya said yes on 12 December, so the profile can go to your client in one click. They see the same proof, but not your consent note."
        />
      </AuthAside>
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
      <h1 className="font-display text-headline-lg font-semibold text-on-surface">Recruiter sign-in</h1>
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
      <h1 className="font-display text-headline-lg font-semibold text-on-surface">Create a recruiter account</h1>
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
        <AgreeNote />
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
      <h1 className="font-display text-headline-lg font-semibold text-on-surface">Join {agency}</h1>
      <p className="mt-1 text-body-md text-on-surface-variant">{invite.data.owner_name} invited you to share their clients, requirements and talent pool.</p>
      {formError ? <Notice tone="critical" title="Could not create the account" className="mt-5">{formError}</Notice> : null}
      <form noValidate onSubmit={onSubmit} className="mt-6 space-y-4">
        {fields.map((f) => (
          <Field key={f.name} label={f.label} hint={f.name === "password" ? `At least ${PASSWORD_MIN} characters.` : undefined} error={errors[f.name]?.message}>
            {({ id, describedBy, invalid }) => <Input id={id} type={f.type} autoComplete={f.auto} aria-describedby={describedBy} invalid={invalid} {...register(f.name)} />}
          </Field>
        ))}
        <Button type="submit" className="w-full" loading={join.isPending}>Join the team</Button>
        <AgreeNote />
      </form>
    </>
  );
}
