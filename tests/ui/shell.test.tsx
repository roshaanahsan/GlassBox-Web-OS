import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import App from "../../src/App";
import { ErrorBoundary } from "../../src/ui/components/ErrorBoundary";

describe("app shell", () => {
  it("renders the desktop and X-Ray regions", () => {
    const markup = renderToStaticMarkup(<App />);

    expect(markup).toContain("Desktop");
    expect(markup).toContain("X-Ray");
    expect(markup).toContain("CPU timeline");
    expect(markup).toContain("Memory and swap");
  });

  it("exposes labelled shell controls", () => {
    const markup = renderToStaticMarkup(<App />);

    expect(markup).toContain('aria-label="Toggle X-Ray panel"');
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('aria-label="Close X-Ray panel"');
    expect(markup).toContain('aria-label="Desktop workspace"');
    expect(markup).toContain('aria-label="X-Ray panel"');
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
