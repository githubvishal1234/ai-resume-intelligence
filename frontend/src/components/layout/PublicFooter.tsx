import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { BrandIcon } from "@/components/layout/BrandMark";
import { COMPANY_NAME, CONTACT, PRODUCT_NAME, PRODUCT_TAGLINE } from "@/constants/branding";
import { PAGE } from "@/constants/pages";

const COLUMNS: { title: string; links: [to: string, name: string][] }[] = [
  { title: "Make yours", links: [["/resumes/new", PAGE.quick], ["/templates", "Templates"], ["/cv-builder", PAGE.cv], ["/cover-letters", PAGE.letters], ["/pricing", "Pricing"]] },
  { title: "Sign in", links: [["/login", "Job seekers"], ["/recruiter/login", "Recruiters"], ["/client/login", "Employers"]] },
  { title: "Your rights", links: [["/privacy", "Privacy"], ["/terms", "Terms"]] },
];
const link = "text-on-ink-muted underline-offset-4 hover:text-on-ink hover:underline";

/** The end of every public page: who makes this, how to reach them, and the way to everything else. */
export function PublicFooter({ children }: { children?: ReactNode }) {
  const { email, phone, address } = CONTACT;
  return (
    <footer className="bg-band text-on-ink">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {children}
        <div className="grid gap-10 border-t border-on-ink/20 py-14 md:grid-cols-[1.4fr_2fr]">
          <div>
            <p className="flex items-center gap-3 font-display text-headline-md font-semibold">
              <BrandIcon className="size-9" /> {PRODUCT_NAME}
            </p>
            <p className="mt-3 max-w-xs text-body-lg text-on-ink-muted">{PRODUCT_TAGLINE}. Made by {COMPANY_NAME}.</p>
            {email || phone || address ? (
              <address className="mt-5 space-y-1 text-body-lg not-italic text-on-ink-muted">
                {email ? <p><a href={`mailto:${email}`} className={link}>{email}</a></p> : null}
                {phone ? <p><a href={`tel:${phone.replace(/[^+\d]/g, "")}`} className={link}>{phone}</a></p> : null}
                {address ? <p>{address}</p> : null}
              </address>
            ) : null}
          </div>
          <nav aria-label="More pages" className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            {COLUMNS.map(({ title, links }) => (
              <div key={title}>
                <p className="font-semibold">{title}</p>
                <ul className="mt-3 space-y-2">
                  {links.map(([to, name]) => (
                    <li key={to}><Link to={to} className={link}>{name}</Link></li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <p className="flex flex-wrap justify-between gap-x-6 gap-y-1 border-t border-on-ink/20 py-6 text-body-md text-on-ink-muted">
          <span>© {new Date().getFullYear()} {COMPANY_NAME}</span>
          <span>Some photos from <a href="https://unsplash.com" className="underline underline-offset-4 hover:text-on-ink" rel="noreferrer noopener" target="_blank">Unsplash</a></span>
        </p>
      </div>
    </footer>
  );
}
