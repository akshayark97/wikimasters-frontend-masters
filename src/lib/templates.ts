/**
 * Starting points offered on the new-article page. Static on purpose — these
 * are editorial defaults, not user data, so they need no table and no CRUD.
 *
 * `/wiki/edit/new?template=<slug>` pre-fills the editor with one of these.
 */

export type ArticleTemplate = {
  slug: string;
  name: string;
  description: string;
  title: string;
  content: string;
};

export const ARTICLE_TEMPLATES: ArticleTemplate[] = [
  {
    slug: "how-to",
    name: "How-to guide",
    description: "Step-by-step instructions for a single task.",
    title: "How to ",
    content: `## What you'll need

-

## Steps

1.
2.
3.

## Troubleshooting

**Problem:**

**Fix:**
`,
  },
  {
    slug: "reference",
    name: "Reference",
    description: "Look-up material: options, fields, or an API surface.",
    title: "",
    content: `## Overview

## Options

| Name | Type | Default | Description |
| --- | --- | --- | --- |
|  |  |  |  |

## Examples

\`\`\`ts

\`\`\`

## See also

-
`,
  },
  {
    slug: "explainer",
    name: "Explainer",
    description: "Why something works the way it does.",
    title: "Understanding ",
    content: `## The short version

## Why it works this way

## A worked example

## Common misconceptions

-
`,
  },
  {
    slug: "decision-record",
    name: "Decision record",
    description: "Capture a decision, its context, and the trade-offs.",
    title: "Decision: ",
    content: `## Context

## Decision

## Alternatives considered

| Option | Why not |
| --- | --- |
|  |  |

## Consequences

-
`,
  },
];

export function getTemplate(slug: string | undefined): ArticleTemplate | null {
  if (!slug) return null;
  return ARTICLE_TEMPLATES.find((t) => t.slug === slug) ?? null;
}
