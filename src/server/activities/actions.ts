"use server";

import { activityIdSchema, createActivitySchema, updateActivitySchema } from "@/lib/schemas/activity";
import { orgAction } from "@/server/context/actions";
import { refreshOrganization } from "@/server/context/refresh";
import { createActivity, deleteActivity, updateActivity } from "./service";

export const createActivityAction = orgAction(
  { schema: createActivitySchema, permission: ["activity", "create"] },
  async (ctx, input) => {
    const activity = await createActivity(ctx, input);
    refreshOrganization(ctx);
    return activity;
  },
);

/** Van wie en hoe oud het contactmoment is, controleert de service (24-uursregel). */
export const updateActivityAction = orgAction(
  { schema: updateActivitySchema, permission: ["activity", "updateOwn"] },
  async (ctx, input) => {
    await updateActivity(ctx, input);
    refreshOrganization(ctx);
  },
);

export const deleteActivityAction = orgAction(
  { schema: activityIdSchema, permission: ["activity", "updateOwn"] },
  async (ctx, input) => {
    await deleteActivity(ctx, input);
    refreshOrganization(ctx);
  },
);
