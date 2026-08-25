/**
 * Minimal line diff for the revision history page. Pure, no dependencies.
 *
 * Classic LCS: build a table of common-suffix lengths, then walk it once,
 * emitting a removal whenever the left side advances alone and an addition
 * whenever the right side does.
 */

export type DiffLine = {
  type: "added" | "removed" | "unchanged";
  text: string;
};

function splitLines(value: string): string[] {
  // "".split("\n") is [""], which would diff as a phantom blank line.
  if (value === "") return [];
  // A trailing newline would otherwise show up as a spurious empty last line.
  return value.replace(/\n$/, "").split("\n");
}

export function diffLines(before: string, after: string): DiffLine[] {
  const a = splitLines(before);
  const b = splitLines(after);

  // lcs[i][j] = length of the longest common subsequence of a[i..] and b[j..]
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array(b.length + 1).fill(0),
  );

  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] =
        a[i] === b[j]
          ? lcs[i + 1][j + 1] + 1
          : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;

  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ type: "unchanged", text: a[i] });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      out.push({ type: "removed", text: a[i] });
      i++;
    } else {
      out.push({ type: "added", text: b[j] });
      j++;
    }
  }

  while (i < a.length) out.push({ type: "removed", text: a[i++] });
  while (j < b.length) out.push({ type: "added", text: b[j++] });

  return out;
}

/** Counts for the "+3 −1" summary shown next to each revision. */
export function diffStat(lines: DiffLine[]): {
  added: number;
  removed: number;
} {
  return {
    added: lines.filter((l) => l.type === "added").length,
    removed: lines.filter((l) => l.type === "removed").length,
  };
}
