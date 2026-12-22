import { z } from "zod";
import { ASSIGNABLE_ROLES } from "@/server/auth/permissions";

const role = z.enum(ASSIGNABLE_ROLES, "Kies een rol");
const memberId = z.string().min(1).max(64);

export const addMemberSchema = z.object({
  name: z.string().trim().min(2, "Vul een naam in").max(80, "Maximaal 80 tekens"),
  email: z.string().trim().toLowerCase().max(254, "Maximaal 254 tekens").pipe(z.email("Vul een geldig e-mailadres in")),
  role,
});
/** Aan wie de leads gaan, als het lid ze niet meer kan beheren. */
const transferToUserId = z.string().min(1).max(64).optional();

export const updateMemberRoleSchema = z.object({ memberId, role, transferToUserId });
export const removeMemberSchema = z.object({ memberId, transferToUserId });
export const memberIdSchema = z.object({ memberId });
