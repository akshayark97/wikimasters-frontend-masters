"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { WebsocketProvider } from "y-websocket";
import * as Y from "yjs";
import { COLLAB_HOST, collabSocketOrigin } from "./config";
import { CONTENT_FIELD, type CollabField, TITLE_FIELD } from "./fields";
import { adjustCursor, diffText } from "./text-diff";
import { roomName } from "./token";

/**
 * Binds the editor's title and content to a shared Yjs document, over a
 * WebSocket to the article's Durable Object.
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

/** A ticket for the room. Empty when the session has gone, which the worker refuses. */
async function fetchTicket(articleId: number): Promise<string> {
  try {
    const response = await fetch("/api/collab/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ articleId }),
    });
    if (!response.ok) return "";
    const data = (await response.json()) as { token?: string };
    return data.token ?? "";
  } catch {
    return "";
  }
}

/**
 * How often the ticket in the provider's params is replaced.
 *
 * y-websocket rebuilds its URL from `params` on every connection attempt, so
 * keeping a fresh ticket there is what lets it reconnect on its own hours
 * later. Comfortably inside TOKEN_TTL_SECONDS, since a stale one would be
 * refused and the reconnect would fail silently.
 */
const TICKET_REFRESH_MS = 90_000;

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
  const collaborative = articleId !== null && COLLAB_HOST !== "";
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

    const doc = new Y.Doc();
    // Built disconnected: the first ticket has to be in hand before the socket
    // opens, or the worker refuses it.
    const provider = new WebsocketProvider(
      `${collabSocketOrigin()}/collab`,
      roomName(articleId),
      doc,
      { params: { token: "" }, connect: false },
    );

    let cancelled = false;
    const refreshTicket = async () => {
      const token = await fetchTicket(articleId);
      if (cancelled) return;
      provider.params.token = token;
    };

    void refreshTicket().then(() => {
      if (!cancelled) provider.connect();
    });
    const ticketTimer = setInterval(refreshTicket, TICKET_REFRESH_MS);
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
      cancelled = true;
      clearInterval(ticketTimer);
      provider.off("sync", onSync);
      provider.off("status", onStatus);
      for (const stop of unobserve) stop();
      docRef.current = null;
      provider.destroy();
      doc.destroy();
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
