import { parsePhoneNumberFromString } from "libphonenumber-js/min";

/**
 * Nederlandse nummers in NL-notatie, andere internationaal. Een nummer dat niet te herkennen is
 * (bijv. met een toestelnummer) blijft staan zoals het is getypt, zonder E.164.
 */
export function normalizePhone(value: string): { phone: string; phoneE164: string | null } {
  const input = value.trim();
  const parsed = parsePhoneNumberFromString(input, "NL");
  if (!parsed?.isValid() || parsed.ext) return { phone: input, phoneE164: null };
  const phone = parsed.country === "NL" ? parsed.formatNational() : parsed.formatInternational();
  return { phone, phoneE164: parsed.number };
}
