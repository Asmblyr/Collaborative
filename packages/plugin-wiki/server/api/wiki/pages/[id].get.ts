import { defineHandler, useAsmblyr } from "@asmblyr-collaborative/kit";
import { getRouterParam } from "h3";
import { getPage } from "../../../wiki/pages-service.ts";

export default defineHandler(async (event) => {
  const context = useAsmblyr(event);
  const id = getRouterParam(event, "id") ?? "";
  return { data: await getPage(context, id) };
});
