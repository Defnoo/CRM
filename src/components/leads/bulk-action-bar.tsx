"use client";

import { useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDownIcon, TagIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { useOrg } from "@/components/org/org-provider";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useBulkAction } from "@/hooks/use-bulk-action";
import { TRASH_DAYS } from "@/lib/constants";
import { countLeads } from "@/lib/leads";
import { BULK_LIMIT, type BulkChange } from "@/lib/schemas/lead";
import {
  bulkDeleteLeadsAction,
  bulkRestoreLeadsAction,
  bulkUpdateLeadsAction,
  selectAllLeadsAction,
} from "@/server/leads/actions";
import { useLeadSelection } from "./lead-selection";
import { LostReasonDialog } from "./lost-reason-dialog";
import { TagPicker } from "./tag-input";

/** Verschijnt onder de leadlijst zodra er iets is aangevinkt. */
export function BulkActionBar({ total }: { total: number }) {
  const router = useRouter();
  const query = useSearchParams().toString();
  const { slug, options, can } = useOrg();
  const { selected, select, clear } = useLeadSelection();
  const { run, progress } = useBulkAction();
  const [isSelecting, setIsSelecting] = useState(false);
  const [lostStage, setLostStage] = useState<{ id: string; name: string }>();
  const [isConfirming, setIsConfirming] = useState(false);

  if (selected.size === 0) return null;
  const ids = [...selected];
  const isBusy = !!progress || isSelecting;

  async function finish(done: number) {
    if (done === 0) return;
    clear();
    router.refresh();
  }

  async function update(change: BulkChange, message: (leads: string) => string) {
    const done = await run(ids, (leadIds) => bulkUpdateLeadsAction(slug, { leadIds, change }));
    if (done > 0) toast.success(message(countLeads(done)));
    await finish(done);
  }

  async function remove() {
    const done = await run(ids, (leadIds) => bulkDeleteLeadsAction(slug, { leadIds }));
    if (done > 0) {
      toast.success(`${countLeads(done)} naar de prullenbak verplaatst`, {
        duration: 10_000,
        action: { label: "Ongedaan maken", onClick: () => void undo() },
      });
    }
    await finish(done);
  }

  async function undo() {
    const done = await run(ids, (leadIds) => bulkRestoreLeadsAction(slug, { leadIds }));
    if (done > 0) toast.success(`${countLeads(done)} hersteld`);
    router.refresh();
  }

  async function selectAll() {
    setIsSelecting(true);
    const result = await selectAllLeadsAction(slug, { query }).catch(() => null);
    setIsSelecting(false);
    if (result?.ok) select(result.data, true);
    else toast.error(result?.error ?? "Geen verbinding met de server. Probeer het opnieuw.");
  }

  const chooseStage = (stage: (typeof options.stages)[number]) => {
    if (stage.type === "LOST") setLostStage(stage);
    else void update({ type: "stage", stageId: stage.id }, (leads) => `${leads} verplaatst naar ${stage.name}`);
  };

  return (
    <>
      <div
        role="region"
        aria-label="Acties voor de selectie"
        className="sticky bottom-20 z-20 flex flex-wrap items-center gap-2 rounded-lg border bg-popover p-2 text-popover-foreground shadow-lg md:bottom-4"
      >
        <span className="px-2 text-sm font-medium" role="status">
          {progress ? `${progress.done} van ${progress.total} verwerkt…` : `${countLeads(selected.size)} geselecteerd`}
        </span>
        {!progress && selected.size < Math.min(total, BULK_LIMIT) && (
          <Button variant="link" size="sm" disabled={isBusy} onClick={selectAll}>
            {total > BULK_LIMIT
              ? `Eerste ${BULK_LIMIT.toLocaleString("nl-NL")} selecteren`
              : `Alle ${total.toLocaleString("nl-NL")} selecteren`}
          </Button>
        )}
        <div className="flex flex-wrap items-center gap-2 md:ml-auto">
          <Choices label="Fase" isDisabled={isBusy}>
            {options.stages.map((stage) => (
              <DropdownMenuItem key={stage.id} onSelect={() => chooseStage(stage)}>
                <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: stage.color }} />
                {stage.name}
              </DropdownMenuItem>
            ))}
          </Choices>
          <Choices label="Eigenaar" isDisabled={isBusy}>
            {options.owners.map((owner) => (
              <DropdownMenuItem
                key={owner.id}
                onSelect={() =>
                  void update(
                    { type: "owner", ownerId: owner.id },
                    (leads) => `${leads} overgedragen aan ${owner.name}`,
                  )
                }
              >
                {owner.name}
              </DropdownMenuItem>
            ))}
          </Choices>
          <TagPicker
            canCreate
            onPick={(tag) => void update({ type: "addTag", tag }, (leads) => `Tag ${tag} toegevoegd aan ${leads}`)}
            trigger={
              <Button variant="outline" size="sm" disabled={isBusy}>
                <TagIcon />
                Tag toevoegen
              </Button>
            }
          />
          {options.tags.length > 0 && (
            <TagPicker
              onPick={(tag) => void update({ type: "removeTag", tag }, (leads) => `Tag ${tag} weggehaald bij ${leads}`)}
              trigger={
                <Button variant="outline" size="sm" disabled={isBusy}>
                  Tag weghalen
                </Button>
              }
            />
          )}
          {can("lead", "delete") && (
            <Button variant="destructive" size="sm" disabled={isBusy} onClick={() => setIsConfirming(true)}>
              <Trash2Icon />
              Verwijderen
            </Button>
          )}
          <Button variant="ghost" size="icon-sm" aria-label="Selectie wissen" disabled={isBusy} onClick={clear}>
            <XIcon />
          </Button>
        </div>
      </div>

      {lostStage && (
        <LostReasonDialog
          stageName={lostStage.name}
          count={selected.size}
          onCancel={() => setLostStage(undefined)}
          onConfirm={(reason) => {
            setLostStage(undefined);
            void update(
              { type: "stage", stageId: lostStage.id, ...reason },
              (leads) => `${leads} verplaatst naar ${lostStage.name}`,
            );
          }}
        />
      )}
      <AlertDialog open={isConfirming} onOpenChange={setIsConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{countLeads(selected.size)} verwijderen?</AlertDialogTitle>
            <AlertDialogDescription>
              Ze gaan naar de prullenbak. Daar kun je ze {TRASH_DAYS} dagen herstellen; daarna verdwijnen ze definitief.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void remove()}>
              Verwijderen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Choices({ label, isDisabled, children }: { label: string; isDisabled: boolean; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={isDisabled}>
          {label}
          <ChevronDownIcon className="opacity-50" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
