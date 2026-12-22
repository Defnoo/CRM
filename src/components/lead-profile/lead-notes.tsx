"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useOrg } from "@/components/org/org-provider";
import { FormError } from "@/components/shared/form-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { updateLeadAction } from "@/server/leads/actions";

/** Vaste samenvatting bovenaan het profiel; losse notities staan in de tijdlijn. */
export function LeadNotes({ leadId, notes }: { leadId: string; notes: string | null }) {
  const { slug, can } = useOrg();
  const { run, isPending, error, fieldErrors } = useAction();
  const saved = notes ?? "";
  const [draft, setDraft] = useState<string>();
  const value = draft ?? saved;
  const isChanged = draft !== undefined && draft !== saved;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Vaste notities</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2">
        {can("lead", "update") ? (
          <>
            <Textarea
              aria-label="Vaste notities"
              placeholder="Wat moet je altijd weten over deze lead?"
              value={value}
              onChange={(event) => setDraft(event.target.value)}
            />
            <FormError>{fieldErrors.notes ?? error}</FormError>
            {isChanged && (
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={isPending}
                  onClick={() =>
                    run(
                      () => updateLeadAction(slug, { leadId, notes: value }),
                      () => {
                        setDraft(undefined);
                        toast.success("Notities opgeslagen");
                      },
                    )
                  }
                >
                  {isPending ? "Bezig…" : "Opslaan"}
                </Button>
                <Button size="sm" variant="ghost" disabled={isPending} onClick={() => setDraft(undefined)}>
                  Annuleren
                </Button>
              </div>
            )}
          </>
        ) : (
          <p className="text-sm whitespace-pre-wrap">{saved || "Geen notities"}</p>
        )}
      </CardContent>
    </Card>
  );
}
