import { defineHandler, useAsmblyr } from "@asmblyr-collaborative/kit";
import { getQuery } from "h3";
import { getSpaceTree } from "../../wiki/pages-service.ts";

export default defineHandler(async (event) => {
  const context = useAsmblyr(event);
  const query = getQuery(event);
  const spaceId = typeof query.spaceId === "string" ? query.spaceId : "";
  return { data: await getSpaceTree(context, spaceId) };
});
