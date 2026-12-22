"use client";

import { useRouter } from "next/navigation";
import {
  CalendarPlusIcon,
  ExternalLinkIcon,
  MailIcon,
  MessageSquarePlusIcon,
  PhoneIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { TagInput } from "@/components/leads/tag-input";
import { useOrg } from "@/components/org/org-provider";
import { ColorLabel } from "@/components/shared/color-label";
import { OptionSelect } from "@/components/shared/select-field";
import { useTasks } from "@/components/tasks/task-provider";
import { COMPOSER_ID } from "@/components/timeline/activity-composer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAction } from "@/hooks/use-action";
import { useStageChange } from "@/hooks/use-stage-change";
import { leadName } from "@/lib/leads";
import { orgPath } from "@/lib/routes";
import { deleteLeadAction, restoreLeadAction, updateLeadAction } from "@/server/leads/actions";
import type { LeadProfileData } from "./types";

export function LeadHeader({ lead }: { lead: LeadProfileData }) {
  const router = useRouter();
  const { slug, options, can } = useOrg();
  const { askFollowUp } = useTasks();
  const canUpdate = can("lead", "update");
  const { run, isPending } = useAction({ toastErrors: true });
  const { changeStage, isPending: isChangingStage, dialog } = useStageChange();

  const name = leadName(lead);
  const stage = options.stages.find((option) => option.id === lead.stageId);
  const owner = options.owners.find((option) => option.id === lead.ownerId);
  const role = [lead.jobTitle, lead.company !== name && lead.company].filter(Boolean).join(" bij ");

  async function undoDelete() {
    const result = await restoreLeadAction(slug, { leadId: lead.id }).catch(() => null);
    if (result?.ok) toast.success(`${name} is hersteld`);
    else toast.error(result?.error ?? "Herstellen is niet gelukt. Probeer het opnieuw.");
  }

  function remove() {
    run(
      () => deleteLeadAction(slug, { leadId: lead.id }),
      () => {
        router.replace(orgPath(slug, "leads"));
        toast.success(`${name} is verwijderd`, {
          duration: 10_000,
          action: { label: "Ongedaan maken", onClick: () => void undoDelete() },
        });
      },
    );
  }

  return (
    <Card>
      <CardContent className="grid gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-heading text-xl font-semibold break-words">{name}</p>
            {role && <p className="text-muted-foreground">{role}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {can("activity", "create") && (
              <Button variant="outline" size="sm" onClick={() => document.getElementById(COMPOSER_ID)?.focus()}>
                <MessageSquarePlusIcon />
                Loggen
              </Button>
            )}
            {can("task", "create") && (
              <Button
                variant="outline"
                size="sm"
                aria-label="Follow-up plannen"
                onClick={() => askFollowUp({ id: lead.id, name, company: lead.company })}
              >
                <CalendarPlusIcon />
                Follow-up
              </Button>
            )}
            {lead.email && (
              <Button asChild variant="outline" size="sm">
                <a href={`mailto:${encodeURIComponent(lead.email)}`}>
                  <MailIcon />
                  E-mail
                </a>
              </Button>
            )}
            {lead.phone && (
              <Button asChild variant="outline" size="sm">
                <a href={`tel:${lead.phoneE164 ?? lead.phone.replace(/[^\d+]/g, "")}`}>
                  <PhoneIcon />
                  Bellen
                </a>
              </Button>
            )}
            {lead.linkedinUrl && (
              <Button asChild variant="outline" size="sm">
                <a href={lead.linkedinUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLinkIcon />
                  LinkedIn
                </a>
              </Button>
            )}
            {can("lead", "delete") && (
              <Button
                variant="destructive"
                size="icon-sm"
                aria-label="Lead verwijderen"
                disabled={isPending}
                onClick={remove}
              >
                <Trash2Icon />
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canUpdate ? (
            <>
              <OptionSelect
                aria-label="Fase"
                value={lead.stageId}
                onChange={(stageId) => changeStage({ leadId: lead.id, fromStageId: lead.stageId, stageId })}
                options={options.stages.map((option) => ({
                  value: option.id,
                  label: option.name,
                  color: option.color,
                }))}
                disabled={isChangingStage}
              />
              <OptionSelect
                aria-label="Eigenaar"
                value={lead.ownerId}
                onChange={(ownerId) =>
                  run(
                    () => updateLeadAction(slug, { leadId: lead.id, ownerId }),
                    () => toast.success("Eigenaar gewijzigd"),
                  )
                }
                options={options.owners.map((option) => ({ value: option.id, label: option.name }))}
                disabled={isPending}
              />
              <TagInput
                value={lead.tags}
                onChange={(tags) => run(() => updateLeadAction(slug, { leadId: lead.id, tags }))}
                disabled={isPending}
              />
            </>
          ) : (
            <>
              {stage && <ColorLabel name={stage.name} color={stage.color} />}
              {owner && <Badge variant="outline">Eigenaar: {owner.name}</Badge>}
              {lead.tags.map((tag) => (
                <Badge key={tag} variant="secondary" className="font-normal">
                  {tag}
                </Badge>
              ))}
            </>
          )}
          {lead.lostReason && <span className="text-sm text-muted-foreground">Reden: {lead.lostReason}</span>}
        </div>
      </CardContent>
      {dialog}
    </Card>
  );
}
