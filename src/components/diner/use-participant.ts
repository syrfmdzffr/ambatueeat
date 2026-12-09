"use client";
// Which participant this browser is in a table session. The id is remembered per session in
// localStorage, and is only trusted while the session's participant list still contains it.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { SessionView } from "@/data/store";
import { useStore } from "@/data/store-provider";
import type { Participant } from "@/domain/types";

export const PARTICIPANT_KEY = (sessionId: string) => `ambatueeat:participant:${sessionId}`;
/** The last name this browser joined with; prefills the join form next time. */
export const DINER_NAME_KEY = "ambatueeat:diner-name";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: the participant is kept in memory for this visit only.
  }
}

/** The name to prefill the join form with ("" when none). */
export function rememberedDinerName(): string {
  return read(DINER_NAME_KEY) ?? "";
}

export function useParticipant(
  sessionId: string | null,
  view: SessionView | null,
): { me: Participant | null; join(name: string): Promise<Participant> } {
  const store = useStore();
  // Joined in this visit; covers storage being unavailable and the moment before `view` catches up.
  const [joined, setJoined] = useState<Participant | null>(null);

  const viewForSession = sessionId !== null && view !== null && view.session.id === sessionId ? view : null;

  const me = useMemo(() => {
    if (!viewForSession || sessionId === null) return null;
    const id = joined?.sessionId === sessionId ? joined.id : read(PARTICIPANT_KEY(sessionId));
    if (!id) return null;
    const found = viewForSession.participants.find((p) => p.id === id);
    if (found) return found;
    return joined?.id === id ? joined : null;
  }, [viewForSession, sessionId, joined]);

  // A remembered id the session does not know (session ended, demo reset, other device's data)
  // is forgotten, so the diner is asked to join again instead of every write failing.
  useEffect(() => {
    if (!viewForSession || sessionId === null || me) return;
    const id = read(PARTICIPANT_KEY(sessionId));
    if (id && !viewForSession.participants.some((p) => p.id === id)) write(PARTICIPANT_KEY(sessionId), null);
  }, [viewForSession, sessionId, me]);

  const join = useCallback(
    async (name: string) => {
      if (sessionId === null) throw new Error("join() needs a session");
      const p = await store.joinSession(sessionId, name);
      write(PARTICIPANT_KEY(sessionId), p.id);
      write(DINER_NAME_KEY, p.displayName);
      setJoined(p);
      return p;
    },
    [store, sessionId],
  );

  return { me, join };
}
