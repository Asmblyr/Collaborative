import { defineHandler, useAsmblyr } from "@asmblyr-collaborative/kit";
import { getQuery } from "h3";
import { listIssueLinks } from "../../tracker/write-service.ts";

export default defineHandler(async (event) => {
  const context = useAsmblyr(event);
  const query = getQuery(event);
  const limitRaw = query.limit ? Number(query.limit) : undefined;
  return listIssueLinks(context, {
    collection:
      typeof query.collection === "string" && query.collection.trim()
        ? query.collection.trim()
        : undefined,
    itemId:
      typeof query.itemId === "string" && query.itemId.trim()
        ? query.itemId.trim()
        : undefined,
    issueKey:
      typeof query.issueKey === "string" && query.issueKey.trim()
        ? query.issueKey.trim()
        : undefined,
    sourcePlugin:
      typeof query.sourcePlugin === "string" && query.sourcePlugin.trim()
        ? query.sourcePlugin.trim()
        : undefined,
    limit:
      limitRaw !== undefined && Number.isFinite(limitRaw)
        ? limitRaw
        : undefined,
  });
});
