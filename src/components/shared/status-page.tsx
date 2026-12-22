import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export function StatusPage({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 py-24 text-center">
      <h1 className="font-heading text-2xl font-semibold">{title}</h1>
      <p className="max-w-md text-muted-foreground">{children}</p>
      {action ?? (
        <Button asChild>
          <Link href="/">Naar het begin</Link>
        </Button>
      )}
    </main>
  );
}
