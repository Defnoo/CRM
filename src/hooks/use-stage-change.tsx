"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { LostReasonDialog } from "@/components/leads/lost-reason-dialog";
import { useOrg } from "@/components/org/org-provider";
import type { BoardMove } from "@/lib/board";
import { changeLeadStageAction } from "@/server/leads/actions";
import { useAction } from "./use-action";

/**
 * Eén plek voor het wisselen van fase, inclusief de vraag naar de reden bij Verloren. Het bord geeft `onSend`
 * mee om de kaart al te verplaatsen terwijl het verzoek loopt; een profiel toont een melding.
 */
export function useStageChange({ onSend }: { onSend?: (move: BoardMove, send: () => Promise<boolean>) => void } = {}): {
  changeStage: (move: BoardMove) => void;
  /** De verplaatsing die nog op een verliesreden wacht. */
  waiting: BoardMove | undefined;
  isPending: boolean;
  dialog: ReactNode;
} {
  const { slug, options } = useOrg();
  const { run, isPending } = useAction({ toastErrors: true });
  const [waiting, setWaiting] = useState<BoardMove>();

  function submit(move: BoardMove, reason: { lostReasonId?: string; lostReasonText?: string } = {}) {
    const { leadId, stageId, afterId, beforeId } = move;
    const send = () =>
      run(
        () => changeLeadStageAction(slug, { leadId, stageId, afterId, beforeId, ...reason }),
        ({ stageName }) => {
          if (!onSend) toast.success(`Verplaatst naar ${stageName}`);
        },
      );
    if (onSend) onSend(move, send);
    else void send();
  }

  const stageOf = (move: BoardMove) => options.stages.find((stage) => stage.id === move.stageId);
  return {
    changeStage(move) {
      if (move.stageId !== move.fromStageId && stageOf(move)?.type === "LOST") setWaiting(move);
      else submit(move);
    },
    waiting,
    isPending,
    dialog: waiting && (
      <LostReasonDialog
        stageName={stageOf(waiting)?.name ?? "Verloren"}
        onCancel={() => setWaiting(undefined)}
        onConfirm={(reason) => {
          setWaiting(undefined);
          submit(waiting, reason);
        }}
      />
    ),
  };
}
