This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Search & Discovery

Three features, all on Postgres — no external search service:

- **Full-text search** (`/search`) — a generated, weighted `tsvector` column on
  `articles` with a GIN index, queried with `websearch_to_tsquery`.
- **Tags** (`/tags`) — `tags` + `article_tags`, edited as a comma-separated
  field in the article editor.
- **Related articles** — pgvector embeddings with an HNSW cosine index, shown
  at the bottom of an article page.

Run `npm run db:migrate` to create the tables, columns and indexes.

### Local AI (no API key, no cost)

Summaries, related-article embeddings, and the writing assistant all run
against a local [Ollama](https://ollama.com), configured in `src/ai/ollama.ts`:

```bash
ollama pull gemma3             # article summaries and the writing assistant
ollama pull nomic-embed-text   # embeddings for related articles (768 dims)
npm run db:embed               # backfill embeddings for existing articles
```

New articles are summarized and embedded on save. Set `OLLAMA_URL` to point at
an Ollama running somewhere other than this machine, and
`OLLAMA_ASSISTANT_MODEL` to give the assistant a larger model than the
summariser — rewriting benefits from one more than summarising does.

Neither is required: wherever Ollama isn't reachable — a Vercel deployment, CI —
both degrade to `null`, so articles still save. They just get no summary, and
stay out of related-article results until `npm run db:embed` is run somewhere
that can reach Ollama.

## Content enhancement

- **Table of contents** — generated from the article's own markdown headings
  and shown above the body. Articles with fewer than two headings don't get
  one, so short pages look exactly as they did.
- **Writing assistant** — two passes over the draft from the editor, on the
  local model. No API key, no per-token cost, and nothing leaves the machine.

### What the assistant will and won't do

- **Fix grammar & spelling** rewrites the article and shows the result as a
  diff. Nothing is applied until you press Apply, and if the article changed
  while the model was thinking — you kept typing, or someone else edited it —
  the diff says so before you overwrite them.
- **Suggest improvements** returns advice and nothing else. It can't touch the
  article, so the model is never in a position to quietly reword you.

A small local model asked to correct an article will sometimes reply *about*
it instead ("Sure! I fixed two typos"), drop the markdown, or truncate a long
one — and applying any of those would destroy the page. So a proposed
correction is rejected unless it is a similar length, still contains most of
the original wording, and still has the same headings. When it's rejected, or
Ollama isn't running, the editor says so and changes nothing.

Both the contents and the assistant are extras: with no Ollama the assistant
reports it plainly, and the table of contents doesn't involve a model at all.

## Collaboration

- **Discussion** — a flat comment thread under each article. Anyone can read;
  signing in is needed to post, and you can delete your own comments.
- **Revision history** (`/wiki/[id]/history`) — every edit snapshots the
  previous version, shown as a line diff with a `+n −n` summary.
- **Presence** — who else is viewing or editing an article, from a Redis
  heartbeat polled every 5s. Needs the Upstash env vars; without them the
  indicator just stays hidden.
- **Templates** — `/wiki/edit/new?template=<slug>` pre-fills the editor.
  Defined in `src/lib/templates.ts`; add one by appending to that array.
- **Live co-editing** — the title and body of a saved article are a shared
  [Yjs](https://yjs.dev) document, so two people editing at once merge instead
  of overwriting each other. The new-article page stays purely local.

### How co-editing works

The whole merged document lives under one Redis key per article. Each editor
POSTs to `/api/collab/[id]` every 600ms, sending what the server has not seen
and receiving what it has not seen — the Yjs sync protocol over plain polling.
That buys convergence without a WebSocket server, a second deploy target, or a
third-party realtime service; the cost is that edits land in about half a
second rather than instantly.

Worth knowing:

- **The room is a session, not storage.** Postgres remains the durable copy;
  the Redis key expires an hour after the last activity. Unsaved work still
  needs someone to press Save, exactly as before.
- **Recovery takes two ticks.** If two servers write the key at the same
  instant one can lose, the author's own document still holds the edit and
  re-sends it within about a second. `test/unit/collab-room.test.ts` pins this
  down, along with convergence and the single-seed rule.
- **Anyone signed in can join**, because that is who may edit — see below.
- **The editor never goes network-idle** while it is open, so Playwright's
  `waitForLoadState("networkidle")` will hang on it — wait on a web assertion
  instead.

## Who can change what

Editing and deleting are asked separately, in `src/db/authz.ts`:

- **Editing an article is open to any signed-in user.** It's a wiki, and every
  save snapshots the previous version into `article_revisions`, so a bad edit
  is visible in the history and can be put back.
- **Deleting one stays with its author.** A delete cascades the article's
  comments and revisions with it and nothing brings them back, so it is not
  handed to passers-by along with the edit rights.

The article page asks both questions and shows the Delete button only to
whoever may actually use it. `test/unit/authz.test.ts` pins the two apart.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
