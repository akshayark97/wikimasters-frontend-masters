"use client";

import { Sparkles } from "lucide-react";
import { useState } from "react";
import type { AssistantMode, AssistantResult } from "@/ai/assistant";
import { Button } from "@/components/ui/button";
import { diffLines, diffStat } from "@/lib/diff";

/**
 * Writing help from the local model, in the editor.
 *
 * A grammar pass is shown as a diff and applied only when the author says so;
 * suggestions are advice and are never applied at all. Nothing here can change
 * the article on its own.
 */

type State =
  | { status: "idle" }
  | { status: "working"; mode: AssistantMode }
  | { status: "error"; message: string }
  /** `basedOn` is the text that was sent, to detect edits made while waiting. */
  | { status: "done"; result: AssistantResult; basedOn: string };

export default function WritingAssistant({
  title,
  content,
  onApply,
}: {
  title: string;
  content: string;
  onApply: (next: string) => void;
}) {
  const [state, setState] = useState<State>({ status: "idle" });

  const run = async (mode: AssistantMode) => {
    setState({ status: "working", mode });
    const basedOn = content;

    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, title, content: basedOn }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        setState({
          status: "error",
          message: data?.error ?? "The assistant couldn't be reached.",
        });
        return;
      }

      setState({ status: "done", result: data as AssistantResult, basedOn });
    } catch {
      setState({
        status: "error",
        message: "The assistant couldn't be reached.",
      });
    }
  };

  const working = state.status === "working";

  // Narrow once, here, so the callbacks below close over a plain value rather
  // than re-narrowing the union inside JSX.
  const done = state.status === "done" ? state : null;
  const grammar = done?.result.mode === "grammar" ? done.result : null;
  const improve = done?.result.mode === "improve" ? done.result : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={working || !content.trim()}
          onClick={() => run("grammar")}
          className="cursor-pointer"
        >
          <Sparkles className="mr-2 h-4 w-4" />
          {working && state.mode === "grammar"
            ? "Checking…"
            : "Fix grammar & spelling"}
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={working || !content.trim()}
          onClick={() => run("improve")}
          className="cursor-pointer"
        >
          {working && state.mode === "improve"
            ? "Reading…"
            : "Suggest improvements"}
        </Button>

        <span className="text-xs text-muted-foreground">
          Runs on your local Ollama — nothing is sent anywhere.
        </span>
      </div>

      {state.status === "error" && (
        <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {state.message}
        </p>
      )}

      {grammar && done && (
        <GrammarReview
          original={done.basedOn}
          corrected={grammar.corrected}
          stale={content !== done.basedOn}
          onApply={() => {
            onApply(grammar.corrected);
            setState({ status: "idle" });
          }}
          onDismiss={() => setState({ status: "idle" })}
        />
      )}

      {improve && (
        <div className="rounded-md border p-4">
          <p className="mb-3 text-sm font-medium">Suggestions</p>
          <ul className="flex flex-col gap-3">
            {improve.suggestions.map((suggestion) => (
              <li key={suggestion.title}>
                <p className="text-sm font-medium">{suggestion.title}</p>
                {suggestion.detail && (
                  <p className="text-sm text-muted-foreground">
                    {suggestion.detail}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-3 cursor-pointer"
            onClick={() => setState({ status: "idle" })}
          >
            Dismiss
          </Button>
        </div>
      )}
    </div>
  );
}

/** The proposed rewrite, as a diff, so nothing is applied unseen. */
function GrammarReview({
  original,
  corrected,
  stale,
  onApply,
  onDismiss,
}: {
  original: string;
  corrected: string;
  stale: boolean;
  onApply: () => void;
  onDismiss: () => void;
}) {
  const lines = diffLines(original, corrected);
  const stat = diffStat(lines);
  const changed = lines.filter((line) => line.type !== "unchanged");

  if (changed.length === 0) {
    return (
      <div className="rounded-md border p-4">
        <p className="text-sm">Nothing to correct — it reads clean.</p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-2 cursor-pointer"
          onClick={onDismiss}
        >
          Dismiss
        </Button>
      </div>
    );
  }

  return (
    <div className="rounded-md border p-4">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">Proposed corrections</p>
        <p className="text-xs text-muted-foreground">
          <span className="text-emerald-600 dark:text-emerald-400">
            +{stat.added}
          </span>{" "}
          <span className="text-red-600 dark:text-red-400">
            −{stat.removed}
          </span>
        </p>
      </div>

      {stale && (
        // The article moved on while the model was thinking — someone else
        // editing, or the author kept typing. Applying now would undo that.
        <p className="mb-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-2 text-xs text-amber-700 dark:text-amber-400">
          The article changed while this was being checked. Applying it will
          replace those newer edits.
        </p>
      )}

      <pre className="max-h-80 overflow-auto rounded-md border bg-muted/30 p-3 text-xs leading-relaxed">
        <code>
          {lines.map((line, index) => (
            <span
              key={`${index}-${line.text}`}
              className={
                line.type === "added"
                  ? "block bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : line.type === "removed"
                    ? "block bg-red-500/10 text-red-700 dark:text-red-400"
                    : "block text-muted-foreground"
              }
            >
              {line.type === "added"
                ? "+ "
                : line.type === "removed"
                  ? "− "
                  : "  "}
              {line.text || " "}
            </span>
          ))}
        </code>
      </pre>

      <div className="mt-3 flex gap-2">
        <Button
          type="button"
          size="sm"
          onClick={onApply}
          className="cursor-pointer"
        >
          Apply corrections
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onDismiss}
          className="cursor-pointer"
        >
          Dismiss
        </Button>
      </div>
    </div>
  );
}
