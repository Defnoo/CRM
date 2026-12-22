"use client";

import { useState, type ReactNode } from "react";
import { PlusIcon, XIcon } from "lucide-react";
import { useOrg } from "@/components/org/org-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Keuzelijst met tags. `canCreate`: ook een nieuwe naam mag. */
export function TagPicker({
  trigger,
  exclude = [],
  canCreate = false,
  onPick,
}: {
  trigger: ReactNode;
  exclude?: string[];
  canCreate?: boolean;
  onPick: (tag: string) => void;
}) {
  const { options } = useOrg();
  const [query, setQuery] = useState("");
  const name = query.trim();
  const isExcluded = (tag: string) => exclude.some((other) => same(other, tag));
  const available = options.tags.filter((tag) => !isExcluded(tag.name));
  const isNew = canCreate && name && !options.tags.some((tag) => same(tag.name, name)) && !isExcluded(name);
  const label = canCreate ? "Zoek of maak een tag" : "Zoek een tag";

  function pick(tag: string) {
    onPick(tag);
    setQuery("");
  }

  return (
    <Popover onOpenChange={() => setQuery("")}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" className="w-60 p-0">
        <Command>
          <CommandInput value={query} onValueChange={setQuery} maxLength={40} placeholder={label} aria-label={label} />
          <CommandList>
            <CommandEmpty>{canCreate ? "Typ een naam om een tag te maken" : "Geen tags gevonden"}</CommandEmpty>
            {available.map((tag) => (
              <CommandItem key={tag.id} value={tag.name} onSelect={() => pick(tag.name)}>
                <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: tag.color }} />
                {tag.name}
              </CommandItem>
            ))}
            {isNew && (
              <CommandItem value={`Maak ${name}`} onSelect={() => pick(name)}>
                <PlusIcon />
                Maak “{name}” aan
              </CommandItem>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Tags kiezen of aanmaken tijdens het typen. Werkt op naam: de server hergebruikt bestaande tags. */
export function TagInput({
  id,
  value,
  onChange,
  disabled,
}: {
  id?: string;
  value: string[];
  onChange: (tags: string[]) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {value.map((tag) => (
        <Badge key={tag} variant="secondary" className="h-6 font-normal">
          {tag}
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(value.filter((other) => other !== tag))}
            aria-label={`Tag ${tag} verwijderen`}
            className="-mr-1 rounded-full p-0.5 hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <XIcon className="size-3" />
          </button>
        </Badge>
      ))}
      <TagPicker
        exclude={value}
        canCreate
        onPick={(tag) => onChange([...value, tag])}
        trigger={
          <Button id={id} type="button" variant="outline" size="xs" disabled={disabled} aria-label="Tag toevoegen">
            <PlusIcon />
            Tag
          </Button>
        }
      />
    </div>
  );
}
