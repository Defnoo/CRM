"use client";

import { ArchiveIcon } from "lucide-react";
import { useOptionalOrg } from "./org-provider";

/** Legt uit waarom er nergens knoppen staan. */
export function ArchivedNotice() {
  if (!useOptionalOrg()?.isArchived) return null;
  return (
    <p className="flex items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
      <ArchiveIcon className="size-4 shrink-0" aria-hidden />
      Deze organisatie is gearchiveerd. Je kunt alles bekijken, maar niets wijzigen.
    </p>
  );
}
