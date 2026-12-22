"use client";

import { ArchiveRestoreIcon } from "lucide-react";
import { toast } from "sonner";
import { useOrg } from "@/components/org/org-provider";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAction } from "@/hooks/use-action";
import { formatDate, formatDateTime } from "@/lib/dates";
import { restoreLeadAction } from "@/server/leads/actions";

type DeletedLead = {
  id: string;
  name: string;
  company: string | null;
  deletedAt: Date;
  deletedBy: string | null;
  purgeAt: Date;
};

export function TrashTable({ leads }: { leads: DeletedLead[] }) {
  const { slug, timezone, can } = useOrg();
  const { run, isPending } = useAction({ toastErrors: true });

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Naam</TableHead>
          <TableHead className="hidden md:table-cell">Bedrijf</TableHead>
          <TableHead className="hidden sm:table-cell">Verwijderd</TableHead>
          <TableHead>Verdwijnt op</TableHead>
          <TableHead>
            <span className="sr-only">Acties</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {leads.map((lead) => (
          <TableRow key={lead.id}>
            <TableCell className="max-w-56 truncate font-medium">{lead.name}</TableCell>
            <TableCell className="hidden max-w-48 truncate md:table-cell">{lead.company}</TableCell>
            <TableCell className="hidden sm:table-cell" title={formatDateTime(lead.deletedAt, timezone)}>
              {formatDate(lead.deletedAt, timezone)}
              {lead.deletedBy && <span className="text-muted-foreground"> door {lead.deletedBy}</span>}
            </TableCell>
            <TableCell>{formatDate(lead.purgeAt, timezone)}</TableCell>
            <TableCell className="text-right">
              {can("lead", "restore") && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isPending}
                  aria-label={`${lead.name} herstellen`}
                  onClick={() =>
                    run(
                      () => restoreLeadAction(slug, { leadId: lead.id }),
                      () => toast.success(`${lead.name} is hersteld`),
                    )
                  }
                >
                  <ArchiveRestoreIcon />
                  <span className="hidden sm:inline">Herstellen</span>
                </Button>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
