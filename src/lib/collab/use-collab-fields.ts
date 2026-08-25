"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import YPartyKitProvider from "y-partykit/provider";
import type * as Y from "yjs";
import { PARTYKIT_HOST } from "./config";
import { CONTENT_FIELD, type CollabField, TITLE_FIELD } from "./fields";
import { adjustCursor, diffText } from "./text-diff";
import { roomName } from "./token";

/**
 * Binds the editor's title and content to a shared Yjs document, over a
 * WebSocket to the article's PartyKit room.
 *
 * Drop-in for the two `useState` calls it replaces: pass `articleId: null` and
 * it is exactly local state, which is what the new-article page gets. Given an
 * id, the same setters additionally write into a CRDT that every other editor
 * of that article is holding too.
 *
 * The socket carries the Yjs sync protocol, so an edit reaches the room as
 * soon as it is typed and comes back to everyone else in the same tick.
 * Reconnection, backoff, and catching up after a gap are the provider's job;
 * unsaved work lives in the local document throughout, so a spell offline
 * costs nothing but other people's company.
 */

export type CollabStatus = "off" | "connecting" | "live" | "offline";

/** Tags transactions this client caused, so its own echo is ignored. */
const LOCAL_ORIGIN = "local";

type Snapshot = Record<CollabField, string>;

/**
 * A ticket for the room, fetched fresh on every (re)connection.
 *
 * Deliberately a function rather than a value: tokens are short-lived, and a
 * provider that reconnects an hour later must not present the one it was built
 * with. Returning no token lets the connection be refused, which is the right
 * outcome when the session has gone.
 */
async function collabParams(articleId: number): Promise<{ token: string }> {
  try {
    const response = await fetch("/api/collab/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ articleId }),
    });
    if (!response.ok) return { token: "" };
    const data = (await response.json()) as { token?: string };
    return { token: data.token ?? "" };
  } catch {
    return { token: "" };
  }
}

export function useCollabFields({
  articleId,
  initialTitle,
  initialContent,
}: {
  /** Article being co-edited, or null to keep everything local. */
  articleId: number | null;
  initialTitle: string;
  initialContent: string;
}) {
  const [title, setTitleState] = useState(initialTitle);
  const [content, setContentState] = useState(initialContent);
  // No host configured means no party to reach: the editor is local state and
  // says so, the same as the new-article page.
  const collaborative = articleId !== null && PARTYKIT_HOST !== "";
  const [status, setStatus] = useState<CollabStatus>(
    collaborative ? "connecting" : "off",
  );

  const docRef = useRef<Y.Doc | null>(null);

  // Mirrors what React state holds. The Yjs observer fires outside the render
  // cycle and needs the current text to diff against, which `useState` can't
  // give it without going stale.
  const textRef = useRef<Snapshot>({
    [TITLE_FIELD]: initialTitle,
    [CONTENT_FIELD]: initialContent,
  });

  const store = useCallback((field: CollabField, next: string) => {
    textRef.current[field] = next;
    if (field === TITLE_FIELD) setTitleState(next);
    else setContentState(next);
  }, []);

  /** A local edit: into React state, then into the shared document. */
  const setField = useCallback(
    (field: CollabField, next: string) => {
      const previous = textRef.current[field];
      store(field, next);

      const doc = docRef.current;
      if (!doc) return;

      const change = diffText(previous, next);
      if (!change) return;

      doc.transact(() => {
        const text = doc.getText(field);
        if (change.remove > 0) text.delete(change.index, change.remove);
        if (change.insert) text.insert(change.index, change.insert);
      }, LOCAL_ORIGIN);
    },
    [store],
  );

  /** Someone else's edit: into React state, keeping our caret where it was. */
  const applyRemote = useCallback(
    (field: CollabField, next: string) => {
      const change = diffText(textRef.current[field], next);
      if (!change) return;

      // Read the caret before React swaps the value, and work out where it
      // belongs afterwards. Without this every remote keystroke would fling
      // the local typist to the end of the field.
      const active = document.activeElement;
      const focused =
        (active instanceof HTMLTextAreaElement ||
          active instanceof HTMLInputElement) &&
        active.name === field
          ? active
          : null;
      const caret = focused
        ? {
            element: focused,
            start: adjustCursor(focused.selectionStart ?? 0, change),
            end: adjustCursor(focused.selectionEnd ?? 0, change),
          }
        : null;

      store(field, next);

      if (caret) {
        // After React has committed the new value, not before.
        requestAnimationFrame(() => {
          if (document.activeElement === caret.element) {
            caret.element.setSelectionRange(caret.start, caret.end);
          }
        });
      }
    },
    [store],
  );

  useEffect(() => {
    if (!collaborative || articleId === null) return;

    const provider = new YPartyKitProvider(
      PARTYKIT_HOST,
      roomName(articleId),
      undefined,
      { params: () => collabParams(articleId) },
    );
    const doc = provider.doc;
    docRef.current = doc;

    const observe = (field: CollabField) => {
      const text = doc.getText(field);
      const handler = (_event: Y.YTextEvent, transaction: Y.Transaction) => {
        // Our own edits are already in React state.
        if (transaction.origin === LOCAL_ORIGIN) return;
        applyRemote(field, text.toString());
      };
      text.observe(handler);
      return () => text.unobserve(handler);
    };
    const unobserve = [observe(TITLE_FIELD), observe(CONTENT_FIELD)];

    // Anything typed before the room answered is only in React state, and the
    // room's own text is about to land on top of it. Replay it once the first
    // sync completes — but only into a room that had nothing, since against a
    // room someone else has already edited, their text is the truth.
    let replayed = false;
    const onSync = (isSynced: boolean) => {
      if (!isSynced || replayed) return;
      replayed = true;

      const roomWasEmpty =
        doc.getText(TITLE_FIELD).length === 0 &&
        doc.getText(CONTENT_FIELD).length === 0;

      if (roomWasEmpty) {
        for (const field of [TITLE_FIELD, CONTENT_FIELD] as const) {
          if (textRef.current[field]) setField(field, textRef.current[field]);
        }
      } else {
        for (const field of [TITLE_FIELD, CONTENT_FIELD] as const) {
          applyRemote(field, doc.getText(field).toString());
        }
      }
    };

    const onStatus = ({ status: next }: { status: string }) => {
      setStatus(next === "connected" ? "live" : "offline");
    };

    provider.on("sync", onSync);
    provider.on("status", onStatus);

    return () => {
      provider.off("sync", onSync);
      provider.off("status", onStatus);
      for (const stop of unobserve) stop();
      docRef.current = null;
      provider.destroy();
    };
  }, [articleId, collaborative, applyRemote, setField]);

  const setTitle = useCallback(
    (next: string) => setField(TITLE_FIELD, next),
    [setField],
  );
  const setContent = useCallback(
    (next: string) => setField(CONTENT_FIELD, next),
    [setField],
  );

  return { title, setTitle, content, setContent, status };
}
