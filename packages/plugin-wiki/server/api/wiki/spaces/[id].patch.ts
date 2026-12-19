import { defineHandler, useAsmblyr } from "@asmblyr-collaborative/kit";
import { getRouterParam, readBody } from "h3";
import { updateSpace } from "../../../wiki/spaces-service.ts";

export default defineHandler(async (event) => {
  const context = useAsmblyr(event);
  const id = getRouterParam(event, "id") ?? "";
  const body = await readBody(event);
  return { data: await updateSpace(context, id, body) };
});
