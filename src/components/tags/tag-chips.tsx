import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export interface TagChip {
  name: string;
  slug: string;
  articleCount?: number;
}

interface TagChipsProps {
  tags: TagChip[];
  className?: string;
}

/** Linked tag badges, used on cards, article pages and the tag directory. */
export function TagChips({ tags, className }: TagChipsProps) {
  if (tags.length === 0) return null;

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {tags.map((tag) => (
        <Link key={tag.slug} href={`/tags/${tag.slug}`}>
          <Badge variant="secondary" className="cursor-pointer">
            {tag.name}
            {typeof tag.articleCount === "number" && (
              <span className="ml-1.5 text-[10px] opacity-70">
                {tag.articleCount}
              </span>
            )}
          </Badge>
        </Link>
      ))}
    </div>
  );
}
