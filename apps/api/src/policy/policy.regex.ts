/**
 * Hardened regex matcher for policy conditions (PROJECT.md §7 — untrusted payloads).
 *
 * Threat model: the *pattern* comes from an org-authored policy (semi-trusted), the
 * *input* is untrusted agent payload. To bound ReDoS we cap both the pattern and the
 * input length and reject invalid patterns; a compile error or an over-length operand
 * makes the condition simply false (never throws, never hangs on huge inputs).
 *
 * NOTE: length caps bound linear blowup but do not make a catastrophically-backtracking
 * pattern immune on small inputs. Swapping `RegExp` for a linear-time engine (re2) is a
 * tracked follow-up; the caps are the v1 mitigation and keep evaluation well under the
 * §8 150 ms budget for realistic policies.
 */
export const REGEX_PATTERN_MAX = 1_000;
export const REGEX_INPUT_MAX = 10_000;

/** True iff `input` matches `pattern`; false on over-length operands or invalid patterns. */
export function safeRegexTest(pattern: string, input: string): boolean {
  if (pattern.length > REGEX_PATTERN_MAX) return false;
  if (input.length > REGEX_INPUT_MAX) return false;

  let re: RegExp;
  try {
    re = new RegExp(pattern);
  } catch {
    return false; // invalid pattern → condition false, never throws
  }
  return re.test(input);
}
