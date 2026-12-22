"use server";

import { addMemberSchema, memberIdSchema, removeMemberSchema, updateMemberRoleSchema } from "@/lib/schemas/member";
import { orgAction } from "@/server/context/actions";
import { refreshOrganization } from "@/server/context/refresh";
import { addMember, removeMember, resetMemberPassword, updateMemberRole } from "./service";

export const addMemberAction = orgAction(
  { schema: addMemberSchema, permission: ["member", "invite"] },
  async (ctx, input) => {
    const result = await addMember(ctx, input);
    refreshOrganization(ctx);
    return result;
  },
);

export const updateMemberRoleAction = orgAction(
  { schema: updateMemberRoleSchema, permission: ["member", "updateRole"] },
  async (ctx, input) => {
    await updateMemberRole(ctx, input);
    refreshOrganization(ctx);
  },
);

export const removeMemberAction = orgAction(
  { schema: removeMemberSchema, permission: ["member", "remove"] },
  async (ctx, input) => {
    await removeMember(ctx, input);
    refreshOrganization(ctx);
  },
);

export const resetMemberPasswordAction = orgAction(
  { schema: memberIdSchema, permission: ["member", "invite"] },
  async (ctx, input) => {
    const result = await resetMemberPassword(ctx, input);
    refreshOrganization(ctx);
    return result;
  },
);
