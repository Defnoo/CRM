import type { ReactNode } from "react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar, type AppSidebarProps } from "./app-sidebar";

export function AppShell({ children, ...sidebar }: AppSidebarProps & { children: ReactNode }) {
  return (
    <SidebarProvider>
      <AppSidebar {...sidebar} />
      <SidebarInset>{children}</SidebarInset>
    </SidebarProvider>
  );
}
