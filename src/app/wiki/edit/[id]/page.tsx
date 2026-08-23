import PresenceBar from "@/components/presence/presence-bar";
import WikiEditor from "@/components/wiki-editor";
import { getArticleById } from "@/lib/data/articles";
import { getTagsForArticle } from "@/lib/data/tags";
import { formatTagInput } from "@/lib/tags";
import { stackServerApp } from "@/stack/server";

interface EditArticlePageProps {
  params: Promise<{
    id: string;
  }>;
}

export default async function EditArticlePage({
  params,
}: EditArticlePageProps) {
  const { id } = await params;

  // Signing in is the only requirement to open the editor — anyone may improve
  // an article. What a save is actually allowed to do is decided server-side by
  // authorizeUserToEditArticle, which is where the rule belongs; a check here
  // could only ever be a convenience.
  await stackServerApp.getUser({ or: "redirect" });

  // The shared editing session seeds its document from the saved article, so
  // the form has to open on that same text — starting from the placeholder
  // below would mean the first sync visibly replaced whatever you were shown,
  // and could push the placeholder into everyone else's editor.
  const article = Number.isInteger(Number(id))
    ? await getArticleById(Number(id))
    : null;

  // Falls back to the original scaffold when there is no such article.
  const mockData =
    article ??
    (id !== "new"
      ? {
          title: `Sample Article ${id}`,
          content: `# Sample Article ${id}

This is some sample markdown content for article ${id}.

## Features
- **Bold text**
- *Italic text*
- [Links](https://example.com)

## Code Example
\`\`\`javascript
console.log("Hello from article ${id}");
\`\`\`

This would normally be fetched from your API.`,
        }
      : {});

  // Pre-fill the tag field with the tags the article already has.
  const existingTags = Number.isNaN(Number(id))
    ? []
    : await getTagsForArticle(Number(id));

  return (
    <>
      {!Number.isNaN(Number(id)) && (
        <div className="mx-auto max-w-4xl px-4 pb-2">
          <PresenceBar articleId={Number(id)} mode="editing" />
        </div>
      )}

      <WikiEditor
        initialTitle={mockData.title}
        initialContent={mockData.content}
        initialTags={formatTagInput(existingTags)}
        isEditing={true}
        articleId={id}
      />
    </>
  );
}
