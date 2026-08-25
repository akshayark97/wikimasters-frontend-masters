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
- **Presence** — who else is viewing or editing an article, over a socket to
  the article's presence room. Arriving and leaving are the socket opening and
  closing, so the list moves as it happens; without a worker running the
  indicator just stays hidden.
- **Templates** — `/wiki/edit/new?template=<slug>` pre-fills the editor.
  Defined in `src/lib/templates.ts`; add one by appending to that array.
- **Live co-editing** — the title and body of a saved article are a shared
  [Yjs](https://yjs.dev) document, so two people editing at once merge instead
  of overwriting each other. The new-article page stays purely local.

### How co-editing works

Each editor opens a WebSocket to a [Cloudflare Durable Object](https://developers.cloudflare.com/durable-objects/)
— one object per article, one Yjs document per object — and the y-websocket
sync protocol runs over that socket. Edits land as fast as they are typed, and
reconnection and catching up after a gap are the provider's job.

Everything collaborative lives in one worker (`worker/`), with three object
classes behind a small router:

| Route | Object | What it is |
| --- | --- | --- |
| `wss://…/collab/article-<id>` | `CollabRoom` | the shared Yjs document |
| `wss://…/presence/article-<id>` | `PresenceRoom` | who is here |
| `…/views/article-<id>` | `ViewCounter` | the article's view count |

Running it locally needs two processes:

```bash
npm run dev          # the app, on :3000
npm run dev:collab   # the collaboration worker, on :8787
```

`wrangler dev` runs the objects locally and needs no Cloudflare account.

Worth knowing:

- **The worker is a separate origin**, so the Next.js session cookie never
  reaches it and it cannot ask Postgres who anyone is. Instead the app signs a
  short-lived ticket (`/api/collab/token`) after running the same authorization
  check editing uses, and the worker verifies the signature before accepting
  the socket — including that the ticket names the room it is being used on.
  Without that check a valid ticket for one article would open any article's
  document. `test/unit/collab-token.test.ts` pins this down.
- **Authorization happens in the router, not the objects**, so each object can
  assume its caller has been vouched for. The identity is passed on from the
  verified ticket, so a presence object never has to trust what a client said
  about who it is.
- **Rooms are seeded server-side**, by the worker calling back to
  `/api/collab/seed/[id]`. Letting the first client seed would mean two tabs
  arriving together each inserting the article text into their own copy, and
  Yjs would faithfully merge both — the article, twice. A Durable Object is a
  single instance, so there is no race to lose here.
- **The object is a session, not storage.** Postgres remains the durable copy;
  the document snapshots into the object's own storage so an evicted object
  comes back as it was. Unsaved work still needs someone to press Save. A
  snapshot larger than the 128 KiB storage limit is skipped, and that room
  re-seeds from the database next time.
- **A revert clears the room** (`clearRoom`), so the next editor re-seeds from
  the restored article rather than the text the revert undid.
- **With no worker configured** the editor still works — it stays local, the
  presence bar hides, and view counts read as null. `NEXT_PUBLIC_COLLAB_HOST`
  has no production default on purpose: it is baked into the browser bundle,
  and a localhost fallback would point every visitor at their own machine.
- **Binary frames arrive as Blobs** unless the server socket asks for
  ArrayBuffers. `new Uint8Array(blob)` yields an *empty* array rather than
  throwing, so the symptom is a decode error several layers away — hence the
  explicit `binaryType` and the narrow `toBytes` helper.
- **Neither the editor nor an article page goes network-idle** while open, so
  Playwright's `waitForLoadState("networkidle")` will hang on them — wait on a
  web assertion instead.

### Deploying the worker

The order matters: the worker seeds rooms by calling back into the app, so the
app has to be reachable first.

1. **Deploy the app**, and note its URL.
2. **Log in** — `npx wrangler login` (opens a browser).
3. **Give the worker its environment**:

   ```bash
   npx wrangler secret put COLLAB_SECRET   # same value the app uses
   # APP_URL is a plain var; set it in wrangler.jsonc under "vars", or:
   npx wrangler deploy --var APP_URL:https://your-app.vercel.app
   ```

4. **Deploy** — `npm run collab:deploy`. It prints the workers.dev host.
5. **Point the app at it** — set `NEXT_PUBLIC_COLLAB_HOST` to that host and
   redeploy the app.
6. **Seed the view counts** — counters live wherever the worker runs, so counts
   in a local `wrangler dev` do not follow the deploy:

   ```bash
   NEXT_PUBLIC_COLLAB_HOST=<deployed host> \
     npm run views:backfill -- --from-snapshot --apply
   ```

## Caching and counters

There is no Redis. The two things it held moved to whichever tool actually
fits them:

- **The article list** is cached by Next itself (`unstable_cache`, 60s, tagged
  `articles`). A hit costs nothing — no round-trip to anywhere — and writes
  drop it immediately with `revalidateTag` rather than waiting the window out.
- **View counts** live one per article in a `ViewCounter` Durable Object. This is the case
  a durable object is unambiguously good at: the object is single-threaded, so
  read-modify-write of a counter cannot race however many people open the
  article at once, and there is no compare-and-set dance to get that. Verified
  with 50 concurrent increments landing exactly 50 apart.

A count is decoration on an article, not part of it, so if the worker is
unreachable the page renders without a number rather than failing.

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
