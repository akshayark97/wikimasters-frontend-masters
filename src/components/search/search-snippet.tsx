import { splitHighlights } from "@/lib/search-markers";

/**
 * Renders a ts_headline snippet. Postgres marks matches with plain-text
 * delimiters rather than HTML, so we highlight them as React nodes instead of
 * injecting markup with dangerouslySetInnerHTML.
 */
export function SearchSnippet({ snippet }: { snippet: string }) {
  return (
    <p className="text-sm leading-6 text-muted-foreground">
      {splitHighlights(snippet).map((part, index) =>
        part.highlighted ? (
          <mark
            // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional and static
            key={index}
            className="rounded bg-yellow-100 px-0.5 font-medium text-foreground"
          >
            {part.text}
          </mark>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional and static
          <span key={index}>{part.text}</span>
        ),
      )}
    </p>
  );
}
