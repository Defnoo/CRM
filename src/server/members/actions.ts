"use server";

import { revalidatePath } from "next/cache";
import { addMemberSchema, memberIdSchema, updateMemberRoleSchema } from "@/lib/schemas/member";
import { orgAction } from "@/server/context/actions";
import type { OrgContext } from "@/server/context/org-context";
import { addMember, removeMember, resetMemberPassword, updateMemberRole } from "./service";

const refreshMembers = (ctx: OrgContext) => revalidatePath(`/o/${ctx.organization.slug}/instellingen/leden`);

export const addMemberAction = orgAction(
  { schema: addMemberSchema, permission: ["member", "invite"] },
  async (ctx, input) => {
    const result = await addMember(ctx, input);
    refreshMembers(ctx);
    return result;
  },
);

export const updateMemberRoleAction = orgAction(
  { schema: updateMemberRoleSchema, permission: ["member", "updateRole"] },
  async (ctx, input) => {
    await updateMemberRole(ctx, input);
    refreshMembers(ctx);
  },
);

export const removeMemberAction = orgAction(
  { schema: memberIdSchema, permission: ["member", "remove"] },
  async (ctx, input) => {
    await removeMember(ctx, input);
    refreshMembers(ctx);
  },
);

export const resetMemberPasswordAction = orgAction(
  { schema: memberIdSchema, permission: ["member", "invite"] },
  async (ctx, input) => {
    const result = await resetMemberPassword(ctx, input);
    refreshMembers(ctx);
    return result;
  },
);
