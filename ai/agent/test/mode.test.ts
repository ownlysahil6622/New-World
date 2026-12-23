import { test } from "node:test";
import assert from "node:assert/strict";
import { agentMode } from "../src/index.ts";

test("falls back to rules without a key", () => {
  const saved = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  assert.equal(agentMode(), "rules");
  if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved;
});
