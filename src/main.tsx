import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "./App";
import { createKernel } from "./kernel/kernel";
import type { RuntimeFactory } from "./runtime/kernel-provider";
import { createAppRuntime } from "./runtime/runtime-controller";
import { ErrorBoundary } from "./ui/components/ErrorBoundary";
import "./styles/tokens.css";
import "./styles/global.css";

/**
 * Composition root. The production bundle uses the real kernel facade; the
 * contract-compliant mock is injected only by UI tests, so it never reaches
 * the deployed bundle.
 */
const createRuntime: RuntimeFactory = () =>
  createAppRuntime({ createKernel: () => createKernel() });

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Root element #root was not found in index.html");
}

createRoot(rootElement).render(
  <StrictMode>
    <ErrorBoundary>
      <App createRuntime={createRuntime} />
    </ErrorBoundary>
  </StrictMode>,
);
