import { createContext } from "react";

import type {
  RuntimeActions,
  RuntimeController,
} from "./runtime-controller";

/**
 * Split contexts keep action-only components from subscribing to snapshots.
 * The provider is the only writer; hooks are the readers.
 */
export const RuntimeContext = createContext<RuntimeController | null>(null);
export const RuntimeActionsContext = createContext<RuntimeActions | null>(null);
