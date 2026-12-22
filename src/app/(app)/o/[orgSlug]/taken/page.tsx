import type { Metadata } from "next";
import { Page } from "@/components/shell/page";
import { TaskList } from "@/components/tasks/task-list";
import { loadTaskParams, TASKS_MAX, TASKS_STEP } from "@/lib/tasks";
import { requireOrgPage } from "@/server/context/org-context";
import { listTasks } from "@/server/tasks/queries";

export const metadata: Metadata = { title: "Taken" };

export default async function TasksPage({ params, searchParams }: PageProps<"/o/[orgSlug]/taken">) {
  const ctx = await requireOrgPage((await params).orgSlug, ["task", "read"]);
  const { tab, wie, aantal } = await loadTaskParams(searchParams);
  // Een kijker krijgt nooit taken toegewezen en ziet daarom die van iedereen.
  const onlyMine = ctx.can("task", "create") && wie !== "iedereen";
  const result = await listTasks(ctx, {
    tab,
    onlyMine,
    limit: Math.min(Math.max(aantal, TASKS_STEP), TASKS_MAX),
  });
  return (
    <Page title="Taken">
      <TaskList {...result} onlyMine={onlyMine} />
    </Page>
  );
}
