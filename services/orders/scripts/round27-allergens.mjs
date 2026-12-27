// Round 27 review (Steve: "tighten only, conservative wins on sample data"). One-off, idempotent edit of
// seed/restaurants.json:
//  - Thai / South-East Asian paste dishes and kimchi usually carry fish sauce and shrimp paste (salted shrimp
//    in kimchi): they list fish and shellfish, are non-veg, and no longer claim a vegan paste.
//  - Batter-fried chicken lists egg; Handvo lists dairy; Chicken Tikka Sandwich lists dairy; a waffle cone
//    lists egg (no "eggless cone" claims).
// Run: node services/orders/scripts/round27-allergens.mjs   (then npm test)
import { readFileSync, writeFileSync } from "node:fs";

const FILE = new URL("../seed/restaurants.json", import.meta.url);
const seed = JSON.parse(readFileSync(FILE, "utf8"));
const ORDER = ["gluten", "dairy", "egg", "peanut", "tree_nut", "soy", "sesame", "mustard", "fish", "shellfish"];

const KIMCHI = " The kimchi has fish sauce and salted shrimp.";
const PASTE = " The paste has shrimp paste and fish sauce.";
const SAUCE = " With fish sauce and dried shrimp.";
const SAMBAL = " The sambal has shrimp paste and fish sauce.";
// id -> [new name or undefined, [description replacements], sentence added, allergens added (default fish + shellfish)]
const PASTE_DISHES = {
  "dsh_ll-green-curry-veg": ["Thai Green Curry (Tofu)", [[" Vegetarian curry paste.", ""]], PASTE],
  "dsh_ll-pad-thai-veg": ["Pad Thai (Tofu)", [], SAUCE],
  "dsh_ll-tom-yum-veg": ["Tom Yum Soup (Mushroom)", [], PASTE],
  "dsh_ll-papaya-salad": ["Som Tam", [], SAUCE],
  "dsh_spc-vegan-kimchi-small-jar": ["Napa Kimchi (Small Jar)", [[" Fully vegetarian.", ""]], KIMCHI],
  "dsh_spc-chicken-bulgogi-burger": [undefined, [["vegan kimchi slaw", "kimchi slaw"]], KIMCHI],
  "dsh_spc-pork-bulgogi-burger": [undefined, [["vegan kimchi", "kimchi"]], KIMCHI],
  "dsh_spc-kimchi-egg-burger": [undefined, [["vegan kimchi", "kimchi"]], KIMCHI],
  "dsh_spc-tofu-bulgogi-burger": [undefined, [["vegan kimchi slaw", "kimchi slaw"], [" Vegan.", ""]], KIMCHI],
  "dsh_hlb-green-papaya-salad": [undefined, [], SAUCE],
  "dsh_hsb-kimchi-fried-rice": [undefined, [["vegan kimchi", "kimchi"]], KIMCHI],
  "dsh_hsb-kimchi-pancake": [undefined, [["vegan kimchi", "kimchi"]], KIMCHI],
  "dsh_hsb-house-vegan-kimchi": ["House Kimchi", [[" Vegan.", ""]], KIMCHI],
  "dsh_bks-thai-green-curry-vegetable": [undefined, [["house vegan green curry paste", "house green curry paste"]], PASTE],
  "dsh_bks-thai-red-curry-vegetable": [undefined, [["vegan red curry paste", "red curry paste"]], PASTE],
  "dsh_bks-panang-curry-tofu": [undefined, [[" Vegan.", ""]], PASTE],
  "dsh_bks-pad-thai-tofu": [undefined, [[" Egg-free and vegan.", " Egg-free."]], SAUCE],
  "dsh_bks-som-tam-jay": ["Som Tam with Soy", [["Vegan raw papaya salad", "Raw papaya salad"]], SAUCE],
  "dsh_lvk-vegan-pad-thai": ["Tofu Pad Thai", [], SAUCE],
  "dsh_lvk-thai-red-curry-tofu-burger": [undefined, [], PASTE],
  "dsh_lvk-gochujang-cauliflower-burger": [undefined, [["vegan kimchi slaw", "kimchi slaw"]], KIMCHI],
  "dsh_xks-kimchi-cheese-kimbap": [undefined, [[" Our kimchi is vegan, salted with sea salt.", ""]], KIMCHI],
  "dsh_xks-kimchi-fried-rice": [undefined, [], KIMCHI],
  "dsh_xks-chicken-kimchi-fried-rice": [undefined, [], KIMCHI],
  "dsh_xks-kimchi-small": [undefined, [["vegan napa cabbage kimchi", "napa cabbage kimchi"]], KIMCHI],
  "dsh_xhw-veg-nasi-lemak": ["Tofu Nasi Lemak", [["a vegan chilli-tamarind sambal", "a chilli-tamarind sambal"]], SAMBAL],
  "dsh_bks-tom-kha-vegetable": [undefined, [[" Vegan.", ""]], " With fish sauce.", ["fish"]],
  "dsh_xhw-veg-mee-goreng": ["Tofu Mee Goreng", [], " The chilli paste has shrimp paste.", ["shellfish"]],
  "dsh_xhw-egg-mee-goreng": [undefined, [], " The chilli paste has shrimp paste.", ["shellfish"]],
  "dsh_xhw-chicken-mee-goreng": [undefined, [], " The chilli paste has shrimp paste.", ["shellfish"]],
  "dsh_xhw-veg-curry-laksa": ["Tofu Curry Laksa", [[" Vegan curry paste.", ""]], PASTE],
};
const ADD = {
  egg: [
    "dsh_sh-chicken-biryani-and-chicken-65-combo", "dsh_sh-chicken-65-biryani", "dsh_cg-r22-salt-and-pepper-chicken",
    "dsh_spc-gochujang-fried-chicken-burger", "dsh_spc-korean-cheese-chicken-burger", "dsh_snb-korean-fried-chicken-burger",
    "dsh_snb-mexican-chicken-burger", "dsh_hdb-chicken-donne-biryani-and-kebab-combo", "dsh_pvb-ambur-chicken-65-biryani",
    "dsh_pvb-ambur-chicken-biryani-and-chicken-65-combo", "dsh_ttk-chicken-fry-biryani", "dsh_wsk-dragon-chicken",
    "dsh_wsk-r22-salt-and-pepper-chicken", "dsh_hsb-korean-fried-chicken-yangnyeom", "dsh_hsb-soy-garlic-fried-chicken",
    "dsh_ggb-chicken-wings-buffalo", "dsh_mdh-chicken-65", "dsh_nmh-chicken-kabab-bengaluru-style", "dsh_hhk-devilled-chicken",
    "dsh_aml-chicken-555", "dsh_qam-chicken-65-andhra", "dsh_vmv-chicken-vada-burger", "dsh_xks-korean-fried-chicken-cup",
    "dsh_xks-soy-garlic-popcorn-chicken", "dsh_jfc-makhani-chicken-burger", "dsh_obh-chicken-65-biryani-mini-handi",
    "dsh_obh-chicken-65-starter", "dsh_bsk-r22-crispy-fried-chicken",
  ],
  dairy: ["dsh_frp-handvo", "dsh_mdh-chicken-tikka-sandwich"],
};

let changed = 0;
const seen = new Set();
for (const r of seed.restaurants) {
  for (const d of r.dishes) {
    const before = JSON.stringify(d);
    const add = (a) => { if (!d.allergens.includes(a)) d.allergens = ORDER.filter((x) => x === a || d.allergens.includes(x)); };
    const p = PASTE_DISHES[d.id];
    if (p) {
      seen.add(d.id);
      const [name, reps, sentence, adds = ["fish", "shellfish"]] = p;
      if (name) d.name = name;
      for (const [a, b] of reps) d.description = d.description.replace(a, b);
      if (!d.description.includes(sentence.trim())) d.description += sentence;
      if (d.description.length > 160) throw new Error(`${d.id}: description ${d.description.length} chars`);
      for (const a of adds) add(a);
      d.diet = "non_veg";
      if ("jain" in d) d.jain = false;
      d.tags = d.tags.filter((t) => t !== "vegan" && t !== "jain");
      if (d.photo?.alt) d.photo.alt = d.name;
    }
    for (const [a, ids] of Object.entries(ADD)) if (ids.includes(d.id)) (seen.add(d.id), add(a));
    // A waffle cone is made with egg: no "eggless" cone claims, and the dish is egg (not veg).
    if (/waffle cone/i.test(`${d.name} ${d.description}`) && d.course === "dessert") {
      seen.add(d.id);
      d.description = d.description.replace(/\ban eggless waffle cone/gi, "a waffle cone made with egg").replace(/eggless waffle cone/gi, "waffle cone made with egg").replace(/^Eggless (?=Hong Kong-style)/, "").replace(/Dairy-free and eggless, in/, "Dairy-free, in");
      if (/^Vegan /.test(d.name)) d.name = d.name.replace(/^Vegan /, "Dairy-free ");
      if (d.photo?.alt) d.photo.alt = d.name;
      add("egg");
      if (d.diet === "veg") d.diet = "egg";
      if ("jain" in d) d.jain = false;
      // A dairy-free frozen dessert in an egg cone is no longer vegan, but it is still dairy-free.
      if (d.tags.includes("vegan") && !d.allergens.includes("dairy")) d.tags = [...d.tags, "dairy-free"];
      d.tags = d.tags.filter((t) => t !== "vegan" && t !== "jain");
    }
    if (JSON.stringify(d) !== before) changed++;
  }
}
const missing = [...Object.keys(PASTE_DISHES), ...Object.values(ADD).flat()].filter((id) => !seen.has(id));
if (missing.length) throw new Error(`not in the seed: ${missing.join(", ")}`);
writeFileSync(FILE, JSON.stringify(seed, null, 2) + "\n");
console.log(`round27-allergens: ${changed} dishes changed`);
