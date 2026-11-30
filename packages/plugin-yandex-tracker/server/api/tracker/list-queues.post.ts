import {
  AccessGate,
  defineHandler,
  defineModelAnnotation,
  defineModelContext,
  useActionContext,
} from "@asmblyr-collaborative/kit";
import { listAllowedQueues } from "../../tracker/read-service.ts";

interface Input {
  /** Include queues where the caller can only create issues (readScope="none"). */
  includeCreateOnly: boolean | null;
}

interface QueueSummary {
  queueKey: string;
  displayName: string;
  readScope: "none" | "own_only" | "queue";
  canRead: boolean;
  canCreate: boolean;
  defaultIssueType: string | null;
  defaultPriority: string | null;
}

interface Output {
  queues: QueueSummary[];
}

export default defineModelContext<Input>(
  defineHandler(async (event): Promise<Output> => {
    const context = useActionContext(event);
    const input = (await event.req.json()) as Input;
    const result = await listAllowedQueues(context, { mcp: context.mcp });
    if (input.includeCreateOnly === false) {
      return { queues: result.queues.filter((queue) => queue.canRead) };
    }
    return result;
  }),
  defineModelAnnotation({
    title: "Очереди Яндекс Трекера",
    description:
      "List Yandex Tracker queues allowed for the current user in Collaborative, including readScope and read/create availability. Read-only.",
    middleware: AccessGate.authenticated,
    readOnly: true,
  }),
);
