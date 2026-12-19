import { defineHandler, useAsmblyr } from "@asmblyr-collaborative/kit";
import { listSpaces } from "../../../wiki/spaces-service.ts";

export default defineHandler(async (event) => {
  const context = useAsmblyr(event);
  return { data: await listSpaces(context) };
});
