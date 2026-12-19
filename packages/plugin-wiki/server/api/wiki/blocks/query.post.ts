import { defineHandler, useAsmblyr } from "@asmblyr-collaborative/kit";
import { readBody } from "h3";
import { queryWikiBlock } from "../../../wiki/blocks-service.ts";

export default defineHandler(async (event) => {
  const context = useAsmblyr(event);
  const body = await readBody(event);
  return { data: await queryWikiBlock(context, body) };
});
