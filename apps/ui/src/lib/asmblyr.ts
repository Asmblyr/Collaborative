import { createClient } from "@asmblyr/quorum-sdk";

/** Same-origin requests use HttpOnly session cookies handled by Core. */
export const asmblyr = createClient({ baseUrl: "/api" });
