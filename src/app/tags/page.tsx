import type { Metadata } from "next";
import Link from "next/link";
import { TagChips } from "@/components/tags/tag-chips";
import { getAllTags } from "@/lib/data/tags";

export const metadata: Metadata = {
  title: "Tags | Wikimasters",
  description: "Browse Wikimasters articles by tag",
};

export default async function TagsPage() {
  const tags = await getAllTags();

  return (
    <main className="container mx-auto max-w-3xl px-4 py-10">
      <h1 className="mb-2 text-3xl font-bold">Tags</h1>
      <p className="mb-8 text-muted-foreground">
        Every tag in the wiki, most used first.
      </p>

      {tags.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center">
          <p className="font-medium">No tags yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Add tags while{" "}
            <Link
              href="/wiki/edit/new"
              className="text-blue-600 hover:underline"
            >
              writing an article
            </Link>{" "}
            and they will show up here.
          </p>
        </div>
      ) : (
        <TagChips tags={tags} />
      )}
    </main>
  );
}
