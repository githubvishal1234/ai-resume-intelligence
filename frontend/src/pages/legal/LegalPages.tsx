import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { COMPANY_NAME, CONTACT, INTERVIEWER_NAME, PRODUCT_NAME } from "@/constants/branding";
import { PAGE } from "@/constants/pages";
import { useSession } from "@/hooks/useSession";

/** Change it whenever the words below change. */
const UPDATED = "29 December 2026";
const link = "font-medium text-primary underline underline-offset-4";

function LegalPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  const signedIn = Boolean(useSession().data);
  return (
    <div className="flex min-h-dvh flex-col bg-surface text-on-surface">
      <PublicHeader signedIn={signedIn} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-24 pt-14 text-body-lg sm:px-6">
        <h1 className="landing-h2">{title}</h1>
        <p className="mt-4 text-on-surface-variant">{intro}</p>
        <p className="mt-2 text-body-md text-on-surface-variant">Last updated: {UPDATED}</p>
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-12 space-y-3">
      <h2 className="font-display text-headline-md font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const List = ({ children }: { children: ReactNode }) => <ul className="list-disc space-y-2 pl-6 marker:text-outline">{children}</ul>;

function HowToReachUs({ children }: { children: ReactNode }) {
  const { email, phone, address } = CONTACT;
  if (!email && !phone && !address) return null; // set in constants/branding.ts, and needed before launch
  return (
    <Part title="How to reach us">
      <p>{children}</p>
      <p>
        {COMPANY_NAME}
        {email ? <>, <a href={`mailto:${email}`} className={link}>{email}</a></> : null}
        {phone ? `, ${phone}` : null}
        {address ? `, ${address}` : null}
      </p>
    </Part>
  );
}

/**
 * What the app does with personal data. Every statement here was checked against the code
 * (docs/SECURITY.md has the details): when the app changes what it stores or sends, change this too.
 */
export function PrivacyPage() {
  return (
    <LegalPage title="Privacy" intro={`${PRODUCT_NAME} is made by ${COMPANY_NAME}. This page says what we keep about you, where it goes, and how to remove it.`}>
      <Part title="What we keep">
        <List>
          <li><strong>Your account:</strong> your name, your email address, and when you joined and last signed in. Your password is stored only in a scrambled form that nobody can read back.</li>
          <li><strong>Your resumes:</strong> what you type or upload, the original file, your photo if you add one, and every version you save.</li>
          <li><strong>Your job search:</strong> the jobs you save and how your resume matches them, reworded resumes, cover letters, applications with your notes, interview questions with your answers, stories, and answers you save for application forms.</li>
          <li><strong>Your signed-in browsers:</strong> the type of browser and when it was used. You can see them, and sign them out, in Settings.</li>
          <li><strong>A record of important actions,</strong> such as signing in or deleting a resume, and of how often you use AI. It does not hold the text of your resumes.</li>
          <li><strong>Error logs:</strong> when our servers cannot answer, they can note your IP address and the page you asked for.</li>
        </List>
        <p>We keep a file from the moment you upload it. If you do not want it, press Discard on the review page.</p>
      </Part>

      <Part title="Who can see it">
        <p>If you are looking for a job, no other user can open your resumes, jobs or applications. Recruiters and employers who use {PRODUCT_NAME} cannot see them either, unless you send them a resume yourself.</p>
        <p>Recruiters share what they add with their agency's team, and employers with their colleagues and their recruiter.</p>
        <p>Our administrators see names, email addresses and how much each account is used. Their pages do not show the text of your resumes. The people who run our servers can technically reach stored data.</p>
        <p>We do not sell your data. We show no advertising, and we use no tracking or analytics tools.</p>
      </Part>

      <Part title="When your data goes to another company">
        <List>
          <li><strong>AI.</strong> When AI is switched on for the site, the text it needs goes to our AI provider: your resume with your name and city, the job post, and the answers you practise. When you ask the assistant something, it also gets your question and a list of your saved jobs and applications. If AI reads a resume you upload or paste, that includes any contact details in it. Some of this happens by itself, for example when you tailor a resume, change the wording of a suggestion or answer {INTERVIEWER_NAME} in an interview. You cannot switch AI off for your account only. The provider is named in Settings.</li>
          <li><strong>Job search.</strong> As soon as you open {PAGE.findJobs}, it sends a job title or a few skills, a place and your filters to a job search service. They come from your resume, or from the job you tailored it for, unless you type others. Your name and resume are not sent.</li>
          <li><strong>Speech.</strong> In an interview, {INTERVIEWER_NAME}'s words, which can include your first name and facts from your resume, are turned into speech by our own server, by your browser, or by the voice company ElevenLabs if the site uses one of its voices. If you answer by voice, your browser turns your voice into text. Most browsers use their maker's online service for this, such as Google's or Microsoft's. We only get the text, never a recording. You can type your answers, and turn her voice off once the interview has started, or choose “Write answers instead”, which uses no speech.</li>
          <li><strong>Other job sites.</strong> The buttons for LinkedIn, Naukri and others open those sites with your search words, only when you click them.</li>
          <li><strong>Email and payments.</strong> Emails, such as a password reset, go through an email service. When Pro opens, Razorpay will take the payments: it gets your name and email address, and we never see your card or UPI details.</li>
        </List>
      </Part>

      <Part title="If you apply through a recruiter's link">
        <p>When you send your resume through a job link, it goes to the recruitment agency named on that page. The agency keeps it, may contact you about other jobs, and decides how it is used.</p>
        <p>The app reads your resume by itself, compares it with the job and gives it a match score. The agency sees the score and decides what to do.</p>
        <p>In {PRODUCT_NAME}, the agency can send your profile to an employer only after it records that you agreed. The employer then sees your resume without the email, phone and links in its contact section. They also see the score, and your current pay, expected pay and notice period if the agency wrote them down. The agency can download your resume too, and we cannot see what it does with the copy.</p>
        <p>You have no account for this, so ask the agency to correct or delete your details. Agencies can also add resumes they already hold, and they are responsible for having the person's permission.</p>
      </Part>

      <Part title="What stays in your browser">
        <p>One cookie keeps you signed in for up to 7 days, or until you have not used the app for 24 hours. Your browser also remembers whether you chose light or dark, whether the menu is folded, and a resume you have not finished, until you save it, start over or sign out. On a shared computer, always sign out yourself: if you are signed out after a time, the unfinished resume stays.</p>
      </Part>

      <Part title="How long we keep it, and how to delete it">
        <p>We keep your data until you delete it. Only the records of signed-in browsers go by themselves, when they expire.</p>
        <p>You can delete a resume, a saved job, a letter or an application whenever you like, or your whole account in Settings. Your account goes at once, with your resumes, your files and everything you made here, and we cannot bring it back. You can download your resumes and letters as PDF files first.</p>
        <p>A few things stay: entries in our record of actions, which hold your old account number but not your name or email, and payment references if you bought Pro. Copies of deleted data also remain in our backups until we delete those backups. Resumes you sent to a recruitment agency stay with that agency.</p>
        <p>Recruiter and employer accounts work differently. What you add belongs to the agency. If you work in an agency's team or for an employer and delete your account, your sign-in goes, but the roles, candidates and notes stay with the agency, with your name on what you wrote. If the agency's owner deletes their account, all its candidates go, and so do its clients' sign-ins. An agency can also remove a client, which deletes that client's sign-ins.</p>
      </Part>

      <HowToReachUs>You can ask what we hold about you, and ask us to correct it or delete it. If something is wrong, please tell us first:</HowToReachUs>
      <Part title="Changes to this page">
        <p>When something here changes, so does the date at the top. See also our <Link to="/terms" className={link}>terms</Link>.</p>
      </Part>
    </LegalPage>
  );
}

export function TermsPage() {
  return (
    <LegalPage title="Terms" intro={`The rules for using ${PRODUCT_NAME}, which is made by ${COMPANY_NAME}. By creating an account you agree to them.`}>
      <Part title="Your account">
        <List>
          <li>You must be at least 18 years old.</li>
          <li>Give your real name and an email address that is yours, and keep your password to yourself.</li>
          <li>You can delete your account at any time in Settings. We can suspend or delete an account that breaks these terms. While it is suspended you cannot sign in, but you can ask us for your data, or ask us to delete it.</li>
        </List>
      </Part>
      <Part title="What you write stays yours">
        <p>Your resumes, letters and answers belong to you. We store and process them only to run the service for you, as our <Link to="/privacy" className={link}>privacy page</Link> describes.</p>
        <p>You are responsible for what you send to employers. Say only what is true about you.</p>
      </Part>
      <Part title="What we cannot promise">
        <List>
          <li>A match score compares your resume with a job post. It does not tell you whether you will get an interview or a job.</li>
          <li>AI can be wrong. When you reword a resume, we mark new numbers, tools and names, and other claims when we notice them. We do not catch everything, so please read it all before you send it.</li>
          <li>Job openings come from other websites. We do not check them, and they can be out of date.</li>
          <li>We work to keep the service running, but it can be down or lose data. Keep your own copy of anything important.</li>
        </List>
      </Part>
      <Part title="Please don't">
        <List>
          <li>upload another person's resume without their permission,</li>
          <li>use the service to mislead an employer or a candidate,</li>
          <li>try to break it, overload it, or reach other people's data.</li>
        </List>
      </Part>
      <Part title="If you are a recruiter or an employer">
        <List>
          <li>You need the person's permission for every resume you add, and before you send a profile to an employer.</li>
          <li>Use candidates' details only to fill jobs, and follow the law that protects them.</li>
          <li>When a candidate asks you to correct or delete their details, do it.</li>
        </List>
      </Part>
      <Part title="Price">
        <p>The free plan costs nothing. When Pro opens, you will see its price before you pay, and you can cancel it in Settings. See the <Link to="/pricing" className={link}>prices</Link>.</p>
      </Part>
      <HowToReachUs>Questions about these terms:</HowToReachUs>
      <Part title="Changes to these terms">
        <p>When something here changes, so does the date at the top.</p>
      </Part>
    </LegalPage>
  );
}
