// Round 34: the version label the test screen shows. One source (app/version.ts), a sha or "dev".
import { test } from "node:test";
import assert from "node:assert/strict";
import { APP_VERSION, versionLabel } from "../app/version.ts";

test("label carries the version and the short sha", () => {
  assert.equal(APP_VERSION, "37.0");
  assert.equal(versionLabel("a1b2c3d"), "Version 37.0 \u00b7 a1b2c3d");
});

test("missing or odd build id falls back to dev", () => {
  assert.equal(versionLabel(undefined), "Version 37.0 \u00b7 dev");
  assert.equal(versionLabel(""), "Version 37.0 \u00b7 dev");
  assert.equal(versionLabel("<script>"), "Version 37.0 \u00b7 dev");
});
