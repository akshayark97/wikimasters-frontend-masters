/**
 * Turning a textarea's before/after value into a single edit, and keeping the
 * caret where the typist left it when someone else's edit lands.
 *
 * A CRDT wants operations ("insert 3 chars at 42"), but a React `onChange`
 * hands you a whole new string. Recovering the operation is the job of
 * `diffText`: shared prefix, shared suffix, and whatever is left in between is
 * the change. That is exactly right for how people actually type — one caret,
 * one contiguous edit — and it degrades gracefully into a bigger replacement
 * for a paste or a select-all.
 *
 * Both are pure so they can be tested without a browser or a network.
 */

export type TextChange = {
  /** Where the change starts, in UTF-16 code units — Y.Text's own unit. */
  index: number;
  /** How many code units it removes. */
  remove: number;
  /** What it inserts in their place. */
  insert: string;
};

/** The single change turning `before` into `after`, or null if they match. */
export function diffText(before: string, after: string): TextChange | null {
  if (before === after) return null;

  const shortest = Math.min(before.length, after.length);

  let start = 0;
  while (start < shortest && before[start] === after[start]) start++;

  // Walk back from both ends, but never past the common prefix — otherwise
  // "aa" → "aaa" would count the same character as both prefix and suffix.
  let endBefore = before.length;
  let endAfter = after.length;
  while (
    endBefore > start &&
    endAfter > start &&
    before[endBefore - 1] === after[endAfter - 1]
  ) {
    endBefore--;
    endAfter--;
  }

  return {
    index: start,
    remove: endBefore - start,
    insert: after.slice(start, endAfter),
  };
}

/**
 * Where a caret at `cursor` ends up once `change` is applied.
 *
 * Without this, every remote keystroke would throw the local typist back to
 * wherever the browser decides to put the caret after a value swap — usually
 * the end of the field, which makes co-editing unusable.
 */
export function adjustCursor(cursor: number, change: TextChange): number {
  const end = change.index + change.remove;

  // Entirely before the change: untouched.
  if (cursor <= change.index) return cursor;

  // Entirely after it: shifted by however much the text grew or shrank.
  if (cursor >= end) return cursor + change.insert.length - change.remove;

  // Inside the replaced span, which no longer exists — land at its new end.
  return change.index + change.insert.length;
}
