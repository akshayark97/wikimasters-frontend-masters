import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { ARTICLE_TEMPLATES } from "@/lib/templates";

/**
 * Shown above the editor when starting a new article. Each option is a plain
 * link back to this page with ?template=, so the editor itself stays
 * uncontrolled and needs no extra state.
 */
export default function TemplatePicker({ active }: { active?: string }) {
  return (
    <section className="mx-auto mb-6 max-w-4xl px-4">
      <h2 className="mb-1 text-sm font-medium">Start from a template</h2>
      <p className="mb-3 text-xs text-muted-foreground">
        Optional — picking one replaces whatever is in the editor.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {ARTICLE_TEMPLATES.map((template) => (
          <Link
            key={template.slug}
            href={`/wiki/edit/new?template=${template.slug}`}
            aria-current={active === template.slug ? "true" : undefined}
          >
            <Card
              className={
                active === template.slug ? "border-primary" : undefined
              }
            >
              <CardContent className="p-4">
                <p className="text-sm font-medium">{template.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {template.description}
                </p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      {active && (
        <Link
          href="/wiki/edit/new"
          className="mt-3 inline-block text-xs text-muted-foreground underline"
        >
          Start blank instead
        </Link>
      )}
    </section>
  );
}
