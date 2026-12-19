import { defineHandler, useAsmblyr } from "@asmblyr-collaborative/kit";
import { getRouterParam } from "h3";
import { deleteSpace } from "../../../wiki/spaces-service.ts";

export default defineHandler(async (event) => {
  const context = useAsmblyr(event);
  const id = getRouterParam(event, "id") ?? "";
  await deleteSpace(context, id);
  return { data: { deleted: true } };
});
