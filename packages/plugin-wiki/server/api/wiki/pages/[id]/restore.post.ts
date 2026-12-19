import { defineHandler, useAsmblyr } from "@asmblyr-collaborative/kit";
import { getRouterParam, readBody } from "h3";
import { restoreRevision } from "../../../../wiki/pages-service.ts";

export default defineHandler(async (event) => {
  const context = useAsmblyr(event);
  const id = getRouterParam(event, "id") ?? "";
  const body = (await readBody(event)) as { revisionId?: string } | null;
  const revisionId =
    typeof body?.revisionId === "string" ? body.revisionId : "";
  return { data: await restoreRevision(context, id, revisionId) };
});
