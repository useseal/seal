export const REGEX_PATTERN_MAX = 1_000;
export const REGEX_INPUT_MAX = 10_000;

interface Frame {
  hasRepeat: boolean;
}

function unboundedBraceEnd(pattern: string, start: number): number | undefined {
  const close = pattern.indexOf("}", start);
  if (close === -1) return undefined;
  const body = pattern.slice(start + 1, close);
  return /^\d+,$/.test(body) ? close : undefined;
}

/**
 * Rejects patterns whose star height exceeds 1 — an unbounded quantifier applied to
 * a group that already contains an unbounded quantifier (e.g. `(a+)+`, `(a*)*`). That
 * is the construct that backtracks catastrophically; Node's regex engine has no
 * execution timeout, so this static check is the guard against ReDoS on hostile input.
 */
export function hasNestedQuantifier(pattern: string): boolean {
  const stack: Frame[] = [{ hasRepeat: false }];
  let lastClosed: Frame | undefined;

  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];
    if (ch === "\\") {
      i += 1;
      lastClosed = undefined;
      continue;
    }
    if (ch === "[") {
      i += 1;
      while (i < pattern.length && pattern[i] !== "]") {
        if (pattern[i] === "\\") i += 1;
        i += 1;
      }
      lastClosed = undefined;
      continue;
    }
    if (ch === "(") {
      stack.push({ hasRepeat: false });
      lastClosed = undefined;
      continue;
    }
    if (ch === ")") {
      lastClosed = stack.pop();
      if (!lastClosed) return true;
      continue;
    }

    let unbounded = ch === "*" || ch === "+";
    let skipTo = i;
    if (ch === "{") {
      const end = unboundedBraceEnd(pattern, i);
      if (end !== undefined) {
        unbounded = true;
        skipTo = end;
      }
    }
    if (unbounded) {
      if (lastClosed?.hasRepeat) return true;
      const top = stack[stack.length - 1];
      if (top) top.hasRepeat = true;
      i = skipTo;
      lastClosed = undefined;
      continue;
    }
    lastClosed = undefined;
  }
  return false;
}

export function safeRegexTest(pattern: string, input: string): boolean {
  if (pattern.length > REGEX_PATTERN_MAX) return false;
  if (input.length > REGEX_INPUT_MAX) return false;
  if (hasNestedQuantifier(pattern)) return false;

  let re: RegExp;
  try {
    re = new RegExp(pattern);
  } catch {
    return false;
  }
  return re.test(input);
}
