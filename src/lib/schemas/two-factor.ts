import { z } from "zod";
import { PASSWORD_MAX_LENGTH } from "@/lib/constants";

export const passwordOnlySchema = z.object({
  password: z.string().min(1, "Vul je wachtwoord in").max(PASSWORD_MAX_LENGTH),
});

/** Zes cijfers uit de app (met of zonder spatie), of een herstelcode. */
export const twoFactorCodeSchema = z.object({
  code: z
    .string()
    .max(40, "Deze code klopt niet")
    .transform((value) => value.replace(/\s/g, ""))
    .refine((value) => value.length > 0, "Vul de code in"),
});
