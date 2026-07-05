export const REGEX_PATTERN_MAX = 1_000;
export const REGEX_INPUT_MAX = 10_000;

export function safeRegexTest(pattern: string, input: string): boolean {
  if (pattern.length > REGEX_PATTERN_MAX) return false;
  if (input.length > REGEX_INPUT_MAX) return false;

  let re: RegExp;
  try {
    re = new RegExp(pattern);
  } catch {
    return false;
  }
  return re.test(input);
}
