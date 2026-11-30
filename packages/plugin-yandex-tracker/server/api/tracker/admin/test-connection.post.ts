import { defineHandler, useAsmblyr } from "@asmblyr-collaborative/kit";
import { testTrackerConnection } from "../../../tracker/write-service.ts";

export default defineHandler(async (event) => {
  const context = useAsmblyr(event);
  return { data: await testTrackerConnection(context) };
});
