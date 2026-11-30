import { defineHandler, useAsmblyr } from "@asmblyr-collaborative/kit";
import { listRemoteTrackerQueues } from "../../../tracker/write-service.ts";

export default defineHandler(async (event) => {
  const context = useAsmblyr(event);
  return listRemoteTrackerQueues(context);
});
