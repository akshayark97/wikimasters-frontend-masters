import TemplatePicker from "@/components/templates/template-picker";
import WikiEditor from "@/components/wiki-editor";
import { getTemplate } from "@/lib/templates";
import { stackServerApp } from "@/stack/server";

interface NewArticlePageProps {
  searchParams: Promise<{ template?: string }>;
}

export default async function NewArticlePage({
  searchParams,
}: NewArticlePageProps) {
  await stackServerApp.getUser({ or: "redirect" });

  const { template: templateSlug } = await searchParams;
  const template = getTemplate(templateSlug);

  return (
    <>
      <TemplatePicker active={template?.slug} />
      <WikiEditor
        // Remount when the template changes so the editor picks up its content.
        key={template?.slug ?? "blank"}
        initialTitle={template?.title}
        initialContent={template?.content}
        isEditing={false}
      />
    </>
  );
}
