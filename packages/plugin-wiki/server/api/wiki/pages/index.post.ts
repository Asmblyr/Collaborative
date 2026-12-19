import { defineHandler, useAsmblyr } from "@asmblyr-collaborative/kit";
import { readBody } from "h3";
import { createPage } from "../../../wiki/pages-service.ts";

export default defineHandler(async (event) => {
  const context = useAsmblyr(event);
  const body = await readBody(event);
  return { data: await createPage(context, body) };
});
