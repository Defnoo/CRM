/** Normaliseren van contactgegevens. Client-veilig; telefoon staat apart omdat die bibliotheek groot is. */

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Geeft een veilige http(s)-url terug, of `null` als het geen webadres is. */
export function normalizeWebsite(value: string): string | null {
  const input = value.trim();
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(input) && !/^[^/]+:\d/.test(input) ? input : `https://${input}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".") || url.username || url.password) return null;
    return url.pathname === "/" && !url.search && !url.hash ? url.origin : url.toString();
  } catch {
    return null;
  }
}

/** "nl.linkedin.com/in/jan-jansen/?utm=x" → "https://www.linkedin.com/in/jan-jansen" */
export function normalizeLinkedInUrl(value: string): string | null {
  const match = /^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/(in|company)\/([^/?#\s]+)/i.exec(value.trim());
  return match ? `https://www.linkedin.com/${match[1].toLowerCase()}/${match[2]}` : null;
}

const NAME_PARTICLES = new Set(
  "van de der den het ten ter te op in aan bij von zu di da du la le el al bin ben".split(" "),
);

const capitalize = (word: string) => word.charAt(0).toLocaleUpperCase("nl") + word.slice(1);

/** Raadt voor- en achternaam uit een profielurl, zonder LinkedIn op te vragen. */
export function parseLinkedInSlug(value: string): { firstName: string; lastName: string | null } | null {
  const url = normalizeLinkedInUrl(value);
  if (!url?.includes("/in/")) return null;
  let slug = url.split("/in/")[1];
  try {
    slug = decodeURIComponent(slug);
  } catch {
    return null;
  }
  const words = slug
    .toLowerCase()
    .split("-")
    .filter((word) => word && !/\d/.test(word)); // de toegevoegde code (b1234567) weglaten
  if (words.length < 2) return null; // "janjansen" is niet betrouwbaar te splitsen
  const [first, ...rest] = words;
  const lastName = rest.map((word, index) =>
    NAME_PARTICLES.has(word) && index < rest.length - 1 ? word : capitalize(word),
  );
  return { firstName: capitalize(first), lastName: lastName.join(" ") };
}
