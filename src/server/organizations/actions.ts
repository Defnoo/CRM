"use server";

import { revalidatePath } from "next/cache";
import { organizationSchema } from "@/lib/schemas/organization";
import { orgAction, userAction } from "@/server/context/actions";
import { isUniqueViolation } from "@/server/context/errors";
import { provisionOrganization } from "@/server/system/org-provisioning";
import { slugTakenError, updateOrganization } from "./service";

export const createOrganizationAction = userAction(
  { schema: organizationSchema, platformAdmin: true },
  async (user, input) => {
    try {
      const { slug } = await provisionOrganization({ ...input, ownerUserId: user.id });
      revalidatePath("/", "layout");
      return { slug };
    } catch (error) {
      if (isUniqueViolation(error)) throw slugTakenError();
      throw error;
    }
  },
);

export const updateOrganizationAction = orgAction(
  { schema: organizationSchema, permission: ["settings", "manage"] },
  async (ctx, input) => {
    const result = await updateOrganization(ctx, input);
    revalidatePath("/", "layout");
    return result;
  },
);
