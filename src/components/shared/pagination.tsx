import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Onderkant van een lijst: het aantal en, bij meer pagina's, bladeren. */
export function Pagination({
  page,
  pageCount,
  hrefFor,
  children,
}: {
  page: number;
  pageCount: number;
  hrefFor: (page: number) => string;
  children: ReactNode;
}) {
  return (
    <nav aria-label="Pagina's" className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>{children}</span>
      {pageCount > 1 && (
        <span className="flex items-center gap-2">
          <PageLink href={page > 1 ? hrefFor(page - 1) : undefined}>Vorige</PageLink>
          Pagina {page} van {pageCount}
          <PageLink href={page < pageCount ? hrefFor(page + 1) : undefined}>Volgende</PageLink>
        </span>
      )}
    </nav>
  );
}

function PageLink({ href, children }: { href?: string; children: ReactNode }) {
  if (!href) {
    return (
      <Button variant="outline" size="sm" disabled>
        {children}
      </Button>
    );
  }
  return (
    <Button asChild variant="outline" size="sm">
      <Link href={href} prefetch={false}>
        {children}
      </Link>
    </Button>
  );
}
