export type Hunk = { start: number; end: number; before: string; after: string };

type TokenRange = { a0: number; a1: number; b0: number; b1: number };

function tokenize(text: string): string[] {
  return text.match(/\s+|[\p{L}\p{N}\p{M}_]+|[^\s\p{L}\p{N}\p{M}_]/gu) ?? [];
}

/** Longest common subsequence over tokens, returned as the ranges where the two sides differ. */
function differences(a: string[], b: string[]): TokenRange[] {
  const width = b.length + 1;
  const lengths = new Uint16Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i * width + j] =
        a[i] === b[j]
          ? lengths[(i + 1) * width + j + 1]! + 1
          : Math.max(lengths[(i + 1) * width + j]!, lengths[i * width + j + 1]!);
    }
  }
  const ranges: TokenRange[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    const range = { a0: i, a1: i, b0: j, b1: j };
    while ((i < a.length || j < b.length) && !(i < a.length && j < b.length && a[i] === b[j])) {
      if (j >= b.length || (i < a.length && lengths[(i + 1) * width + j]! >= lengths[i * width + j + 1]!)) i++;
      else j++;
    }
    range.a1 = i;
    range.b1 = j;
    ranges.push(range);
  }
  return ranges;
}

const isWordSwap = (range: TokenRange) => range.a1 - range.a0 === 1 && range.b1 - range.b0 === 1;

/** Joins a rewritten phrase into one change, but keeps two neighbouring single-word fixes apart. */
function joinPhrases(ranges: TokenRange[], a: string[]): TokenRange[] {
  const joined: TokenRange[] = [];
  for (const range of ranges) {
    const last = joined.at(-1);
    const onlySpaceBetween = last && a.slice(last.a1, range.a0).every((token) => token.trim() === "");
    if (last && onlySpaceBetween && !(isWordSwap(last) && isWordSwap(range))) {
      last.a1 = range.a1;
      last.b1 = range.b1;
    } else {
      joined.push({ ...range });
    }
  }
  return joined;
}

export function wordDiff(source: string, target: string): Hunk[] {
  const a = tokenize(source);
  const b = tokenize(target);
  const offsets = [0];
  for (const token of a) offsets.push(offsets.at(-1)! + token.length);
  return joinPhrases(differences(a, b), a).map(({ a0, a1, b0, b1 }) => ({
    start: offsets[a0]!,
    end: offsets[a1]!,
    before: a.slice(a0, a1).join(""),
    after: b.slice(b0, b1).join(""),
  }));
}
