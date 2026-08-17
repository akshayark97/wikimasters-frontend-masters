import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export interface TagChip {
  id?: number;
  name: string;
  slug: string;
  articleCount?: number;
}

interface TagChipsProps {
  tags: TagChip[];
  /** Slug of the tag currently being filtered on, highlighted in the list. */
  activeSlug?: string | null;
  className?: string;
}

/** Linked tag badges, used on cards, article pages and the tag directory. */
export function TagChips({
  tags,
  activeSlug = null,
  className,
}: TagChipsProps) {
  if (tags.length === 0) return null;

  return (
    <ul className={cn("flex flex-wrap items-center gap-2", className)}>
      {tags.map((tag) => (
        <li key={tag.slug}>
          <Link href={`/tags/${tag.slug}`}>
            <Badge
              variant={tag.slug === activeSlug ? "default" : "secondary"}
              className="cursor-pointer"
            >
              {tag.name}
              {typeof tag.articleCount === "number" && (
                <span className="ml-1.5 text-[10px] opacity-70">
                  {tag.articleCount}
                </span>
              )}
            </Badge>
          </Link>
        </li>
      ))}
    </ul>
  );
}
