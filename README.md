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

Summaries and related-article embeddings both run against a local
[Ollama](https://ollama.com), configured in `src/ai/ollama.ts`:

```bash
ollama pull gemma3             # article summaries
ollama pull nomic-embed-text   # embeddings for related articles (768 dims)
npm run db:embed               # backfill embeddings for existing articles
```

New articles are summarized and embedded on save. Set `OLLAMA_URL` to point at
an Ollama running somewhere other than this machine.

Neither is required: wherever Ollama isn't reachable — a Vercel deployment, CI —
both degrade to `null`, so articles still save. They just get no summary, and
stay out of related-article results until `npm run db:embed` is run somewhere
that can reach Ollama.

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

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
