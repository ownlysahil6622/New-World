// Round 28: keep the promise line from repeating the reply line.
/** Round 28: true when the reply line already names every rule the promise line would repeat. */
export function promiseSaidIn(line: string, promise: string): boolean {
  const m = /^(?:It's|Both are|All \d+ are) (.+)\. Checked\.$/.exec(promise);
  if (!m) return false;
  const said = line.toLowerCase();
  return m[1]!.split(/, | and /).every((w) => said.includes(w.toLowerCase()));
}
