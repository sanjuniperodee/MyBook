"use client";

import type { ReactNode } from "react";
import { MessagesContext } from "../context";
import { trClient } from "../messages/tr/client";

/** Словарь страницы на языке «tr»: свой чанк, грузится только на страницах этого языка. */
export default function TrDictionary({ children }: { children: ReactNode }) {
  return <MessagesContext.Provider value={trClient}>{children}</MessagesContext.Provider>;
}
