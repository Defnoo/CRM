"use client";

import { useState } from "react";
import { KeyRoundIcon, MoreHorizontalIcon, UserMinusIcon } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useOrg } from "@/components/org/org-provider";
import { FormError } from "@/components/shared/form-error";
import { SelectField } from "@/components/shared/select-field";
import { useAction } from "@/hooks/use-action";
import { ROLE_LABELS } from "@/lib/constants";
import type { AssignableRole, OrgRole } from "@/server/auth/permissions";
import { removeMemberAction, resetMemberPasswordAction, updateMemberRoleAction } from "@/server/members/actions";
import { RoleSelect } from "./role-select";
import { TemporaryPasswordDialog } from "./temporary-password";

type Member = {
  id: string;
  name: string;
  email: string;
  role: OrgRole;
  isSelf: boolean;
  mustChangePassword: boolean;
  userId: string;
  hasWork: boolean;
};

type Confirmation = { kind: "reset" | "remove" | "demote"; member: Member };

const CONFIRM_TEXT = {
  reset: {
    title: "Wachtwoord resetten?",
    description: (name: string) =>
      `${name} wordt overal uitgelogd en krijgt een nieuw tijdelijk wachtwoord. Het oude wachtwoord werkt niet meer.`,
    button: "Resetten",
  },
  remove: {
    title: "Lid verwijderen?",
    description: (name: string) =>
      `${name} verliest direct de toegang tot deze organisatie. Het account zelf blijft bestaan.`,
    button: "Verwijderen",
  },
  demote: {
    title: "Alleen lezen?",
    description: (name: string) => `${name} kan daarna niets meer wijzigen, dus ook geen leads beheren.`,
    button: "Rol wijzigen",
  },
};

export function MemberList({ orgSlug, members }: { orgSlug: string; members: Member[] }) {
  const { run, reset, isPending, error } = useAction();
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [transferTo, setTransferTo] = useState("");
  const { options, isArchived } = useOrg();
  const [newPassword, setNewPassword] = useState<{ name: string; password: string }>();

  function closeConfirmation() {
    setConfirmation(undefined);
    setTransferTo("");
    reset();
  }

  function changeRole(member: Member, role: AssignableRole, transferToUserId?: string) {
    run(
      () => updateMemberRoleAction(orgSlug, { memberId: member.id, role, transferToUserId }),
      () => {
        closeConfirmation();
        toast.success(`Rol van ${member.name} is nu: ${ROLE_LABELS[role]}`);
      },
    );
  }

  function confirm({ kind, member }: Confirmation) {
    const transferToUserId = transferTo || undefined;
    if (kind === "demote") {
      changeRole(member, "viewer", transferToUserId);
      return;
    }
    if (kind === "remove") {
      run(
        () => removeMemberAction(orgSlug, { memberId: member.id, transferToUserId }),
        () => {
          closeConfirmation();
          toast.success(`${member.name} is verwijderd uit deze organisatie`);
        },
      );
      return;
    }
    run(
      () => resetMemberPasswordAction(orgSlug, { memberId: member.id }),
      ({ temporaryPassword }) => {
        closeConfirmation();
        setNewPassword({ name: member.name, password: temporaryPassword });
      },
    );
  }

  const text = confirmation && CONFIRM_TEXT[confirmation.kind];
  const needsTransfer = !!confirmation && confirmation.kind !== "reset" && confirmation.member.hasWork;

  return (
    <>
      {!confirmation && error && <FormError>{error}</FormError>}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Naam</TableHead>
            <TableHead>Rol</TableHead>
            <TableHead className="w-10">
              <span className="sr-only">Acties</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((member) => (
            <TableRow key={member.id}>
              <TableCell>
                <div className="flex flex-wrap items-center gap-2 font-medium">
                  {member.name}
                  {member.isSelf && <Badge variant="secondary">Jij</Badge>}
                  {member.mustChangePassword && <Badge variant="outline">Tijdelijk wachtwoord</Badge>}
                </div>
                <div className="text-muted-foreground">{member.email}</div>
              </TableCell>
              <TableCell>
                {member.role === "owner" || isArchived ? (
                  ROLE_LABELS[member.role]
                ) : (
                  <RoleSelect
                    aria-label={`Rol van ${member.name}`}
                    value={member.role}
                    disabled={isPending}
                    onChange={(role) =>
                      role === "viewer" && member.hasWork
                        ? setConfirmation({ kind: "demote", member })
                        : changeRole(member, role)
                    }
                  />
                )}
              </TableCell>
              <TableCell>
                {member.role !== "owner" && !isArchived && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label={`Acties voor ${member.name}`}>
                        <MoreHorizontalIcon />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-52">
                      <DropdownMenuItem onSelect={() => setConfirmation({ kind: "reset", member })}>
                        <KeyRoundIcon />
                        Wachtwoord resetten
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => setConfirmation({ kind: "remove", member })}
                      >
                        <UserMinusIcon />
                        Lid verwijderen
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {confirmation && text && (
        <AlertDialog open onOpenChange={(open) => !open && closeConfirmation()}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{text.title}</AlertDialogTitle>
              <AlertDialogDescription>{text.description(confirmation.member.name)}</AlertDialogDescription>
            </AlertDialogHeader>
            {needsTransfer && (
              <SelectField
                id="overdragen-aan"
                label={`Leads en taken van ${confirmation.member.name} gaan naar`}
                value={transferTo}
                onChange={setTransferTo}
                options={options.owners
                  .filter((owner) => owner.id !== confirmation.member.userId)
                  .map((owner) => ({ value: owner.id, label: owner.name }))}
                placeholder="Kies wie ze overneemt"
              />
            )}
            <FormError>{error}</FormError>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isPending}>Annuleren</AlertDialogCancel>
              <Button
                variant={confirmation.kind === "remove" ? "destructive" : "default"}
                disabled={isPending || (needsTransfer && !transferTo)}
                onClick={() => confirm(confirmation)}
              >
                {isPending ? "Bezig…" : text.button}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}

      {newPassword && <TemporaryPasswordDialog {...newPassword} onClose={() => setNewPassword(undefined)} />}
    </>
  );
}
