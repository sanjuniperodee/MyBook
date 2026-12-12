"use client";

import type { ReactNode } from "react";
import { MessagesContext } from "../context";
import { kyClient } from "../messages/ky/client";

/** Словарь страницы на языке «ky»: свой чанк, грузится только на страницах этого языка. */
export default function KyDictionary({ children }: { children: ReactNode }) {
  return <MessagesContext.Provider value={kyClient}>{children}</MessagesContext.Provider>;
}
