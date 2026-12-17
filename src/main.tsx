import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createClient } from "@feltdb/feltkit/client";
import { FeltKitProvider } from "@feltdb/feltkit/react";
import { App } from "./App";
import { restoreFragment } from "./authboundry";
import { signInWithAuthBoundry } from "./target";
// The design foundation first (tokens, then components), then each module's own styles (Meetings', My Work's and
// Workspaces' apply only inside their own subtree: scripts/scope-css.mjs), then Hub's layout.
import "@stack-ui/tokens/tokens.css";
import "@stack-ui/core/core.css";
import "../modules/canvas/src/styles.css";
import "../modules/meetings/src/styles.css";
import "../modules/mywork/src/styles.css";
import "../modules/multiplayer/src/styles.css";
import "./styles.css";

// Same origin as the page: one application serves the page, its functions and its session (an HttpOnly cookie).
const client = createClient();
if (signInWithAuthBoundry) restoreFragment();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <FeltKitProvider client={client}>
      <App />
    </FeltKitProvider>
  </StrictMode>,
);
