"use client";

import { useState, type FormEvent } from "react";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { useAction } from "@/hooks/use-action";
import { ASSIGNABLE_ROLE_OPTIONS } from "@/lib/constants";
import type { AssignableRole } from "@/server/auth/permissions";
import { addMemberAction } from "@/server/members/actions";
import { RoleSelect } from "./role-select";
import { TemporaryPasswordDialog } from "./temporary-password";

export function AddMemberDialog({ orgSlug }: { orgSlug: string }) {
  const { run, reset, isPending, error, fieldErrors } = useAction();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<AssignableRole>("editor");
  const [created, setCreated] = useState<{ name: string; password: string }>();

  function handleOpenChange(next: boolean) {
    setOpen(next);
    reset();
    setRole("editor");
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("lid-naam") ?? "").trim();
    run(
      () => addMemberAction(orgSlug, { name, email: String(form.get("lid-email") ?? ""), role }),
      (result) => {
        handleOpenChange(false);
        if (result.kind === "created") {
          setCreated({ name, password: result.temporaryPassword });
        } else {
          toast.success("Dit account bestond al en is toegevoegd. Het wachtwoord blijft hetzelfde.");
        }
      },
    );
  }

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogTrigger asChild>
          <Button size="sm">
            <PlusIcon />
            Account aanmaken
          </Button>
        </DialogTrigger>
        <DialogContent>
          <form onSubmit={handleSubmit} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Account aanmaken</DialogTitle>
              <DialogDescription>
                Het systeem maakt een tijdelijk wachtwoord. Bestaat het e-mailadres al, dan krijgt die persoon alleen
                toegang tot deze organisatie.
              </DialogDescription>
            </DialogHeader>
            <FieldGroup>
              <FormError>{error}</FormError>
              <FormField id="lid-naam" label="Naam" required autoFocus autoComplete="off" error={fieldErrors.name} />
              <FormField
                id="lid-email"
                label="E-mailadres"
                type="email"
                required
                autoComplete="off"
                error={fieldErrors.email}
              />
              <Field>
                <FieldLabel htmlFor="lid-rol">Rol</FieldLabel>
                <RoleSelect id="lid-rol" value={role} onChange={setRole} />
                <FieldDescription>
                  {ASSIGNABLE_ROLE_OPTIONS.find((option) => option.value === role)?.description}
                </FieldDescription>
              </Field>
            </FieldGroup>
            <DialogFooter>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Bezig met toevoegen…" : "Toevoegen"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {created && (
        <TemporaryPasswordDialog
          name={created.name}
          password={created.password}
          onClose={() => setCreated(undefined)}
        />
      )}
    </>
  );
}
