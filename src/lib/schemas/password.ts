import { z } from "zod";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/constants";

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Vul je huidige wachtwoord in").max(PASSWORD_MAX_LENGTH),
    newPassword: z
      .string()
      .min(PASSWORD_MIN_LENGTH, `Gebruik minstens ${PASSWORD_MIN_LENGTH} tekens`)
      .max(PASSWORD_MAX_LENGTH, `Maximaal ${PASSWORD_MAX_LENGTH} tekens`),
    confirmPassword: z.string(),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "De wachtwoorden zijn niet gelijk",
  })
  .refine((value) => value.newPassword !== value.currentPassword, {
    path: ["newPassword"],
    message: "Kies een ander wachtwoord dan je huidige",
  });
