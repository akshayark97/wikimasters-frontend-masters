/**
 * Names of the Y.Text fields inside an article's shared document.
 *
 * Their own module because both the browser and the server need them, and the
 * server side of collaboration (src/lib/collab/room.ts) reaches for the
 * database — importing that from a client component would drag Postgres into
 * the browser bundle.
 *
 * These deliberately match the `name` attributes on the editor's inputs. The
 * caret-preserving binding uses `document.activeElement.name` to tell which
 * field is focused, so renaming one means renaming the other.
 */

export const TITLE_FIELD = "title";
export const CONTENT_FIELD = "content";

export type CollabField = typeof TITLE_FIELD | typeof CONTENT_FIELD;
