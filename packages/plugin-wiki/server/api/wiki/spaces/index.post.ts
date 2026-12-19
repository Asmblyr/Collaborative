import { defineHandler, useAsmblyr } from "@asmblyr-collaborative/kit";
import { readBody } from "h3";
import { createSpace } from "../../../wiki/spaces-service.ts";

export default defineHandler(async (event) => {
  const context = useAsmblyr(event);
  const body = await readBody(event);
  return { data: await createSpace(context, body) };
});
