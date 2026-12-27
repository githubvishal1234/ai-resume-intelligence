import { Link } from "react-router-dom";

/** Opens in a new tab, so what someone has typed on this page stays. */
function LegalLink({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} target="_blank" className="underline underline-offset-4 hover:text-on-surface">
      {children}<span className="sr-only"> (opens in a new tab)</span>
    </Link>
  );
}

/** For pages without the public footer: sign-in, sign-up and the apply page. */
export function LegalLinks() {
  return <><LegalLink to="/privacy">Privacy</LegalLink> and <LegalLink to="/terms">terms</LegalLink></>;
}

/** Under the button of every form that creates an account. */
export function AgreeNote() {
  return (
    <p className="text-center text-body-sm text-on-surface-variant">
      By creating an account you agree to our <LegalLink to="/terms">terms</LegalLink>. Our <LegalLink to="/privacy">privacy page</LegalLink> says what we keep.
    </p>
  );
}
