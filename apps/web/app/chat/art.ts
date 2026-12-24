// Which drawing a dish gets (pure, no React, so it can be tested over the whole menu).
// tiles.tsx turns an ArtChoice into SVG. The trust rule lives here, in one place:
//   - a veg dish never shows egg, meat or fish, whatever its name;
//   - an egg dish may show egg, never meat or fish;
//   - meat is drawn only for a non-veg dish, or (diet unknown) when the name plainly says so.

export type Family =
  | "biryani"
  | "south"
  | "tandoor"
  | "wok"
  | "italian"
  | "healthy"
  | "thali"
  | "chaat"
  | "cafe"
  | "sweet"
  | "neutral";

export type Diet = "veg" | "egg" | "non_veg";

// First match wins. Dish words come before restaurant cuisines.
const WORDS: Array<[Family, RegExp]> = [
  ["biryani", /biryani|pulao|mughlai|haleem|handi|korma|phirni/],
  ["chaat", /chaat|pani ?puri|golgappa|bhel|sev puri|vada pav|pav bhaji|street food|kachori|samosa/],
  ["sweet", /dessert|sweet|rasmalai|gulab|jamun|kheer|halwa|payasam|jalebi|rasgulla|barfi|ladoo|kulfi|brownie|cake/],
  ["cafe", /coffee|chai|tea|cafe|breakfast|continental|sandwich|toast|pancake|omelette|egg bhurji|croissant/],
  ["south", /dosa|idli|vada|uttapam|appam|sambar|rasam|pongal|bath|kerala|andhra|gongura|chettinad|coastal|mangalorean|seafood|fish|prawn|ghee roast|parotta|neer|south indian|meals/],
  ["wok", /noodle|hakka|manchurian|fried rice|chilli|schezwan|momo|thai|curry bowl|pad |pan-asian|chinese|indo-chinese|wok|dim sum|ramen/],
  ["italian", /pizza|pasta|garlic bread|italian|lasagne|risotto|margherita/],
  ["healthy", /salad|bowl|healthy|quinoa|smoothie|millet|sprout|\blight\b/],
  ["thali", /thali|gujarati|rajasthani|jain|dal baati|dhokla|khichdi|undhiyu/],
  ["tandoor", /tikka|kebab|kabab|tandoor|naan|kulcha|roti|dal makhani|butter|paneer|punjabi|north indian|seekh|chole|rajma|sigri/],
];

export function familyFor(...texts: Array<string | string[] | undefined>): Family {
  const hay = texts.flat().filter(Boolean).join(" ").toLowerCase();
  for (const [f, re] of WORDS) if (re.test(hay)) return f;
  return "neutral";
}

/** Callers pass `diet` when they have it; the older boolean `veg` still means "veg". */
export function dietOf(veg?: boolean, diet?: Diet): Diet | undefined {
  return diet ?? (veg ? "veg" : undefined);
}

/** Pieces in a curry: light (paneer), meat, dark meat, egg halves, or vegetables. */
export type Chunk = "paneer" | "meat" | "darkMeat" | "egg" | "veg";

export type ArtChoice =
  | { k: "pancakes" }
  | { k: "breakfast"; egg: boolean }
  | { k: "drink"; liquid: string; ice?: boolean; mint?: boolean; lime?: boolean; fizz?: boolean }
  | { k: "cup"; surface?: string; crema?: string }
  | { k: "cake"; top: string; front: string; side: string; layer?: string }
  | { k: "sweetBowl"; gravy: string }
  | { k: "soup"; gravy: string }
  | { k: "curry"; gravy: string; chunk?: Chunk }
  | { k: "rasmalai" }
  | { k: "sweet"; ball?: string; hi?: string; syrup?: string }
  | { k: "bread" }
  | { k: "fruit" }
  | { k: "salad" }
  | { k: "biryani"; top: "leg" | "egg" | "veg" }
  | { k: "pizza"; meat: boolean }
  | { k: "noodles"; strand?: string; sauce?: string }
  | { k: "rice"; style: "fried" | "plain" | "yellow" | "red" }
  | { k: "kebab"; meat: boolean; skewers: boolean }
  | { k: "fish" }
  | { k: "chaat" }
  | { k: "idli" }
  | { k: "dosa" }
  | { k: "thali" }
  | { k: "spread" };

/** What animal protein a drawing shows. The test holds every veg and egg dish to this. */
export function proteinsOf(c: ArtChoice): Array<"meat" | "fish" | "egg"> {
  switch (c.k) {
    case "breakfast":
      return c.egg ? ["egg"] : [];
    case "biryani":
      return c.top === "leg" ? ["meat"] : c.top === "egg" ? ["egg"] : [];
    case "curry":
      return c.chunk === "meat" || c.chunk === "darkMeat" ? ["meat"] : c.chunk === "egg" ? ["egg"] : [];
    case "kebab":
    case "pizza":
      return c.meat ? ["meat"] : [];
    case "fish":
      return ["fish"];
    default:
      return [];
  }
}

const MEAT = /chicken|mutton|lamb|beef|pork|pepperoni|keema|kheema|mughlai|non-veg|prawn|crab|meen|fish/;
const VEG_PIECE = /paneer|soya|chaap|dahi|veg|tofu|gobi|mushroom|aloo|kathal|jackfruit|potato|corn|baby ?corn/;
const EGG = /\begg|anda|omelette|benedict/;

type Ctx = {
  diet?: Diet;
  /** Meat may be drawn: a non-veg dish, or diet unknown and the name says meat. */
  meat: (n: string, unknownDefault?: boolean) => boolean;
  /** Egg may be drawn: not veg, and the name (or an egg diet) says egg. */
  egg: (n: string) => boolean;
};

function ctx(diet?: Diet): Ctx {
  return {
    diet,
    meat: (n, unknownDefault) => {
      if (diet === "veg" || diet === "egg") return false;
      if (VEG_PIECE.test(n) && !MEAT.test(n)) return false;
      if (diet === "non_veg") return true;
      return unknownDefault ?? MEAT.test(n);
    },
    egg: (n) => diet !== "veg" && (diet === "egg" || EGG.test(n)),
  };
}

/** A curry's pieces, in the trust order: egg dish -> egg halves, meat only when allowed, else paneer. */
function chunkFor(n: string, c: Ctx, unknownMeat?: boolean): Chunk {
  if (c.diet === "egg" || (c.diet !== "veg" && c.diet !== "non_veg" && EGG.test(n))) return "egg";
  return c.meat(n, unknownMeat) ? "meat" : "paneer";
}

const ORANGE = "#D9622B";
const FISH = /karimeen|bangude|anjal|pomfret|fish|seafood|coastal|mangalorean|fry\b/;

// Dish words, first match wins. Tested against the dish (or label) name only; when nothing matches,
// the tile's family picks the art. Order matters: "paneer tikka pizza" is a pizza, "egg biryani" a biryani.
const ART: Array<[RegExp, (n: string, c: Ctx) => ArtChoice | undefined]> = [
  [/pancake|waffle/, () => ({ k: "pancakes" })],
  [/cold brew|iced tea|thai iced/, (n) => ({ k: "drink", liquid: /cold brew/.test(n) ? "#5A3220" : "#E0782F", ice: true })],
  [/lassi|badam milk/, () => ({ k: "drink", liquid: "#FBF2DC" })],
  [/buttermilk|chaas/, () => ({ k: "drink", liquid: "#F1F2E6", mint: true })],
  [/lime|soda|sherbet|kokum|juice|mojito/, (n) => ({ k: "drink", liquid: /kokum/.test(n) ? "#8E2A5C" : "#DDEFB5", ice: true, lime: true, fizz: true })],
  [/smoothie|shake/, () => ({ k: "drink", liquid: "#E9C58C" })],
  [/\bcola\b/, () => ({ k: "drink", liquid: "#4A2516", ice: true, fizz: true })],
  [/coffee|cappuccino|\blatte\b|espresso|\bcafe\b/, () => ({ k: "cup" })],
  [/chai|\btea\b/, () => ({ k: "cup", surface: "#B98050", crema: "#D9A877" })],
  [/brownie/, () => ({ k: "cake", top: "#5A2E17", front: "#4A2512", side: "#3E1E0E" })],
  [/cheesecake/, () => ({ k: "cake", top: "#F4C24A", front: "#F7E4B5", side: "#EED7A0", layer: "#C9944E" })],
  [/tiramisu|\bcake|pastry/, () => ({ k: "cake", top: "#8A5A3A", front: "#F2E2C4", side: "#E7D2AE", layer: "#7A4A2A" })],
  [/tukda|double ka meetha/, () => ({ k: "cake", top: "#D88A3A", front: "#F0C77E", side: "#E2B266", layer: "#F6E3B4" })],
  [/kesari|halwa/, () => ({ k: "sweetBowl", gravy: "#F0922E" })],
  [/rasmalai|rasgulla|rosogolla/, () => ({ k: "rasmalai" })],
  [/payasam|kheer|phirni|shrikhand|basundi/, () => ({ k: "sweetBowl", gravy: "#F3E3BF" })],
  [/chia|sticky rice|pudding/, () => ({ k: "sweetBowl", gravy: "#F4B33C" })],
  [/oats|yoghurt|yogurt|granola/, () => ({ k: "sweetBowl", gravy: "#F1E8D6" })],
  [/kulfi|ice cream|gelato/, () => ({ k: "sweet", ball: "#F5E6C4", hi: "#FFF7E4", syrup: "#F2D28C" })],
  [/holige|bobbatlu|naan|roti|kulcha|paratha|parotta|phulka|bhature|chapati|garlic bread|rotti/, () => ({ k: "bread" })],
  [/fruit/, () => ({ k: "fruit" })],
  [/gulab|jamun|mysore pak|jalebi|barfi|ladoo|sweet|dessert/, () => ({ k: "sweet" })],
  [/biryani/, (n, c) => ({ k: "biryani", top: c.egg(n) ? "egg" : c.meat(n) ? "leg" : "veg" })],
  [/pizza|margherita|pepperoni/, (n, c) => ({ k: "pizza", meat: c.meat(n) })],
  [/penne|pasta|alfredo|arrabbiata|spaghetti|lasagne/, () => ({ k: "noodles", strand: "#F2D58E", sauce: "#C9402B" })],
  [/noodle|hakka|pad thai|soba|ramen|chow ?mein/, () => ({ k: "noodles" })],
  [/fried rice|pulao/, () => ({ k: "rice", style: "fried" })],
  [/salad|bowl|quinoa|sprout|som tam|avocado|healthy/, () => ({ k: "salad" })],
  [/soup|tom yum|tom kha|rasam|manchow/, (n) => ({ k: "soup", gravy: /tomato/.test(n) ? "#C9402B" : "#E07A3A" })],
  [/omelette|egg|toast|sandwich|benedict|breakfast|bhurji/, (n, c) => ({ k: "breakfast", egg: c.egg(n) })],
  [/kebab|kabab|seekh|tikka|tandoori|satay|chaap|sigri/, (n, c) => ({ k: "kebab", meat: c.meat(n, true), skewers: true })],
  [/\(gravy\)/, (n, c) => ({ k: "curry", gravy: ORANGE, chunk: chunkFor(n, c, true) })],
  [/manchurian|chilli|dragon|65|vepudu|starter/, (n, c) => ({ k: "kebab", meat: c.meat(n, true), skewers: false })],
  // Fish only for a dish that may show fish; otherwise fall through to the next match.
  [FISH, (n, c) => (c.diet === "veg" || c.diet === "egg" ? undefined : { k: "fish" })],
  [/pani ?puri|puri|sev|bhel|chaat|pav bhaji|vada pav|dabeli|samosa|street food/, () => ({ k: "chaat" })],
  [/idli|vada|dhokla|khandvi|idiyappam/, () => ({ k: "idli" })],
  [/dosa|pesarattu|uttapam|appam|chilla|crepe/, () => ({ k: "dosa" })],
  [/curd rice|boiled|jasmine|jeera|steamed rice|^rice/, () => ({ k: "rice", style: "plain" })],
  [/pongal|poha|upma|khichdi/, () => ({ k: "rice", style: "yellow" })],
  [/bisi bele|ulavacharu|tomato rice|bath/, () => ({ k: "rice", style: "red" })],
  [/makhani|rogan|ularthiyathu|roast|sukka|beef|mutton/, (n, c) => ({ k: "curry", gravy: "#7B2E16", chunk: /dal/.test(n) ? undefined : (() => { const ch = chunkFor(n, c, true); return ch === "meat" ? "darkMeat" : ch; })() })],
  [/saag|palak|green curry|gongura/, (n, c) => ({ k: "curry", gravy: "#5E8F2E", chunk: c.meat(n) ? "meat" : "paneer" })],
  [/dal|pappu|kadala|chole|rajma|sambar|tadka/, () => ({ k: "curry", gravy: "#E0A630" })],
  [/stew|korma|avial|malai|raita|kadhi|alfredo/, (n, c) => ({ k: "curry", gravy: "#F1E3C4", chunk: c.meat(n) ? "meat" : c.egg(n) ? "egg" : "veg" })],
  [/paneer|tofu/, () => ({ k: "curry", gravy: ORANGE, chunk: "paneer" })],
  [/curry|masala|butter|chicken|pulusu|salan|vankaya|changezi|gravy|prawn|crab|anda/, (n, c) => ({ k: "curry", gravy: ORANGE, chunk: chunkFor(n, c) })],
  [/thali|meals|sadya|for two|combo|platter|box/, () => ({ k: "thali" })],
];

function familyArt(family: Family, c: Ctx): ArtChoice {
  switch (family) {
    case "biryani":
      return { k: "biryani", top: c.diet === "egg" ? "egg" : c.diet === "non_veg" ? "leg" : "veg" };
    case "south":
      return { k: "dosa" };
    case "tandoor":
      return { k: "curry", gravy: ORANGE, chunk: c.diet === "egg" ? "egg" : c.diet === "non_veg" ? "meat" : "paneer" };
    case "wok":
      return { k: "noodles" };
    case "italian":
      return { k: "pizza", meat: c.diet === "non_veg" };
    case "healthy":
      return { k: "salad" };
    case "thali":
      return { k: "thali" };
    case "chaat":
      return { k: "chaat" };
    case "cafe":
      return { k: "breakfast", egg: c.diet === "egg" };
    case "sweet":
      return { k: "sweet" };
    case "neutral":
      // A generic idea ("Dinner near Koramangala", "A late-night bite"): a spread of small bowls.
      return { k: "spread" };
  }
}

/** The drawing for a dish: its name first, then its family. `diet` unknown = read from the name. */
export function chooseArt(family: Family, name?: string, diet?: Diet): ArtChoice {
  const hay = (name ?? "").toLowerCase();
  const c = ctx(diet);
  if (hay)
    for (const [re, pick] of ART) {
      if (!re.test(hay)) continue;
      const choice = pick(hay, c);
      if (choice) return choice;
    }
  return familyArt(family, c);
}
