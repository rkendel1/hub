import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { HubProvider } from "./hub";
// The design foundation first (tokens, then components), then Hub's own layout.
import "@stack-ui/tokens/tokens.css";
import "@stack-ui/core/core.css";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <HubProvider>
      <App />
    </HubProvider>
  </StrictMode>,
);
