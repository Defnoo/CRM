"use client";

import { useEffect, useState } from "react";
import { ChevronsUpDownIcon, XIcon } from "lucide-react";
import { useOrg } from "@/components/org/org-provider";
import { Button } from "@/components/ui/button";
import { Command, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { searchLeadsAction } from "@/server/leads/actions";
import type { TaskLead } from "./task-provider";

/** Optionele lead bij een taak, gezocht op de server. */
export function LeadPicker({
  id,
  value,
  onChange,
}: {
  id: string;
  value: TaskLead | null;
  onChange: (lead: TaskLead | null) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button id={id} type="button" variant="outline" className="min-w-0 flex-1 justify-between font-normal">
            <span className="truncate">{value?.name ?? <span className="text-muted-foreground">Geen lead</span>}</span>
            <ChevronsUpDownIcon className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 p-0">
          <LeadSearch
            onSelect={(lead) => {
              onChange(lead);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      {value && (
        <Button type="button" variant="ghost" size="icon" aria-label="Lead loskoppelen" onClick={() => onChange(null)}>
          <XIcon />
        </Button>
      )}
    </div>
  );
}

function LeadSearch({ onSelect }: { onSelect: (lead: TaskLead) => void }) {
  const { slug } = useOrg();
  const [query, setQuery] = useState("");
  const [leads, setLeads] = useState<TaskLead[]>();

  useEffect(() => {
    let isCurrent = true; // een traag, ouder antwoord mag een nieuwer niet overschrijven
    const timer = setTimeout(async () => {
      const result = await searchLeadsAction(slug, { query }).catch(() => null);
      if (isCurrent) setLeads(result?.ok ? result.data : []);
    }, 200);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [slug, query]);

  return (
    <Command shouldFilter={false}>
      <CommandInput value={query} onValueChange={setQuery} placeholder="Zoek een lead" aria-label="Zoek een lead" />
      <CommandList>
        {leads?.length === 0 && <p className="py-6 text-center text-sm">Geen leads gevonden</p>}
        {leads?.map((lead) => (
          <CommandItem key={lead.id} value={lead.id} onSelect={() => onSelect(lead)}>
            <span className="truncate">{lead.name}</span>
            {lead.company !== lead.name && <span className="truncate text-muted-foreground">{lead.company}</span>}
          </CommandItem>
        ))}
      </CommandList>
    </Command>
  );
}
