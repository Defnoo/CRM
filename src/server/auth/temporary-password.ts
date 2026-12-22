import "server-only";
import { randomInt } from "node:crypto";

// Zonder tekens die op elkaar lijken (0/O, 1/l/I), omdat iemand dit overtypt.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
const GROUPS = 4;
const GROUP_LENGTH = 4;

/** Vier groepjes van vier willekeurige tekens (circa 93 bits), gescheiden door streepjes. */
export function generateTemporaryPassword(): string {
  return Array.from({ length: GROUPS }, () =>
    Array.from({ length: GROUP_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join(""),
  ).join("-");
}
