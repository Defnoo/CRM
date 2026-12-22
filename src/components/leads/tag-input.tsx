"use client";

import { useState } from "react";
import { PlusIcon, XIcon } from "lucide-react";
import { useOrg } from "@/components/org/org-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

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
  const { options } = useOrg();
  const [query, setQuery] = useState("");
  const name = query.trim();
  const available = options.tags.filter((tag) => !value.some((chosen) => same(chosen, tag.name)));
  const isNew = name && !options.tags.some((tag) => same(tag.name, name)) && !value.some((tag) => same(tag, name));

  function add(tag: string) {
    onChange([...value, tag]);
    setQuery("");
  }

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
      <Popover onOpenChange={() => setQuery("")}>
        <PopoverTrigger asChild>
          <Button id={id} type="button" variant="outline" size="xs" disabled={disabled} aria-label="Tag toevoegen">
            <PlusIcon />
            Tag
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-60 p-0">
          <Command>
            <CommandInput
              value={query}
              onValueChange={setQuery}
              maxLength={40}
              placeholder="Zoek of maak een tag"
              aria-label="Zoek of maak een tag"
            />
            <CommandList>
              <CommandEmpty>Typ een naam om een tag te maken</CommandEmpty>
              {available.map((tag) => (
                <CommandItem key={tag.id} value={tag.name} onSelect={() => add(tag.name)}>
                  <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: tag.color }} />
                  {tag.name}
                </CommandItem>
              ))}
              {isNew && (
                <CommandItem value={`Maak ${name}`} onSelect={() => add(name)}>
                  <PlusIcon />
                  Maak “{name}” aan
                </CommandItem>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
