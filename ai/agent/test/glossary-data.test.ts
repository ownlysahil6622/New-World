// Glossary data check (José's rules, decision 0011 §4). Owner: José. Data only; matching is tested in round15.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const d = JSON.parse(readFileSync(new URL("../src/knowledge/glossary.json", import.meta.url), "utf8")) as {
  version: number;
  entries: Array<{ key: string; aliases: string[]; kind: string; what: string; make?: string; health?: string; allergensUsually?: string[] }>;
  pairs: Array<{ a: string; b: string; diff: string }>;
};
const ALG = new Set(["gluten", "dairy", "egg", "peanut", "tree_nut", "soy", "sesame", "mustard", "fish", "shellfish"]);
const KINDS = new Set(["dish", "ingredient", "cuisine", "technique", "drink", "dessert"]);

test("glossary entries follow the rules", () => {
  const errs: string[] = [];
  const keys = new Set<string>();
  const aliasOwner = new Map<string, string>();
  assert.equal(d.version, 1);
  for (const e of d.entries) {
    if (keys.has(e.key)) errs.push("dup key " + e.key);
    keys.add(e.key);
    if (e.key !== e.key.toLowerCase()) errs.push("key case " + e.key);
    if (!KINDS.has(e.kind)) errs.push("kind " + e.key);
    if (!e.what || e.what.length > 220) errs.push(`what ${e.key}`);
    if (e.make && e.make.length > 260) errs.push(`make ${e.key}`);
    if (e.make && !["dish", "dessert", "drink"].includes(e.kind)) errs.push("make on non-dish " + e.key);
    if (e.make && e.make.split(/\.\s/).length > 4) errs.push("make steps " + e.key);
    if (e.health && e.health.length > 200) errs.push(`health ${e.key}`);
    if (e.health && /\bcure|diabet|medic|prevent|treat/i.test(e.health)) errs.push("health wording " + e.key);
    for (const a of e.allergensUsually ?? []) if (!ALG.has(a)) errs.push(`allergen ${e.key} ${a}`);
    for (const a of e.aliases) {
      if (a !== a.toLowerCase()) errs.push("alias case " + a);
      if (aliasOwner.has(a) && aliasOwner.get(a) !== e.key) errs.push(`alias "${a}" in ${aliasOwner.get(a)} and ${e.key}`);
      aliasOwner.set(a, e.key);
    }
  }
  for (const [a, k] of aliasOwner) if (keys.has(a) && a !== k) errs.push(`alias "${a}" of ${k} is another key`);
  const pk = new Set<string>();
  for (const p of d.pairs) {
    if (!keys.has(p.a)) errs.push("pair a " + p.a);
    if (!keys.has(p.b)) errs.push("pair b " + p.b);
    if (!p.diff || p.diff.length > 240) errs.push(`diff ${p.a}/${p.b}`);
    const id = [p.a, p.b].sort().join("|");
    if (pk.has(id)) errs.push("dup pair " + id);
    pk.add(id);
  }
  assert.deepEqual(errs, []);
  assert.ok(d.entries.length >= 150, `entries ${d.entries.length}`);
});
