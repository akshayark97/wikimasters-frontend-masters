import { NextResponse } from "next/server";
import {
  type AssistantMode,
  MAX_ASSISTANT_INPUT,
  runAssistant,
} from "@/ai/assistant";
import { stackServerApp } from "@/stack/server";

/**
 * Writing assistant for the editor.
 *
 * A route handler rather than a server action, for the reason presence and
 * collaboration are: invoking an action re-renders the route's server
 * components, which on the edit page would reset the form under whoever is
 * typing.
 *
 * Signing in is the only gate. The model runs locally, so there is no spend to
 * protect — the check is just to keep the machine's CPU for people using the
 * wiki.
 */
export async function POST(request: Request) {
  const user = await stackServerApp.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { mode?: unknown; title?: unknown; content?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Bad body" }, { status: 400 });
  }

  const mode: AssistantMode | null =
    body.mode === "grammar" || body.mode === "improve" ? body.mode : null;
  if (!mode) {
    return NextResponse.json({ error: "Unknown mode" }, { status: 400 });
  }

  const content = typeof body.content === "string" ? body.content : "";
  const title = typeof body.title === "string" ? body.title : "";
  if (!content.trim()) {
    return NextResponse.json(
      { error: "There's nothing to look at yet." },
      { status: 400 },
    );
  }

  const result = await runAssistant(
    mode,
    title,
    content.slice(0, MAX_ASSISTANT_INPUT),
  );

  if (!result) {
    return NextResponse.json(
      {
        error:
          "The local model didn't come back with anything usable. Check Ollama is running (`ollama serve`) and the model is pulled (`ollama pull gemma3`).",
      },
      { status: 503 },
    );
  }

  return NextResponse.json(result);
}
