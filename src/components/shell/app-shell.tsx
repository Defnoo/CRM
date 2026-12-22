import type { ReactNode } from "react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar, type AppSidebarProps } from "./app-sidebar";

export function AppShell({ children, ...sidebar }: AppSidebarProps & { children: ReactNode }) {
  return (
    <SidebarProvider>
      <AppSidebar {...sidebar} />
      {/* min-w-0: een brede tabel scrolt zelf in plaats van de hele pagina op te rekken. */}
      <SidebarInset className="min-w-0">{children}</SidebarInset>
    </SidebarProvider>
  );
}
