import { createContext, useContext } from "react";

export type OpenFileHandler = (path: string) => void;

export const OpenFileContext = createContext<OpenFileHandler | null>(null);

export function useOpenFile(): OpenFileHandler | null {
  return useContext(OpenFileContext);
}
