"use server";

import { createTaskSchema, taskIdSchema, updateTaskSchema } from "@/lib/schemas/task";
import { orgAction } from "@/server/context/actions";
import { refreshOrganization } from "@/server/context/refresh";
import { createTask, deleteTask, setTaskCompleted, updateTask } from "./service";

export const createTaskAction = orgAction(
  { schema: createTaskSchema, permission: ["task", "create"] },
  async (ctx, input) => {
    const task = await createTask(ctx, input);
    refreshOrganization(ctx);
    return task;
  },
);

export const updateTaskAction = orgAction(
  { schema: updateTaskSchema, permission: ["task", "update"] },
  async (ctx, input) => {
    await updateTask(ctx, input);
    refreshOrganization(ctx);
  },
);

export const completeTaskAction = orgAction(
  { schema: taskIdSchema, permission: ["task", "update"] },
  async (ctx, { taskId }) => {
    await setTaskCompleted(ctx, taskId, true);
    refreshOrganization(ctx);
  },
);

export const reopenTaskAction = orgAction(
  { schema: taskIdSchema, permission: ["task", "update"] },
  async (ctx, { taskId }) => {
    await setTaskCompleted(ctx, taskId, false);
    refreshOrganization(ctx);
  },
);

export const deleteTaskAction = orgAction(
  { schema: taskIdSchema, permission: ["task", "delete"] },
  async (ctx, input) => {
    await deleteTask(ctx, input);
    refreshOrganization(ctx);
  },
);
