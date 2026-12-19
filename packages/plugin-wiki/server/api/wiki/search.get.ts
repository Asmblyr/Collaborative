import { defineHandler, useAsmblyr } from "@asmblyr-collaborative/kit";
import { getQuery } from "h3";
import { searchPages } from "../../wiki/pages-service.ts";

export default defineHandler(async (event) => {
  const context = useAsmblyr(event);
  const query = getQuery(event);
  const q = typeof query.q === "string" ? query.q : "";
  const spaceId =
    typeof query.spaceId === "string" && query.spaceId.trim()
      ? query.spaceId.trim()
      : undefined;
  const limitRaw = query.limit ? Number(query.limit) : undefined;
  const limit =
    limitRaw !== undefined && Number.isFinite(limitRaw) ? limitRaw : undefined;
  return { data: await searchPages(context, { q, spaceId, limit }) };
});
