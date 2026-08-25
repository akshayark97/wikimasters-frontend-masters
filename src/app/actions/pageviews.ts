"use server";

import sendCelebrationEmail from "@/email/celebration-email";
import { incrementViews } from "@/lib/views";

const milestones = [10, 50, 100, 1000, 10000];

export async function incrementPageViews(articleId: number) {
  const views = await incrementViews(articleId);

  // The party was unreachable. The article still renders; it just shows no
  // count, and this view goes uncounted rather than taking the page down.
  if (views === null) return null;

  if (milestones.includes(views)) {
    // Not awaited: the reader should not wait on an email to see the article.
    sendCelebrationEmail(articleId, views);
  }

  return views;
}
