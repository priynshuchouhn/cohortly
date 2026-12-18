/** The public policy pages, in the order they are listed. */
export const POLICIES = [
  { slug: "privacy", title: "Privacy policy", summary: "What Cohortly keeps about you, who can see it and the choices you have." },
  { slug: "terms", title: "Terms of use", summary: "The rules for using your Cohortly account." },
  { slug: "code-of-conduct", title: "Code of conduct", summary: "Academic honesty and how we treat each other in the cohort." },
  { slug: "cookie-policy", title: "Cookies and storage", summary: "What Cohortly stores in your browser, and how it uses the camera and microphone." },
] as const;

export type PolicySlug = (typeof POLICIES)[number]["slug"];

/** Change this whenever the wording of any policy changes. */
export const POLICIES_UPDATED = "18 December 2026";
