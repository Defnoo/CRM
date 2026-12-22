"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useOrg, type StageOption } from "@/components/org/org-provider";
import { LostReasonDialog } from "@/components/leads/lost-reason-dialog";
import { changeLeadStageAction } from "@/server/leads/actions";
import { useAction } from "./use-action";

/** Eén plek voor het wisselen van fase, inclusief de vraag naar de reden bij Verloren. */
export function useStageChange(): {
  changeStage: (leadId: string, stageId: string) => void;
  isPending: boolean;
  dialog: ReactNode;
} {
  const { slug, options } = useOrg();
  const { run, isPending } = useAction({ toastErrors: true });
  const [lost, setLost] = useState<{ leadId: string; stage: StageOption }>();

  function submit(leadId: string, stageId: string, reason: { lostReasonId?: string; lostReasonText?: string } = {}) {
    run(
      () => changeLeadStageAction(slug, { leadId, stageId, ...reason }),
      ({ stageName }) => {
        setLost(undefined);
        toast.success(`Verplaatst naar ${stageName}`);
      },
    );
  }

  return {
    changeStage(leadId, stageId) {
      const stage = options.stages.find((option) => option.id === stageId);
      if (stage?.type === "LOST") setLost({ leadId, stage });
      else submit(leadId, stageId);
    },
    isPending,
    dialog: lost && (
      <LostReasonDialog
        stageName={lost.stage.name}
        isPending={isPending}
        onCancel={() => setLost(undefined)}
        onConfirm={(reason) => submit(lost.leadId, lost.stage.id, reason)}
      />
    ),
  };
}
