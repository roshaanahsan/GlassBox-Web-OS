import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

/**
 * DOM shims for the React Testing Library suites.
 *
 * jsdom leaves `matchMedia` undefined and reports zero-size boxes. The app
 * guards `matchMedia` for static rendering, but interaction tests need a
 * controllable media query and a measured workspace so windows, focus traps,
 * and the drawer behave like a browser.
 */

const WORKSPACE_RECT: DOMRect = {
  x: 0,
  y: 0,
  top: 0,
  left: 0,
  right: 1200,
  bottom: 800,
  width: 1200,
  height: 800,
  toJSON: () => ({}),
};

const matchedQueries = new Set<string>();

export function setMediaQueryMatch(query: string, matches: boolean): void {
  if (matches) {
    matchedQueries.add(query);
  } else {
    matchedQueries.delete(query);
  }
}

function createMediaQueryList(query: string): MediaQueryList {
  return {
    matches: matchedQueries.has(query),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  };
}

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  matchedQueries.clear();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => createMediaQueryList(query),
  });

  Element.prototype.getBoundingClientRect = () => WORKSPACE_RECT;
  Element.prototype.getClientRects = () => [WORKSPACE_RECT] as unknown as DOMRectList;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();

  const errors = consoleError.mock.calls.map((call) =>
    call.map((value) => String(value)).join(" "),
  );

  if (errors.length > 0) {
    throw new Error(`Unexpected console.error output:\n${errors.join("\n")}`);
  }
});
