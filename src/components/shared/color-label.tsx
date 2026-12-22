import { Badge } from "@/components/ui/badge";

/** Fase of tag met een gekleurde stip. De naam staat er altijd bij, dus kleur is nooit de enige informatie. */
export function ColorLabel({ name, color }: { name: string; color: string }) {
  return (
    <Badge variant="outline" className="max-w-40 font-normal">
      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      <span className="truncate">{name}</span>
    </Badge>
  );
}
