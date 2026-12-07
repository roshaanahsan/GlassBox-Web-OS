import { useEffect, useRef, type ReactNode } from "react";

import { RuntimeActionsContext, RuntimeContext } from "./context";
import type { RuntimeController } from "./runtime-controller";

export type RuntimeFactory = () => RuntimeController;

export interface KernelProviderProps {
  /**
   * Must be stable (a module-level function) and must return an unstarted
   * runtime. The provider creates it once and starts it in an effect.
   */
  createRuntime: RuntimeFactory;
  children: ReactNode;
}

let cachedFactory: RuntimeFactory | null = null;
let cachedRuntime: RuntimeController | null = null;

function getProviderRuntime(factory: RuntimeFactory): RuntimeController {
  if (cachedRuntime === null || cachedFactory !== factory) {
    cachedFactory = factory;
    cachedRuntime = factory();
  }

  return cachedRuntime;
}

/**
 * Owns the one app runtime. Creation happens during the first render but is
 * cached by factory identity, so StrictMode's double render returns the same
 * kernel and driver. The effect starts the clock after mount and stops it on
 * unmount; StrictMode's mount/cleanup/mount cycle is therefore safe.
 */
export function KernelProvider({
  createRuntime,
  children,
}: KernelProviderProps) {
  const factoryRef = useRef(createRuntime);
  const runtime = getProviderRuntime(factoryRef.current);

  useEffect(() => {
    runtime.start();
    return () => {
      runtime.stop();
    };
  }, [runtime]);

  return (
    <RuntimeContext.Provider value={runtime}>
      <RuntimeActionsContext.Provider value={runtime.actions}>
        {children}
      </RuntimeActionsContext.Provider>
    </RuntimeContext.Provider>
  );
}
