"use client";

import { allows, type Role } from "auth-client";
import { createContext, type ReactNode, useContext } from "react";

export interface Visitor { id: string; guests: string[]; name: string; role: Role }
const Who = createContext<Visitor | null>(null);

export const WhoProvider = ({ who, children }: { who: Visitor | null; children: ReactNode }) => <Who.Provider value={who}>{children}</Who.Provider>;

/** Only hides what a person cannot use. The API decides by itself what they may do. */
export function useWho() {
  const who = useContext(Who);
  return { who, may: (needed: Role) => !!who && allows({ viaHub: false, ...who }, needed) };
}
