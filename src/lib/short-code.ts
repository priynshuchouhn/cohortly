// Letters and digits that are hard to misread: no I, L, O, 0 or 1.
const SAFE = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/**
 * A short code made from a cohort's name plus two random characters, so two cohorts with similar
 * names do not collide: "DSA Autumn 2027" becomes something like "DSAA27-K7". At most 12 characters.
 */
export function shortCodeFrom(name: string, random: () => number = Math.random) {
  const words = name.toUpperCase().match(/[A-Z]+|\d+/g) ?? [];
  let letters = "";
  let digits = "";
  for (const word of words) {
    if (/\d/.test(word)) digits = word.slice(-2);
    // A short all-capitals word in the name ("DSA", "ML") is an abbreviation already: keep it whole.
    else letters += word.length <= 4 && name.includes(word) ? word : word[0];
  }
  const tail = Array.from({ length: 2 }, () => SAFE[Math.floor(random() * SAFE.length)]).join("");
  const stem = (letters.slice(0, 6) || "COHORT") + digits;
  return `${stem.slice(0, 9)}-${tail}`;
}
