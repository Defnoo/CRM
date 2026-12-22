"use client";

import { useState, type FormEvent } from "react";
import { useOrg } from "@/components/org/org-provider";
import { FormField } from "@/components/shared/form-field";
import { SelectField } from "@/components/shared/select-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";

/** Vraagt waarom een lead verloren is. Invullen hoeft niet; sluiten breekt de wissel af. */
export function LostReasonDialog({
  stageName,
  count = 1,
  onCancel,
  onConfirm,
}: {
  stageName: string;
  /** Aantal leads bij een bulkactie; ze krijgen allemaal dezelfde reden. */
  count?: number;
  onCancel: () => void;
  onConfirm: (reason: { lostReasonId?: string; lostReasonText?: string }) => void;
}) {
  const { options } = useOrg();
  const [reasonId, setReasonId] = useState("");
  const [text, setText] = useState("");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onConfirm({ lostReasonId: reasonId || undefined, lostReasonText: text });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent>
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Naar {stageName}</DialogTitle>
            <DialogDescription>
              {count === 1 ? "Waarom ging deze lead verloren?" : `Waarom gingen deze ${count} leads verloren?`} Invullen
              hoeft niet.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <SelectField
              id="verlies-reden"
              label="Reden"
              value={reasonId}
              onChange={setReasonId}
              options={options.lostReasons.map((reason) => ({ value: reason.id, label: reason.label }))}
              placeholder="Kies een reden"
            />
            <FormField
              id="verlies-toelichting"
              label="Toelichting"
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={200}
            />
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              Annuleren
            </Button>
            <Button type="submit">Verplaatsen</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
