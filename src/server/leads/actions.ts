"use server";

import { leadName } from "@/lib/leads";
import {
  changeLeadStageSchema,
  checkLeadEmailSchema,
  createLeadSchema,
  leadIdSchema,
  updateLeadSchema,
} from "@/lib/schemas/lead";
import { searchLeadsSchema } from "@/lib/schemas/task";
import { orgAction } from "@/server/context/actions";
import { refreshOrganization } from "@/server/context/refresh";
import { searchLeads } from "./queries";
import { changeLeadStage, createLead, findLeadByEmail, restoreLead, softDeleteLead, updateLead } from "./service";

export const createLeadAction = orgAction(
  { schema: createLeadSchema, permission: ["lead", "create"] },
  async (ctx, input) => {
    const lead = await createLead(ctx, input);
    refreshOrganization(ctx);
    return lead;
  },
);

/** Voor de melding "Deze lead bestaat al" met een link, tijdens het invullen. */
export const checkLeadEmailAction = orgAction(
  { schema: checkLeadEmailSchema, permission: ["lead", "create"] },
  async (ctx, { email, exceptLeadId }) => {
    const lead = await findLeadByEmail(ctx, email, exceptLeadId);
    return lead && { id: lead.id, name: leadName(lead) };
  },
);

/** Lead kiezen bij het plannen van een taak. */
export const searchLeadsAction = orgAction(
  { schema: searchLeadsSchema, permission: ["task", "create"] },
  (ctx, { query }) => searchLeads(ctx, query),
);

export const updateLeadAction = orgAction(
  { schema: updateLeadSchema, permission: ["lead", "update"] },
  async (ctx, input) => {
    await updateLead(ctx, input);
    refreshOrganization(ctx);
  },
);

export const changeLeadStageAction = orgAction(
  { schema: changeLeadStageSchema, permission: ["lead", "update"] },
  async (ctx, input) => {
    const result = await changeLeadStage(ctx, input);
    refreshOrganization(ctx);
    return result;
  },
);

export const deleteLeadAction = orgAction(
  { schema: leadIdSchema, permission: ["lead", "delete"] },
  // Bewust zonder verversen: het openstaande profiel zou dan kort een 404 tonen. De UI gaat zelf naar de lijst.
  (ctx, input) => softDeleteLead(ctx, input),
);

export const restoreLeadAction = orgAction(
  { schema: leadIdSchema, permission: ["lead", "restore"] },
  async (ctx, input) => {
    await restoreLead(ctx, input);
    refreshOrganization(ctx);
  },
);
