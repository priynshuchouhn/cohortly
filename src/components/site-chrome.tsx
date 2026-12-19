import { ThemeToggle } from "@/components/theme-toggle";
import Link from "next/link";
import { Logo } from "./logo";

/** Header and footer shared by the public pages (landing and policies). */
export function SiteHeader({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <header className="site-header">
      <div className="site-wrap site-bar">
        <Link href="/" className="brand site-brand"><Logo />Cohortly</Link>
        <nav aria-label="Site" className="site-nav">
          <Link href="/#features">Features</Link>
          <Link href="/#roles">Who it is for</Link>
          <Link href="/#how">How it works</Link>
          <Link href="/#faq">Questions</Link>
          <Link href="/policies">Policies</Link>
        </nav>
        <ThemeToggle />
        <Link className="button small" href={signedIn ? "/dashboard" : "/login"}>{signedIn ? "Open dashboard" : "Sign in"}</Link>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-wrap site-foot">
        <div>
          <div className="brand site-brand"><Logo />Cohortly</div>
          <p>Cohort learning for one college: sessions, practice, review and progress in one place.</p>
        </div>
        <nav aria-label="Footer">
          <strong>Product</strong>
          <Link href="/#features">Features</Link>
          <Link href="/#how">How it works</Link>
          <Link href="/login">Sign in</Link>
        </nav>
        <nav aria-label="Policies">
          <strong>Policies</strong>
          <Link href="/policies/privacy">Privacy policy</Link>
          <Link href="/policies/terms">Terms of use</Link>
          <Link href="/policies/code-of-conduct">Code of conduct</Link>
          <Link href="/policies/cookie-policy">Cookies and storage</Link>
        </nav>
      </div>
    </footer>
  );
}
