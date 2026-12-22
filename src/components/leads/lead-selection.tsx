"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";

type Selection = {
  selected: ReadonlySet<string>;
  select: (ids: string[], isSelected: boolean) => void;
  clear: () => void;
};

const SelectionContext = createContext<Selection | null>(null);

/** De aangevinkte leads. Blijft staan bij het bladeren; andere filters beginnen opnieuw (`key` op de pagina). */
export function LeadSelectionProvider({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const value: Selection = {
    selected,
    select: (ids, isSelected) =>
      setSelected((current) => {
        const next = new Set(current);
        for (const id of ids) {
          if (isSelected) next.add(id);
          else next.delete(id);
        }
        return next;
      }),
    clear: () => setSelected(new Set()),
  };
  return <SelectionContext value={value}>{children}</SelectionContext>;
}

export function useLeadSelection(): Selection {
  const value = useContext(SelectionContext);
  if (!value) throw new Error("useLeadSelection hoort binnen een LeadSelectionProvider.");
  return value;
}

/** Vinkje voor één rij, of met meer id's voor de hele pagina. */
export function SelectLeads({ ids, label }: { ids: string[]; label: string }) {
  const { selected, select } = useLeadSelection();
  const count = ids.filter((id) => selected.has(id)).length;
  const isAll = count === ids.length;
  return (
    <Checkbox
      className="z-10" // boven de link die de hele rij beslaat
      aria-label={label}
      checked={isAll ? true : count > 0 ? "indeterminate" : false}
      onCheckedChange={() => select(ids, !isAll)}
    />
  );
}
