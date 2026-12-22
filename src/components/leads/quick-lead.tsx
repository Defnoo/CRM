"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { useOrg } from "@/components/org/org-provider";
import { FormError } from "@/components/shared/form-error";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { orgPath } from "@/lib/routes";
import { createLeadAction } from "@/server/leads/actions";
import { LeadFields } from "./lead-fields";
import { useLeadForm, type LeadFormValues } from "./use-lead-form";

const QuickLeadContext = createContext<(() => void) | null>(null);

/** Eén dialoog per organisatie, te openen met elke "+ Lead"-knop of de sneltoets N. */
export function QuickLeadProvider({ children }: { children: ReactNode }) {
  const canCreate = useOrg().can("lead", "create");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!canCreate) return;
    function handleKey(event: globalThis.KeyboardEvent) {
      if (event.key.toLowerCase() !== "n" || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      const target = event.target as HTMLElement;
      // Niet tijdens het typen en niet als er al een dialoog of menu openstaat.
      if (
        target.closest("input, textarea, select, [contenteditable=true], [role=dialog], [role=menu], [role=listbox]")
      ) {
        return;
      }
      if (document.querySelector("[role=dialog], [role=alertdialog]")) return;
      event.preventDefault();
      setOpen(true);
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [canCreate]);

  if (!canCreate) return children;
  return (
    <QuickLeadContext value={() => setOpen(true)}>
      {children}
      <Button
        size="icon-lg"
        className="fixed right-4 bottom-4 z-20 size-12 rounded-full shadow-lg md:hidden"
        aria-label="Lead toevoegen"
        onClick={() => setOpen(true)}
      >
        <PlusIcon className="size-5" />
      </Button>
      <QuickLeadDialog open={open} onOpenChange={setOpen} />
    </QuickLeadContext>
  );
}

/** Zichtbaar voor wie leads mag toevoegen; buiten een organisatie en voor kijkers niet. */
export function NewLeadButton({ className }: { className?: string }) {
  const openDialog = useContext(QuickLeadContext);
  if (!openDialog) return null;
  return (
    <Button size="sm" className={className} onClick={openDialog} title="Sneltoets: N">
      <PlusIcon />
      Lead
    </Button>
  );
}

function QuickLeadDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const { slug, options, user } = useOrg();
  const { run, reset, isPending, error } = useAction();
  const defaults = { source: "" as const, sourceDetail: "", tags: [] as string[] };
  const form = useLeadForm({
    ...emptyPerson,
    ...defaults,
    stageId: options.stages[0]?.id ?? "",
    ownerId: options.owners.some((owner) => owner.id === user.id) ? user.id : "",
  });

  function save(addAnother: boolean) {
    if (isPending || form.duplicate) return;
    run(
      () => createLeadAction(slug, { ...form.toInput(), stageId: form.values.stageId }),
      ({ id }) => {
        toast.success("Lead opgeslagen", {
          action: { label: "Bekijk lead", onClick: () => router.push(orgPath(slug, `leads/${id}`)) },
        });
        // Bron, fase, eigenaar en tags blijven staan voor de volgende lead.
        form.reset({ ...form.values, ...emptyPerson });
        if (addAnother) document.getElementById("lead-firstName")?.focus();
        else onOpenChange(false);
      },
      form.applyServerErrors,
    );
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    save(false);
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    save(event.shiftKey);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-xl">
        <form onSubmit={handleSubmit} onKeyDown={handleKeyDown} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>Nieuwe lead</DialogTitle>
            <DialogDescription>Een voornaam, bedrijf of e-mailadres en een bron zijn genoeg.</DialogDescription>
          </DialogHeader>
          <FormError>{error}</FormError>
          <LeadFields form={form} idPrefix="lead" isNew />
          <DialogFooter className="sticky -bottom-4 bg-muted">
            <Button
              type="button"
              variant="outline"
              disabled={isPending || !!form.duplicate}
              onClick={() => save(true)}
              title="Ctrl+Shift+Enter"
            >
              Opslaan en nieuwe
            </Button>
            <Button type="submit" disabled={isPending || !!form.duplicate} title="Ctrl+Enter">
              {isPending ? "Bezig met opslaan…" : "Opslaan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const emptyPerson = {
  firstName: "",
  lastName: "",
  company: "",
  jobTitle: "",
  email: "",
  phone: "",
  linkedinUrl: "",
  website: "",
  notes: "",
  receivedAt: "",
} satisfies Partial<LeadFormValues>;
