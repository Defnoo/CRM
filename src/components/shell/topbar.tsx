import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";

export function Topbar({ title }: { title: string }) {
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4">
      <SidebarTrigger className="-ml-1" aria-label="Zijbalk in- of uitklappen" />
      <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
      <h1 className="text-base font-medium">{title}</h1>
      <div className="ml-auto flex items-center gap-2">
        {/* Actief vanaf fase V2 (QuickLeadDialog, sneltoets N). */}
        <Button size="sm" disabled title="Beschikbaar vanaf fase V2">
          <PlusIcon />
          Lead
        </Button>
      </div>
    </header>
  );
}
