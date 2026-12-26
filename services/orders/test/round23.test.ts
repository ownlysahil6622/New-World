// Round 23 (decision 0018): group orders up to 20 with diet splits, servings coverage, breads about
// 2 per curry eater, quantity sanity, group allergies on every line. Totals still come from quotes.
// Run: npm test   (from the repo root)
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  GROUP_MAX,
  GROUP_SHARED_LABEL,
  OrdersError,
  createOrdersService,
  dinersFromSplit,
  type GroupAssignment,
  type GroupRequest,
  type OrdersErrorCode,
} from "../src/index.ts";

const T0 = Date.parse("2026-12-23T13:00:00.000Z"); // 18:30 IST
const NONVEG = "cus_demo2"; // non-veg, shellfish allergy, Koramangala
const ME = "cus_demo"; // veg, peanut allergy

const svc = () => createOrdersService({ now: () => T0, trackingSpeed: 10 });
function throwsCode(fn: () => unknown, code: OrdersErrorCode, msg?: RegExp) {
  assert.throws(
    fn,
    (e: unknown) => e instanceof OrdersError && e.code === code && (!msg || msg.test(e.message)),
    `expected ${code}${msg ? ` ${msg}` : ""}`,
  );
}
const L = (dishId: string, qty: number, forLabel: string): GroupAssignment => ({ dishId, qty, forLabel, checks: [] });

// Sarson Dhaba: dal makhani (veg dal), chicken curry (non-veg curry), butter naan (1 piece a portion).
const TEN: GroupRequest = { size: 10, diners: [], dietSplit: { veg: 3, non_veg: 7 } };
const tenLines = [
  L("dsh_sd-dal-makhani", 3, "3 veg"),
  L("dsh_sd-chicken-curry", 7, "7 non-veg"),
  L("dsh_sd-butter-naan", 20, GROUP_SHARED_LABEL),
];

describe("group size and diet split", () => {
  test("the limit is 20", () => {
    assert.equal(GROUP_MAX, 20);
  });

  test("dinner for 10, 3 are veg: diners come from the split, every group is fed, breads are right", () => {
    const r = svc().checkGroupOrder(NONVEG, tenLines, TEN);
    assert.equal(r.size, 10);
    assert.deepEqual(r.diners, [
      { label: "3 veg", count: 3, diet: "veg" },
      { label: "7 non-veg", count: 7, diet: "non_veg" },
    ]);
    assert.deepEqual(r.coverage, [
      { label: "3 veg", count: 3, need: "veg", ownServings: 3, sharedServings: 0, covered: true },
      { label: "7 non-veg", count: 7, ownServings: 7, sharedServings: 0, covered: true },
    ]);
    assert.deepEqual(r.breads, { curryEaters: 10, target: 20, pieces: 20 });
    assert.deepEqual(r.warnings, []);
    assert.ok(r.checks.some((c) => c.label === "Sized for 10"));
    assert.ok(r.checks.some((c) => c.label === "Veg — for the 3 veg diners"));
    assert.ok(r.checks.some((c) => c.label === "No shellfish — for everyone"));
  });

  test("checkGroupCart gives the same checks (old callers unchanged)", () => {
    const s = svc();
    assert.deepEqual(s.checkGroupCart(NONVEG, tenLines, TEN), s.checkGroupOrder(NONVEG, tenLines, TEN).checks);
  });

  test("dinersFromSplit labels every diet; Jain and vegan are veg too", () => {
    assert.deepEqual(dinersFromSplit({ veg: 2, non_veg: 3, egg: 1, jain: 2, vegan: 1 }), [
      { label: "2 veg", count: 2, diet: "veg" },
      { label: "3 non-veg", count: 3, diet: "non_veg" },
      { label: "1 egg", count: 1, diet: "egg" },
      { label: "2 Jain", count: 2, diet: "veg", jain: true },
      { label: "1 vegan", count: 1, diet: "veg", vegan: true },
    ]);
  });

  test("bad sizes and bad splits are bad_request", () => {
    const s = svc();
    throwsCode(() => s.checkGroupOrder(NONVEG, tenLines, { size: 21, diners: [], dietSplit: { veg: 3, non_veg: 18 } }), "bad_request", /2 to 20/);
    throwsCode(() => s.checkGroupOrder(NONVEG, tenLines, { size: 10, diners: [], dietSplit: { veg: 3, non_veg: 6 } }), "bad_request", /adds up to 9/);
    throwsCode(() => s.checkGroupOrder(NONVEG, tenLines, { size: 10, diners: [], dietSplit: { veg: 3, keto: 7 } as never }), "bad_request", /Unknown diet/);
    throwsCode(() => s.checkGroupOrder(NONVEG, tenLines, { size: 10, diners: [], dietSplit: { veg: -1, non_veg: 11 } }), "bad_request");
    throwsCode(() => s.checkGroupOrder(NONVEG, tenLines, { size: 10, diners: [] }), "bad_request", /who is eating/);
  });

  test("diners and a split must agree; agreeing diners keep their own labels", () => {
    const s = svc();
    const diners = [{ label: "veggies", count: 3, diet: "veg" as const }, { label: "rest", count: 7 }];
    const lines = [L("dsh_sd-dal-makhani", 3, "veggies"), L("dsh_sd-chicken-curry", 7, "rest"), L("dsh_sd-butter-naan", 20, GROUP_SHARED_LABEL)];
    assert.equal(s.checkGroupOrder(NONVEG, lines, { size: 10, diners, dietSplit: { veg: 3, non_veg: 7 } }).diners[0]!.label, "veggies");
    throwsCode(() => s.checkGroupOrder(NONVEG, lines, { size: 10, diners, dietSplit: { veg: 4, non_veg: 6 } }), "bad_request", /diet split says 4/);
  });

  test("a table of 20 works", () => {
    const r = svc().checkGroupOrder(
      NONVEG,
      [
        L("dsh_sd-dal-makhani", 8, "8 veg"),
        L("dsh_sd-chicken-curry", 12, "12 non-veg"),
        L("dsh_sd-butter-naan", 20, GROUP_SHARED_LABEL),
        L("dsh_sd-tandoori-roti", 20, GROUP_SHARED_LABEL),
      ],
      { size: 20, diners: [], dietSplit: { veg: 8, non_veg: 12 } },
    );
    assert.deepEqual(r.breads, { curryEaters: 20, target: 40, pieces: 40 });
    assert.ok(r.coverage.every((c) => c.covered));
  });
});

describe("servings per diet group", () => {
  test("too few veg servings is refused, and says so plainly", () => {
    const lines = [L("dsh_sd-dal-makhani", 2, "3 veg"), tenLines[1]!, tenLines[2]!];
    throwsCode(() => svc().checkGroupOrder(NONVEG, lines, TEN), "bad_request", /2 servings for the 3 veg diners, who need 3/);
  });

  test("a shared veg main fills the gap; a non-veg main for the veg group never counts", () => {
    const s = svc();
    const r = s.checkGroupOrder(NONVEG, [L("dsh_sd-dal-makhani", 2, "3 veg"), tenLines[1]!, tenLines[2]!, L("dsh_sd-kadai-paneer", 1, GROUP_SHARED_LABEL)], TEN);
    assert.deepEqual(r.coverage[0], { label: "3 veg", count: 3, need: "veg", ownServings: 2, sharedServings: 1, covered: true });
    throwsCode(() => s.checkGroupOrder(NONVEG, [L("dsh_sd-chicken-curry", 1, "3 veg"), ...tenLines], TEN), "bad_request", /not veg/);
  });

  test("serves counts: a dinner-for-two combo feeds 2", () => {
    const r = svc().checkGroupOrder(
      NONVEG,
      [L("dsh_sd-dinner-two", 2, "4 veg"), L("dsh_sd-chicken-curry", 2, "2 non-veg"), L("dsh_sd-butter-naan", 12, GROUP_SHARED_LABEL)],
      { size: 6, diners: [], dietSplit: { veg: 4, non_veg: 2 } },
    );
    assert.equal(r.coverage[0]!.ownServings, 4);
  });

  test("egg diners get veg or egg, never meat; Jain diners only Jain", () => {
    const s = svc();
    const g: GroupRequest = { size: 3, diners: [], dietSplit: { egg: 1, jain: 1, non_veg: 1 } };
    const ok = [L("dsh_sd-egg-dhaba-biryani", 1, "1 egg"), L("dsh_sd-jain-paneer-biryani", 1, "1 Jain"), L("dsh_sd-dhaba-chicken-biryani", 1, "1 non-veg")];
    const r = s.checkGroupOrder(NONVEG, ok, g);
    assert.ok(r.checks.some((c) => c.label === "Egg — for the egg diner"));
    assert.ok(r.checks.some((c) => c.label === "Jain — for the Jain diner"));
    throwsCode(() => s.checkGroupOrder(NONVEG, [L("dsh_sd-dhaba-chicken-biryani", 1, "1 egg"), ok[1]!, ok[2]!], g), "bad_request", /meat or fish/);
    throwsCode(() => s.checkGroupOrder(NONVEG, [ok[0]!, L("dsh_sd-veg-dhaba-biryani", 1, "1 Jain"), ok[2]!], g), "bad_request", /not marked Jain/);
  });

  test("a dessert-only order counts its own servings", () => {
    const r = svc().checkGroupOrder(NONVEG, [L("dsh_sh-r22-mango-rasgulla-500-g-box", 2, GROUP_SHARED_LABEL)], { size: 8, diners: [], dietSplit: { veg: 3, non_veg: 5 } });
    assert.ok(r.coverage.every((c) => c.covered));
    assert.equal(r.breads, undefined);
  });
});

describe("allergies: the customer's and the table's apply to every line", () => {
  test("a group allergy blocks a dish even for the diners who are not allergic", () => {
    const s = svc();
    const lines = [L("dsh_sd-dal-makhani", 3, "3 veg"), L("dsh_sd-butter-chicken", 7, "7 non-veg"), tenLines[2]!];
    assert.ok(s.checkGroupOrder(NONVEG, lines, TEN));
    throwsCode(() => s.checkGroupOrder(NONVEG, lines, { ...TEN, allergens: ["tree_nut"] }), "allergen_conflict", /someone at the table is allergic/);
  });

  test("a diner's allergy is a table allergy too, and shows in the check", () => {
    const s = svc();
    const diners = [{ label: "3 veg", count: 3, diet: "veg" as const }, { label: "7 non-veg", count: 7, diet: "non_veg" as const, allergens: ["mustard" as const] }];
    const r = s.checkGroupOrder(NONVEG, tenLines, { size: 10, diners });
    assert.ok(r.checks.some((c) => c.label === "No shellfish, mustard — for everyone"));
    // Sarson saag has mustard: refused even for the veg group.
    throwsCode(() => s.checkGroupOrder(NONVEG, [L("dsh_sd-sarson-saag", 3, "3 veg"), tenLines[1]!, tenLines[2]!], { size: 10, diners }), "allergen_conflict");
  });

  test("unknown allergens are bad_request; the customer's profile still applies", () => {
    const s = svc();
    throwsCode(() => s.checkGroupOrder(NONVEG, tenLines, { ...TEN, allergens: ["chocolate" as never] }), "bad_request");
    throwsCode(() => s.checkGroupOrder(ME, tenLines, TEN), "allergen_conflict"); // veg customer, chicken on the table
  });
});

describe("breads and quantities", () => {
  test("breads come from the portion: 2 Malabar parottas a portion", () => {
    const r = svc().checkGroupOrder(
      NONVEG,
      [L("dsh_kpz-vegetable-kurma", 1, "1 veg"), L("dsh_kpz-chicken-chettinad-curry", 1, "1 non-veg"), L("dsh_kpz-malabar-parotta", 2, GROUP_SHARED_LABEL)],
      { size: 2, diners: [], dietSplit: { veg: 1, non_veg: 1 } },
    );
    assert.deepEqual(r.breads, { curryEaters: 2, target: 4, pieces: 4 });
    assert.deepEqual(r.warnings, []);
  });

  test("too few or too many breads is a warning, not an error", () => {
    const s = svc();
    const short = s.checkGroupOrder(NONVEG, [tenLines[0]!, tenLines[1]!, L("dsh_sd-butter-naan", 6, GROUP_SHARED_LABEL)], TEN);
    assert.deepEqual(short.warnings.map((w) => w.code), ["bread_short"]);
    assert.match(short.warnings[0]!.message, /6 breads for 10 with curry; about 20/);
    const none = s.checkGroupOrder(NONVEG, [tenLines[0]!, tenLines[1]!], TEN);
    assert.equal(none.breads!.pieces, 0);
    assert.deepEqual(none.warnings.map((w) => w.code), ["bread_short"]);
    const over = s.checkGroupOrder(NONVEG, [tenLines[0]!, tenLines[1]!, L("dsh_sd-butter-naan", 20, GROUP_SHARED_LABEL), L("dsh_sd-tandoori-roti", 20, GROUP_SHARED_LABEL)], TEN);
    assert.deepEqual(over.warnings.map((w) => w.code), ["bread_over"]);
  });

  test("biryani with no curry needs no bread", () => {
    const r = svc().checkGroupOrder(NONVEG, [L("dsh_sd-veg-dhaba-biryani", 3, "3 veg"), L("dsh_sd-dhaba-chicken-biryani", 7, "7 non-veg")], TEN);
    assert.equal(r.breads, undefined);
    assert.deepEqual(r.warnings, []);
  });

  test("×10 of one single-serve dish is a warning", () => {
    const r = svc().checkGroupOrder(
      NONVEG,
      [L("dsh_sd-chicken-curry", 10, "10 non-veg"), L("dsh_sd-butter-naan", 20, GROUP_SHARED_LABEL)],
      { size: 10, diners: [], dietSplit: { non_veg: 10 } },
    );
    assert.deepEqual(r.warnings, [
      { code: "many_of_one", dishId: "dsh_sd-chicken-curry", message: "10 × Dhaba Chicken Curry for one table. A second dish would give people a choice." },
    ]);
  });

  test("beyond a normal order is an error: a line over 20, a dish over 40, servings over twice the table", () => {
    const s = svc();
    const g: GroupRequest = { size: 10, diners: [], dietSplit: { non_veg: 10 } };
    throwsCode(() => s.checkGroupOrder(NONVEG, [L("dsh_sd-chicken-curry", 10, "10 non-veg"), L("dsh_sd-butter-naan", 21, GROUP_SHARED_LABEL)], g), "bad_request", /20 at most/);
    throwsCode(
      () => s.checkGroupOrder(NONVEG, [L("dsh_sd-chicken-curry", 10, "10 non-veg"), ...[20, 20, 1].map((q) => L("dsh_sd-butter-naan", q, GROUP_SHARED_LABEL))], g),
      "bad_request",
      /41 × Butter Naan is more than a kitchen takes/,
    );
    throwsCode(
      () => s.checkGroupOrder(NONVEG, [L("dsh_sd-chicken-curry", 20, "10 non-veg"), L("dsh_sd-chicken-curry", 1, GROUP_SHARED_LABEL)], g),
      "bad_request",
      /feeds 21, more than twice a table of 10/,
    );
  });
});

describe("totals still come from the quote", () => {
  test("budget against the quote's grand total; a quote for other dishes fails", () => {
    const s = svc();
    const cart = s.buildCart(NONVEG, "rst_sarson-dhaba", [
      { dishId: "dsh_sd-dal-makhani", qty: 3 },
      { dishId: "dsh_sd-chicken-curry", qty: 7 },
      { dishId: "dsh_sd-butter-naan", qty: 20 },
    ]);
    const q = s.quote(cart.id);
    const total = q.bill.grandTotalPaise;
    const r = s.checkGroupOrder(NONVEG, tenLines, { ...TEN, budgetPaise: total }, q);
    assert.ok(r.checks.some((c) => c.kind === "budget" && c.label.includes("for 10")));
    throwsCode(() => s.checkGroupOrder(NONVEG, tenLines, { ...TEN, budgetPaise: total - 100 }, q), "bad_request", /over the/);
    throwsCode(() => s.checkGroupOrder(NONVEG, [tenLines[0]!, tenLines[1]!, L("dsh_sd-butter-naan", 19, GROUP_SHARED_LABEL)], TEN, q), "bad_request", /quote does not match/);
  });

  test("the result is a copy", () => {
    const s = svc();
    const a = s.checkGroupOrder(NONVEG, tenLines, TEN);
    a.diners[0]!.label = "changed";
    assert.equal(s.checkGroupOrder(NONVEG, tenLines, TEN).diners[0]!.label, "3 veg");
  });
});
