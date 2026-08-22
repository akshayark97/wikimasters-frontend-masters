import PresenceBar from "@/components/presence/presence-bar";
import WikiEditor from "@/components/wiki-editor";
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

  const user = await stackServerApp.getUser({ or: "redirect" });

  // we'll uncomment this later when the articles have real IDs
  if (user.id !== id) {
    stackServerApp.redirectToHome();
  }

  // In a real app, you would fetch the article data here
  // For now, we'll just show some mock data if it's not "new"
  const mockData =
    id !== "new"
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
      : {};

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
