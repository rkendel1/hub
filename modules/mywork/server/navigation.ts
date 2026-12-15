/**
 * Where Workplace is, as this deployment names it (WORKPLACE_ORIGIN; docs/NAVIGATION.md). The navigation shows a
 * "Back to Workplace" link only when it is set. Not a secret, and it grants nothing.
 */
import { s, setting } from "@feltdb/feltkit";
import { app } from "./app.js";
import { parseWorkplaceOrigin } from "../src/navigation.js";

export const workplace = app.query({
  access: "authenticated",
  args: {},
  returns: s.object({ origin: s.nullable(s.string()) }),
  handler: async () => ({ origin: parseWorkplaceOrigin(setting("WORKPLACE_ORIGIN")) }),
});
