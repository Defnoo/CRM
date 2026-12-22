"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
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
import { useAction } from "@/hooks/use-action";
import { orgPath } from "@/lib/routes";
import { slugify } from "@/lib/slug";
import { createOrganizationAction } from "@/server/organizations/actions";

export function CreateOrgDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const { run, reset, isPending, error, fieldErrors } = useAction();
  const [name, setName] = useState("");
  const [customSlug, setCustomSlug] = useState<string>();
  const slug = customSlug ?? slugify(name);

  function handleOpenChange(next: boolean) {
    if (!next) {
      setName("");
      setCustomSlug(undefined);
      reset();
    }
    onOpenChange(next);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    run(
      () => createOrganizationAction({ name, slug }),
      (created) => {
        toast.success(`${name.trim()} is aangemaakt`);
        handleOpenChange(false);
        router.push(orgPath(created.slug));
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Nieuwe organisatie</DialogTitle>
            <DialogDescription>
              Elke klant krijgt een eigen, volledig gescheiden omgeving met de standaardfases.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <FormError>{error}</FormError>
            <FormField
              id="org-naam"
              label="Naam"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Bakkerij Jansen"
              required
              autoFocus
              error={fieldErrors.name}
            />
            <FormField
              id="org-slug"
              label="Url-naam"
              value={slug}
              onChange={(event) => setCustomSlug(event.target.value)}
              required
              description={`De url wordt /o/${slug || "…"}`}
              error={fieldErrors.slug}
            />
          </FieldGroup>
          <DialogFooter>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Bezig met aanmaken…" : "Aanmaken"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Knop voor de lege toestand van de platform-admin. */
export function CreateOrgButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon />
        Nieuwe organisatie
      </Button>
      <CreateOrgDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
