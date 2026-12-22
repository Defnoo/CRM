"use server";

import { checkImportEmailsSchema, importBatchSchema, startImportSchema } from "@/lib/schemas/import";
import { orgAction } from "@/server/context/actions";
import { refreshOrganization } from "@/server/context/refresh";
import { findExistingEmails, importBatch, startImport } from "./service";

/** Voor de telling in de controle vooraf. De import zelf controleert dubbelen opnieuw. */
export const checkImportEmailsAction = orgAction(
  { schema: checkImportEmailsSchema, permission: ["import", "create"] },
  async (ctx, { emails }) => [...(await findExistingEmails(ctx.db, emails))],
);

export const startImportAction = orgAction(
  { schema: startImportSchema, permission: ["import", "create"] },
  (ctx, input) => startImport(ctx, input),
);

export const importBatchAction = orgAction(
  { schema: importBatchSchema, permission: ["import", "create"] },
  async (ctx, input) => {
    const result = await importBatch(ctx, input);
    // Pas na de laatste batch: anders wordt de hele pagina bij elke batch opnieuw opgehaald.
    if (result.isDone) refreshOrganization(ctx);
    return result;
  },
);
