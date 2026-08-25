import type { Metadata } from "next";
import { TagChips } from "@/components/tags/tag-chips";
import { getAllTags } from "@/lib/data/tags";

export const metadata: Metadata = {
  title: "Tags | Wikimasters",
};

export default async function TagsPage() {
  const tags = await getAllTags();

  return (
    <main className="max-w-2xl mx-auto mt-10 flex flex-col gap-4 px-4">
      <h1 className="text-3xl font-bold">Tags</h1>
      <p className="text-muted-foreground">
        Every tag in the wiki, most used first.
      </p>

      {tags.length === 0 ? (
        <p className="text-muted-foreground">
          No tags yet — add some while writing an article.
        </p>
      ) : (
        <TagChips tags={tags} />
      )}
    </main>
  );
}
