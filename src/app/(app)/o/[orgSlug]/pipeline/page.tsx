import type { Metadata } from "next";
import { LeadFilters } from "@/components/leads/lead-filters";
import { Board } from "@/components/pipeline/board";
import { Page } from "@/components/shell/page";
import { loadBoardParams } from "@/lib/board";
import { loadLeadFilters } from "@/lib/lead-filters";
import { requireOrgPage } from "@/server/context/org-context";
import { getBoard } from "@/server/pipeline/queries";

export const metadata: Metadata = { title: "Pipeline" };

export default async function PipelinePage({ params, searchParams }: PageProps<"/o/[orgSlug]/pipeline">) {
  const ctx = await requireOrgPage((await params).orgSlug, ["lead", "read"]);
  const [filters, { meer }] = await Promise.all([loadLeadFilters(searchParams), loadBoardParams(searchParams)]);
  const board = await getBoard(ctx, filters, meer);
  return (
    <Page title="Pipeline" isFullHeight>
      <LeadFilters isBoard />
      <Board {...board} />
    </Page>
  );
}
