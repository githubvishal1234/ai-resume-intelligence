import { Link, NavLink, ScrollRestoration } from "react-router-dom";
import { ButtonLink } from "@/components/ui/Button";
import { PAGE } from "@/constants/pages";
import { cn } from "@/lib/cn";
import { BrandMark } from "./BrandMark";
import { BuildersMenu } from "./BuildersMenu";
import { ThemeToggle } from "./ThemeToggle";

/** Header for the public pages (product page and pricing). */
export function PublicHeader({ signedIn }: { signedIn: boolean }) {
  const section = "py-2 hover:text-primary";
  return (
    <header className="sticky top-0 z-30 border-b border-hairline bg-surface/90 backdrop-blur">
      {/* Opens the next page at its top, or at the section a link names, and Back where it was left.
          A page someone arrives on has no key of its own yet, so its address is used. */}
      <ScrollRestoration getKey={({ key, pathname, hash }) => (key === "default" ? pathname + hash : key)} />
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link to="/welcome" className="shrink-0">
          <BrandMark byline />
        </Link>
        <nav aria-label="Site" className="ml-6 hidden items-center gap-5 whitespace-nowrap text-body-md text-on-surface-variant lg:flex">
          <BuildersMenu />
          <Link to="/welcome#how" className={cn(section, "hidden xl:inline")}>How it works</Link>
          <Link to="/welcome#ananya" className={section}>Meet Ananya</Link>
          <Link to="/welcome#only-here" className={section}>Only here</Link>
          <NavLink to="/templates" className={({ isActive }) => cn(section, isActive && "font-medium text-primary")}>Templates</NavLink>
          <NavLink to="/pricing" className={({ isActive }) => cn(section, isActive && "font-medium text-primary")}>Pricing</NavLink>
          <Link to="/welcome#faq" className={cn(section, "hidden xl:inline")}>FAQ</Link>
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {/* A phone has room for the name and the way in; the rest is in the footer. */}
          <span className="max-sm:hidden"><ThemeToggle /></span>
          <BuildersMenu className="text-body-md text-on-surface-variant max-sm:hidden lg:hidden" />
          <NavLink to="/pricing" className={({ isActive }) => cn("py-2 text-body-md text-on-surface-variant hover:text-primary max-sm:hidden lg:hidden", isActive && "font-medium text-primary")}>
            Pricing
          </NavLink>
          {signedIn ? (
            <ButtonLink to="/" variant="primary" size="sm">Open {PAGE.dashboard}</ButtonLink>
          ) : (
            <>
              <ButtonLink to="/login" variant="ghost" size="sm">Sign in</ButtonLink>
              <ButtonLink to="/register" variant="primary" size="sm" className="max-[359px]:hidden">Get started</ButtonLink>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
