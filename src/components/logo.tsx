/** The Cohortly mark: a "C" with a dot joining the opening. `inverse` is for use on the brand colour. */
export function Logo({ inverse = false }: { inverse?: boolean }) {
  return (
    <svg className="brand-mark" viewBox="0 0 512 512" aria-hidden="true" focusable="false">
      <rect width="512" height="512" rx="116" fill={inverse ? "#ffffff" : "#0f766e"} />
      <path d="M333.1 164.1A120 120 0 1 0 333.1 347.9" fill="none" stroke={inverse ? "#0f766e" : "#ffffff"} strokeWidth="56" strokeLinecap="round" />
      <circle cx="372" cy="256" r="32" fill={inverse ? "#14b8a6" : "#99f6e4"} />
    </svg>
  );
}
