"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { PencilIcon } from "lucide-react";
import { toast } from "sonner";
import { LeadFields } from "@/components/leads/lead-fields";
import { useLeadForm } from "@/components/leads/use-lead-form";
import { useOrg } from "@/components/org/org-provider";
import { FormError } from "@/components/shared/form-error";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { formatDateTime, toDateTimeInput } from "@/lib/dates";
import { SOURCE_LABELS } from "@/lib/leads";
import { updateLeadAction } from "@/server/leads/actions";
import type { LeadProfileData } from "./types";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children ?? <span className="text-muted-foreground">–</span>}</dd>
    </div>
  );
}

const linkClass = "underline-offset-4 hover:underline";

export function LeadContactCard({ lead }: { lead: LeadProfileData }) {
  const { timezone, can } = useOrg();
  const [isEditing, setIsEditing] = useState(false);
  const source = SOURCE_LABELS[lead.source];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Gegevens</CardTitle>
        {can("lead", "update") && (
          <CardAction>
            <Button variant="ghost" size="sm" onClick={() => setIsEditing(true)}>
              <PencilIcon />
              Bewerken
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        <dl className="grid gap-2 text-sm">
          <Row label="Bedrijf">{lead.company}</Row>
          <Row label="Functie">{lead.jobTitle}</Row>
          <Row label="E-mail">
            {lead.email && (
              <a href={`mailto:${encodeURIComponent(lead.email)}`} className={linkClass}>
                {lead.email}
              </a>
            )}
          </Row>
          <Row label="Telefoon">{lead.phone}</Row>
          <Row label="LinkedIn">
            {lead.linkedinUrl && (
              <a href={lead.linkedinUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>
                {lead.linkedinUrl.replace("https://www.linkedin.com/", "")}
              </a>
            )}
          </Row>
          <Row label="Website">
            {lead.website && (
              <a href={lead.website} target="_blank" rel="noopener noreferrer" className={linkClass}>
                {lead.website.replace(/^https?:\/\//, "")}
              </a>
            )}
          </Row>
          <Row label="Bron">{lead.sourceDetail ? `${source}: ${lead.sourceDetail}` : source}</Row>
          <Row label="Binnengekomen">{formatDateTime(lead.receivedAt, timezone)}</Row>
        </dl>
      </CardContent>
      {isEditing && <EditLeadDialog lead={lead} onClose={() => setIsEditing(false)} />}
    </Card>
  );
}

function EditLeadDialog({ lead, onClose }: { lead: LeadProfileData; onClose: () => void }) {
  const { slug, timezone } = useOrg();
  const { run, isPending, error } = useAction();
  const [receivedAt] = useState(() => toDateTimeInput(lead.receivedAt, timezone));
  const form = useLeadForm(
    {
      firstName: lead.firstName ?? "",
      lastName: lead.lastName ?? "",
      company: lead.company ?? "",
      jobTitle: lead.jobTitle ?? "",
      email: lead.email ?? "",
      phone: lead.phone ?? "",
      linkedinUrl: lead.linkedinUrl ?? "",
      website: lead.website ?? "",
      source: lead.source,
      sourceDetail: lead.sourceDetail ?? "",
      stageId: lead.stageId,
      ownerId: lead.ownerId,
      tags: lead.tags,
      notes: lead.notes ?? "",
      receivedAt,
    },
    lead.id,
  );

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (form.duplicate) return;
    // Alleen wat in deze dialoog staat; eigenaar, tags en notities kan een collega intussen gewijzigd hebben.
    const { ownerId, tags, notes, receivedAt: date, ...input } = form.toInput();
    // Het invoerveld kent geen seconden: een ongewijzigde datum dus niet meesturen.
    const dateInput = form.values.receivedAt === receivedAt ? {} : { receivedAt: date };
    run(
      () => updateLeadAction(slug, { leadId: lead.id, ...input, ...dateInput }),
      () => {
        toast.success("Lead opgeslagen");
        onClose();
      },
      form.applyServerErrors,
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-xl">
        <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>Gegevens bewerken</DialogTitle>
            <DialogDescription>Fase, eigenaar en tags wijzig je bovenaan het profiel.</DialogDescription>
          </DialogHeader>
          <FormError>{error}</FormError>
          <LeadFields form={form} idPrefix="bewerk" />
          <DialogFooter className="sticky -bottom-4 bg-muted">
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
              Annuleren
            </Button>
            <Button type="submit" disabled={isPending || !!form.duplicate}>
              {isPending ? "Bezig met opslaan…" : "Opslaan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
