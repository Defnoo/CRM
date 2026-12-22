import type { ReactNode } from "react";
import { SidebarTrigger } from "@/components/ui/sidebar";

/** Topbalk met titel plus de inhoud van een pagina binnen de AppShell. */
export function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4">
        <SidebarTrigger className="-ml-1" aria-label="Zijbalk in- of uitklappen" />
        <h1 className="text-base font-medium">{title}</h1>
      </header>
      <main className="flex flex-1 flex-col gap-4 p-4 md:p-6">{children}</main>
    </>
  );
}
