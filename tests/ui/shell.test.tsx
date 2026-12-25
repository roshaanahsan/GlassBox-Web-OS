import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import App, { DesktopShell } from "../../src/App";
import { ErrorBoundary } from "../../src/ui/components/ErrorBoundary";
import { createMockRuntimeFactory } from "./mock-runtime";

describe("app shell", () => {
  it("starts on the boot screen", () => {
    const markup = renderToStaticMarkup(
      <App createRuntime={createMockRuntimeFactory()} />,
    );

    expect(markup).toContain('aria-label="Boot sequence"');
    expect(markup).toContain("Booting desktop");
    expect(markup).toContain("Skip boot sequence");
    expect(markup).not.toContain('aria-label="Desktop workspace"');
  });

  it("renders the desktop and X-Ray regions", () => {
    const markup = renderToStaticMarkup(
      <DesktopShell
        createRuntime={createMockRuntimeFactory()}
        xrayOpen
        onToggleXRay={() => {}}
        onReset={() => {}}
        onShutDown={() => {}}
      />,
    );

    expect(markup).toContain("Desktop");
    expect(markup).toContain('aria-label="Desktop workspace"');
    expect(markup).toContain('aria-label="Taskbar"');
    expect(markup).toContain("X-Ray");
    expect(markup).toContain('aria-label="Kernel statistics"');
    expect(markup).toContain("CPU timeline");
    expect(markup).toContain("Memory and swap");
    expect(markup).toContain("Deadlock graph");
    expect(markup).toContain('data-xray-open="true"');
  });

  it("exposes labelled shell controls", () => {
    const markup = renderToStaticMarkup(
      <DesktopShell
        createRuntime={createMockRuntimeFactory()}
        xrayOpen
        onToggleXRay={() => {}}
        onReset={() => {}}
        onShutDown={() => {}}
      />,
    );

    expect(markup).toContain('aria-label="Toggle X-Ray panel"');
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('aria-label="Close X-Ray panel"');
    expect(markup).toContain('aria-label="Reset simulation"');
    expect(markup).toContain('aria-label="Desktop workspace"');
    expect(markup).toContain('aria-label="X-Ray panel"');
  });

  it("removes the X-Ray region when it is closed", () => {
    const markup = renderToStaticMarkup(
      <DesktopShell
        createRuntime={createMockRuntimeFactory()}
        xrayOpen={false}
        onToggleXRay={() => {}}
        onReset={() => {}}
        onShutDown={() => {}}
      />,
    );

    expect(markup).toContain('data-xray-open="false"');
    expect(markup).toContain('aria-pressed="false"');
    expect(markup).not.toContain('aria-label="X-Ray panel"');
  });

  it("renders its children while healthy", () => {
    const markup = renderToStaticMarkup(
      <ErrorBoundary>
        <span>shell healthy</span>
      </ErrorBoundary>,
    );

    expect(markup).toContain("shell healthy");
  });
});
