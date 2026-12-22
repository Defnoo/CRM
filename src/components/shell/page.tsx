import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { ArchivedNotice } from "@/components/org/archived-notice";
import { NewLeadButton } from "@/components/leads/quick-lead";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

type PageProps = {
  title: string;
  back?: { href: string; label: string };
  /** De inhoud vult precies het scherm en scrolt zelf (het bord). */
  isFullHeight?: boolean;
  children: ReactNode;
};

/** Topbalk met titel en "+ Lead", plus de inhoud van een pagina binnen de AppShell. */
export function Page({ title, back, isFullHeight = false, children }: PageProps) {
  return (
    <>
      <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4">
        <SidebarTrigger className="-ml-1" aria-label="Zijbalk in- of uitklappen" />
        {back && (
          <Button asChild variant="ghost" size="icon-sm">
            <Link href={back.href} aria-label={back.label} title={back.label}>
              <ArrowLeftIcon />
            </Link>
          </Button>
        )}
        <h1 className="text-base font-medium">{title}</h1>
        <NewLeadButton className="ml-auto max-md:hidden" />
      </header>
      <main
        className={cn(
          "flex flex-col gap-4 p-4 md:p-6",
          // Anders onderaan ruimte voor de zwevende knop op mobiel.
          isFullHeight ? "h-[calc(100svh-3.5rem)] overflow-y-auto pb-2 md:pb-4" : "flex-1 max-md:pb-20",
        )}
      >
        <ArchivedNotice />
        {children}
      </main>
    </>
  );
}
