import { defineHandler, useAsmblyr } from "@asmblyr-collaborative/kit";
import { readBody } from "h3";
import { createTrackerIssue } from "../../tracker/write-service.ts";

/**
 * Plain H3 handler (intentionally NOT exposed to MCP or AI assistant).
 * Callable via direct authenticated HTTP (/api/tracker/create-issue) or
 * from another trusted plugin via context.plugins.invoke("tracker", "create-issue", input).
 */
export default defineHandler(async (event) => {
  const context = useAsmblyr(event);
  const body = await readBody(event);
  const result = await createTrackerIssue(context, body);
  event.res.status = result.created ? 201 : 200;
  return { data: result };
});
