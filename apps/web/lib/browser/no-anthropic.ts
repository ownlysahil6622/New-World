// Static build only (next.config.ts aliases @anthropic-ai/sdk here): the browser bundle never
// talks to Claude, so it ships no SDK and no key. The agent runs in rules mode.
export default class Anthropic {
  constructor() {
    throw new Error("Claude mode is server-only; the static build runs the rules agent.");
  }
}
