import { Link } from "react-router-dom";
import { ProofText } from "@/components/brand/Proof";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { ResumePaper } from "@/components/resume/ResumePaper";
import { ButtonLink } from "@/components/ui/Button";
import { TEMPLATE_STYLES } from "@/constants/templates";
import { useSession } from "@/hooks/useSession";
import { SAMPLE_RESUME } from "@/lib/resumeHelpers";
import { HeroSheet } from "@/pages/landing/HeroSheet";
import { MeetAnanya } from "@/pages/landing/MeetAnanya";
import { OneLine } from "@/pages/landing/OneLine";
import { OnlyHereSection } from "@/pages/landing/OnlyHereSection";

const SHOWN_TEMPLATES = ["classic", "banner-forest", "stripe-charcoal"];

const HONEST = [
  "Your master resume never changes unless you change it.",
  "Every reworded line is checked against it before you accept.",
  "Delete your account, and every resume and file in it goes too. Only our backups keep a copy for a while.",
];

const FAQ = [
  { q: "Will applicant tracking systems read my resume?", a: "Every template is real, selectable text with standard headings in a fixed reading order. One-column designs are the safest; sidebar and timeline designs are labelled ATS-friendly. After you download, the ATS check reads the PDF back the way screening software does and shows you the result." },
  { q: "Can I start from my existing resume?", a: "Yes. Upload a PDF, DOCX or TXT file. You review everything that was read before it goes into your resume." },
  { q: "Do I need AI to use it?", a: "No. The builder, job analysis, matching, tailoring and interview questions all work with built-in rules. When AI is switched on, it adds rewrites and extra questions. Rewrites are checked against your resume before you accept them." },
  { q: "Who can see my resume?", a: "No other user, and no recruiter or employer, unless you send it to one through their job link. The people who run our servers can technically reach it. When AI is switched on, the text of your resume, job descriptions, interview answers and applications can also go to our AI provider. Our privacy page has the details. You can delete your account, and with it every resume and uploaded file, from Settings at any time." },
  { q: "Is it free?", a: "Yes. The free plan includes the builder, every template, the ATS check, matching and tailoring. Pro adds AI help and is on a waitlist for now." },
];

// White on the brand green, in both themes.
const onGreen = "inline-flex h-12 items-center rounded-control bg-[#ffffff] px-6 text-body-lg font-semibold text-[#064e3b] hover:bg-[#ecfdf5]";
const onGreenQuiet = "inline-flex h-12 items-center rounded-control border border-on-ink/40 px-5 text-body-lg font-semibold text-on-ink hover:bg-on-ink/10";

/**
 * The product page. It shows the one thing the product stands for, a line of a resume and its
 * proof, and follows one such line down the page; the mark (components/brand/Proof) ties it together.
 */
export function LandingPage() {
  const signedIn = Boolean(useSession().data);
  const start = signedIn ? "/resumes/new" : "/register";

  return (
    <div className="min-h-dvh overflow-x-clip bg-surface text-on-surface">
      <a href="#landing-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-control focus:bg-primary focus:px-3 focus:py-2 focus:text-on-primary">
        Skip to content
      </a>
      <PublicHeader signedIn={signedIn} />

      <main id="landing-main">
        <section className="bg-band text-on-ink [--color-proof:#fbbf24]">
          <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-12 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:pb-24 lg:pt-20">
            <div className="lg:pt-6">
              <h1 className="font-display text-[40px] font-bold leading-[1.1] tracking-[-0.04em] text-balance sm:text-[52px]">
                Build a resume that gets read, and <ProofText draw>back up every line.</ProofText>
              </h1>
              <p className="mt-7 max-w-lg text-[18px] leading-relaxed text-on-ink-muted">
                Paste a job you want. You see which line of your resume proves each thing it asks for, and what is honestly missing.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link to={start} className={onGreen}>Build my resume</Link>
                <Link to="/templates" className={onGreenQuiet}>See the templates</Link>
              </div>
              <p className="mt-5 text-body-lg text-on-ink-muted">Free to start, with {TEMPLATE_STYLES.length} templates.</p>
            </div>
            <HeroSheet />
          </div>
        </section>

        <OneLine />
        <MeetAnanya start={signedIn ? "/interview" : "/register"} />
        <OnlyHereSection />

        <section id="templates" aria-labelledby="templates-title" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-24 sm:px-6">
          <h2 id="templates-title" className="landing-h2 max-w-3xl">{TEMPLATE_STYLES.length} templates, one click apart</h2>
          <p className="mt-4 max-w-2xl text-body-lg text-on-surface-variant">Change the design whenever you like. Every one is real text in a fixed order, so screening software reads it from top to bottom.</p>
          <ul className="mt-12 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-8">
            {SHOWN_TEMPLATES.map((id) => TEMPLATE_STYLES.find((t) => t.id === id)!).map((t) => (
              <li key={t.id} className="max-sm:last:hidden">
                <div className="border border-hairline"><ResumePaper doc={SAMPLE_RESUME} template={t.id} label={`Sample resume in the ${t.name} template`} /></div>
                <h3 className="mt-3 text-body-lg font-semibold">{t.name}</h3>
                <p className="text-body-md text-on-surface-variant">{t.description}</p>
              </li>
            ))}
          </ul>
          <ButtonLink to="/templates" className="mt-10">Browse all templates</ButtonLink>
        </section>

        <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 border-t border-hairline bg-surface-container-lowest py-24">
          <div className="mx-auto grid max-w-6xl gap-x-16 gap-y-14 px-4 sm:px-6 lg:grid-cols-[1fr_1.5fr]">
            <div>
              <h2 className="landing-h2">Honest by design</h2>
              <ul className="mt-6 divide-y divide-hairline border-y border-hairline text-body-lg">
                {HONEST.map((t) => <li key={t} className="py-4">{t}</li>)}
              </ul>
            </div>
            <div>
              <h2 id="faq-title" className="font-display text-headline-lg font-bold">Questions people ask</h2>
              <div className="mt-4 divide-y divide-hairline border-y border-hairline">
                {FAQ.map(({ q, a }) => (
                  <details key={q} className="group">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-body-lg font-semibold">
                      {q}
                      <span aria-hidden className="text-headline-md font-normal text-on-surface-variant group-open:hidden">+</span>
                      <span aria-hidden className="hidden text-headline-md font-normal text-on-surface-variant group-open:inline">−</span>
                    </summary>
                    <p className="max-w-2xl pb-5 text-body-lg text-on-surface-variant">{a}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter>
        <section aria-labelledby="cta-title" className="flex flex-wrap items-end justify-between gap-8 py-20 [--color-proof:#fbbf24]">
          <h2 id="cta-title" className="landing-h2 max-w-2xl">Send the next one with <ProofText>every line proven.</ProofText></h2>
          <div className="flex flex-wrap gap-3">
            <Link to={start} className={onGreen}>Build my resume</Link>
            <Link to="/pricing" className={onGreenQuiet}>See pricing</Link>
          </div>
        </section>
      </PublicFooter>
    </div>
  );
}
