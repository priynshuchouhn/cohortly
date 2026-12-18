import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { POLICIES, POLICIES_UPDATED, type PolicySlug } from "@/lib/policies";
import { SiteFooter, SiteHeader } from "./site-chrome";

/** The frame every policy page shares: site header, the list of policies, the text, and who to ask. */
export async function PolicyShell({ slug, children }: { slug: PolicySlug; children: React.ReactNode }) {
  const signedIn = Boolean(await currentUser());
  const page = POLICIES.find(p => p.slug === slug)!;
  return (
    <div className="site">
      <a className="skip-link" href="#main">Skip to content</a>
      <SiteHeader signedIn={signedIn} />
      <main id="main" className="site-wrap policy-page">
        <header className="policy-head">
          <p className="policy-crumb"><Link className="link" href="/policies">Policies</Link></p>
          <h1>{page.title}</h1>
          <p>{page.summary} Last updated {POLICIES_UPDATED}.</p>
        </header>
        <div className="policy-grid">
          <nav className="policy-nav" aria-label="Policies">
            <strong>All policies</strong>
            {POLICIES.map(p => <Link key={p.slug} href={`/policies/${p.slug}`} aria-current={p.slug === slug ? "page" : undefined}>{p.title}</Link>)}
          </nav>
          <article className="policy">
            <section>{children}</section>
            <section aria-labelledby="questions-title">
              <h2 id="questions-title">Questions</h2>
                <p>Speak to your instructor or your institution&apos;s Cohortly administrator. They can answer questions about these policies and act on requests about your information.</p>
                <p>These policies may change as Cohortly grows. The date at the top shows when they were last updated, and important changes are announced inside the app.</p>
            </section>
          </article>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
