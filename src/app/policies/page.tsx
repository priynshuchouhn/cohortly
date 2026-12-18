import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, Cookie, FileText, HeartHandshake, ShieldCheck } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { POLICIES, POLICIES_UPDATED } from "@/lib/policies";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";

export const metadata: Metadata = {
  title: "Policies — Cohortly",
  description: "Privacy, terms of use, code of conduct and cookies for Cohortly.",
};

const ICONS = { privacy: ShieldCheck, terms: FileText, "code-of-conduct": HeartHandshake, "cookie-policy": Cookie };

export default async function Policies() {
  const signedIn = Boolean(await currentUser());
  return (
    <div className="site">
      <a className="skip-link" href="#main">Skip to content</a>
      <SiteHeader signedIn={signedIn} />
      <main id="main" className="site-wrap policy-page">
        <header className="policy-head">
          <h1>Policies</h1>
          <p>How Cohortly handles your information and what is expected of everyone who uses it. Last updated {POLICIES_UPDATED}.</p>
        </header>
        <div className="policy-cards">
          {POLICIES.map(p => {
            const Icon = ICONS[p.slug];
            return (
              <Link className="policy-card" href={`/policies/${p.slug}`} key={p.slug}>
                <span className="feature-icon"><Icon aria-hidden="true" /></span>
                <h2>{p.title}</h2>
                <p>{p.summary}</p>
                <span className="policy-more">Read<ArrowRight aria-hidden="true" /></span>
              </Link>
            );
          })}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
