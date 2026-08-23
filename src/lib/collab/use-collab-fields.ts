"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { fromBase64, toBase64 } from "./encoding";
import { CONTENT_FIELD, type CollabField, TITLE_FIELD } from "./fields";
import { adjustCursor, diffText } from "./text-diff";

/**
 * Binds the editor's title and content to a shared Yjs document.
 *
 * Drop-in for the two `useState` calls it replaces: pass `articleId: null` and
 * it is exactly local state, which is what the new-article page gets. Given an
 * id, the same setters additionally write into a CRDT that syncs with everyone
 * else editing that article.
 *
 * The loop is deliberately dumb — one POST every {@link POLL_MS}, carrying
 * whatever the server has not seen and receiving whatever this client has not
 * seen. Yjs makes that safe: merges commute, replays are no-ops, and every
 * request recomputes what to send from the server's last known state, so a
 * dropped or clobbered write comes back within a tick or two instead of
 * vanishing. Unsaved work lives in this document either way, so a spell
 * offline costs nothing but other people's company.
 */

export type CollabStatus = "off" | "connecting" | "live" | "offline";

/** Fast enough to feel shared, slow enough not to hammer Redis. */
const POLL_MS = 600;

/** Tags transactions this client caused, so its own echo is ignored. */
const LOCAL_ORIGIN = "local";

type SyncResponse = { update: string; sv: string; seeded: boolean };

type Snapshot = Record<CollabField, string>;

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
  const [status, setStatus] = useState<CollabStatus>(
    articleId === null ? "off" : "connecting",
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
    if (articleId === null) return;

    const doc = new Y.Doc();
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

    let running = true;
    let serverSv: Uint8Array | undefined;
    let first = true;

    const tick = async () => {
      // Nobody is looking; don't spend the request.
      if (document.visibilityState === "hidden") return;

      try {
        const pending = serverSv
          ? Y.encodeStateAsUpdate(doc, serverSv)
          : undefined;

        const response = await fetch(`/api/collab/${articleId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sv: toBase64(Y.encodeStateVector(doc)),
            update:
              pending && pending.length > 0 ? toBase64(pending) : undefined,
          }),
        });

        if (!response.ok) {
          if (running) setStatus("offline");
          return;
        }

        const data: SyncResponse = await response.json();
        if (!running) return;

        const before: Snapshot = { ...textRef.current };
        Y.applyUpdate(doc, fromBase64(data.update));
        serverSv = fromBase64(data.sv);

        if (first) {
          first = false;
          // Anything typed before the room answered is still only in React
          // state, and applying the room's text just overwrote it. Replay it —
          // but only into a room seeded from the same saved article. Against a
          // room someone else has already edited, their text is the truth.
          if (data.seeded) {
            for (const field of [TITLE_FIELD, CONTENT_FIELD] as const) {
              if (before[field] !== textRef.current[field]) {
                setField(field, before[field]);
              }
            }
          }
        }

        setStatus("live");
      } catch {
        // Offline, or the tab is being torn down. The document is still in
        // memory and unsaved work is intact; the next tick tries again.
        if (running) setStatus("offline");
      }
    };

    tick();
    const timer = setInterval(tick, POLL_MS);

    return () => {
      running = false;
      clearInterval(timer);
      for (const stop of unobserve) stop();
      docRef.current = null;
      doc.destroy();
    };
  }, [articleId, applyRemote, setField]);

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
