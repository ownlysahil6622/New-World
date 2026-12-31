// Round 37 (Steve, fresh set): word-class understanding. One marker set per intent, English and Hinglish together,
// read over the words of a message, never one regex per sentence. A message belongs to an intent when its words are
// that intent's markers plus words that carry no content (fillers). Input is already normalised (lower case, no
// punctuation, "dont" for "don't").

const rx = (words: readonly string[]) => new RegExp(`\\b(?:${words.join("|")})\\b`, "g");

/** Words that carry no content of their own in a navigation turn ("got any others please", "aur kya hai na"). */
const FILL = new Set(
  (
    "please pls plz me us show showing shown give tell got get have has you do can could would will any some a an the one ones " +
    "option options dish dishes choice choices item items food foods hai hain he na yaar bhai kya kyaa dikhao dikhaiye dikha dikhana " +
    "batao bataiye bata bolo ok okay so and hmm haan han acha achha accha then now ji there is are these those them this that what " +
    "kuch kuchh koi lets let see to i we want like something anything else for of se ke ki ka mein me chahiye milega mil sakta sakti " +
    "sakte karo kar also bhi ho yes yeah sure maybe more about around available nearby here sir maam load wale wala wali em u ur got now yo hmm categories category"
  ).split(" "),
);

/** OTHER KINDS: set aside what is on screen and show different ones. */
const OTHER_PHRASES = [
  "(?:none of (?:these|those|them) |these |those |they |this |that |it )?(?:dont|doesnt|do not|does not|wont|isnt|arent) (?:work|works|suit|appeal|do it)(?: for (?:me|us))?",
  "none of (?:these|those|them) (?:work|works|suit)(?: for (?:me|us))?",
  "(?:or|aur|koi|aur bhi) (?:kuch|kuchh|koi) (?:aur )?(?:kinds?|types?|categories|category|kism|tarah)",
  "kuch (?:aur|or) (?:kinds?|types?|categories|kism|tarah)",
  "(?:other|different|alag|doosre|dusre|doosri|dusri|aur) (?:kinds?|types?|type ke|cuisines?|categories|category|kism|tarah)(?: ke| ka| ki| of food)?",
  "(?:besides|apart from|other than|except|aside from|beyond) (?:these|those|this|them|that)",
  "(?:inke|iske|unke|in ke|is ke|un ke|in sab ke|inn) (?:alawa|alava|siwa|siva|ilawa|ilava|illawa|sivay|siway)",
  "(?:not feeling|dont fancy|not into|dont like|dont want|none of|not)\\s+(?:these|those|this|them|that|any of these)",
  "(?:ye|yeh|yah|ye wale|yeh wale|ye sab|yeh sab|ye sabhi) (?:nahi|nahin|nai|nahi chahiye|pasand nahi|nahi jam rahe|nahi jam raha)",
  "what else",
  "(?:whats|what is|what s|kya) (?:left|bacha|bache|baaki|baki)",
  "(?:different|other|naya|nayi|new) (?:stuff|things?|cheez|cheezein|food)",
  "none of (?:these|those|them|that|this)",
  "diff|diffrent|differnt",
  "(?:something|anything|kuch|koi) (?:else|different|alag|naya|new)",
  "different|alag|doosre|dusre|doosra|dusra",
];
/** MORE: the next ones for the same request. */
const MORE_PHRASES = [
  "keep going|go on|carry on|keep (?:them |em |em )?coming|continue|aage badho|aur aage|load more",
  "(?:a few|few|some|any|kuch|aur|thode|thoda|couple of|2|3|two|three|four|five|six) more",
  "(?:any|some|koi) others?",
  "(?:the )?other (?:ones?|options?|dishes|picks)",
  "few more|next few|thode aur|thoda aur|ek do aur|(?:the )?rest|more|others|another|next|aage|aagey|aur|baaki|baki|bacha|bache",
];
const OTHER_RE = rx(OTHER_PHRASES);
const MORE_RE = rx(MORE_PHRASES);

/** "more" (next ones), "other" (other kinds), or undefined when the words are not a navigation turn. */
export function navMarker(t: string): "more" | "other" | undefined {
  // A count ("2 aur", "do aur" = two more): a quantity, read elsewhere, never a plain "more". "Ek do aur" is a few more.
  if (/(?<!\bek )\b(?:\d+|ek|do|teen|char|chaar|paanch|panch) aur\b/.test(t)) return undefined;
  // Done, not more ("no more", "that's all", "enough").
  if (STOP.test(t)) return undefined;
  let s = ` ${t} `;
  let other = false;
  let more = false;
  s = s.replace(OTHER_RE, () => ((other = true), " "));
  s = s.replace(MORE_RE, () => ((more = true), " "));
  if (!other && !more) return undefined;
  // What is left over is filler or chatter ("isme mazaa nahi aa raha", "right so", "bas itne hi"); never a word that
  // points at a card, a number, an order or a question about a dish ("tell me more about the first one").
  const rest = s.trim().split(/\s+/).filter(Boolean);
  if (rest.some((w) => POINTS.has(w) || /\d/.test(w))) return undefined;
  return other ? "other" : "more";
}
const STOP = /\b(?:no more|nothing more|nothing else|thats all|thats it|that s all|enough|im done|i m done|bas karo|bas ho gaya|ho gaya bas|stop)\b/;
/** Words that make a "more" about something else: a card, a fact, an action. */
const POINTS = new Set(
  (
    "in it about tell describe details detail contain contains ingredients ingredient allergy allergic allergen safe spicy price " +
    "cost costs how much many serve serves serving first second third fourth fifth sixth last 1st 2nd 3rd pehla pehli pehle " +
    "doosra doosri dusra dusri teesra teesri order pay paid cancel remove delete cart add quantity plates plate calories"
  ).split(" "),
);
void FILL;

/** CORRECTION: "wrong one", "that's not what I asked", "ye nahi, X chahiye tha", "galat hai, maine X manga tha". */
export const CORRECT_MARK = new RegExp(rx([
  "i (?:asked|said|wanted|told you|ordered)(?: for)?",
  "no,? i said",
  "thats not what i",
  "that is not what i",
  "not what i (?:asked|wanted|said)",
  "wrong(?: one| dish| thing| order)?",
  "typo(?: ho gaya| tha| hai| hua)?",
  "galti se",
  "my typo",
  "i typed",
  "mistyped",
  "galat(?: hai| ho gaya| dish)?",
  "(?:bola|kaha|maanga|manga|mangi|mangaya|mangwaya|bataya) tha",
  "chahiye tha|chaiye tha",
  "not (?:this|that)(?: one)?",
  "abe|oye|dude",
  "maine (?:[a-z0-9]+ ){0,5}(?:bola|kaha|manga|mangaya|bataya|likha)",
  "i (?:said|asked for|told you|wanted)",
  "i (?:did say|meant|mean)",
  "(?:bola|kaha|bataya) na",
  "no no",
  "(?:ye|yeh) (?:nahi|nahin|nai)",
]).source);
/** Correction words are never part of a dish name ("wrong burger", "ye nahi noodles"). */
export const CORRECT_WORDS = ["wrong", "galat", "maine", "manga", "mangi", "maanga", "mangaya", "tha", "thi", "the", "ye", "yeh", "nahi", "nahin", "naa", "nah", "bola", "kaha", "asked", "said", "bas", "sirf", "keval", "kewal", "ek", "bro", "dude", "wagera", "vagera", "waghera", "etc", "bhaiya", "boss", "isme", "usme", "maine", "bola", "kaha"];

/** LOWER PRICE: a cap word before the number ("bring it down to 60", "max 60") or after it ("60 ke neeche lao"). */
export const CAP_BEFORE = [
  "under", "undr", "undar", "undder", "unde", "below", "bellow", "blow", "less than", "les than", "lesser than", "within", "upto", "up to",
  "max", "maximum", "budget(?: of| is)?", "not more than", "cheaper than", "around", "about", "for", "final price(?: of| is)?",
  "total(?: of| is)?", "all in", "in total", "sab mila ke", "sab milake", "sab mila kar", "kul", "total mein",
  "(?:bring|get|take|drop|lower|reduce|cut|keep)(?: it| that| the price| price| budget| the budget)?(?: down)? to",
  "down to", "lower to", "no more than", "at most", "atmost",
];
export const CAP_AFTER = [
  "se kam", "tak", "ke andar", "ke under", "or less", "max", "budget", "all inclusive", "all in", "in total", "total",
  "sab mila ke", "sab milake", "final", "(?:mein|me|main|mai) (?:sab kuch|sab|sabkuch|total|ho jaye|hona chahiye)",
  "(?:ke|se) (?:neeche|niche|andar)", "neeche|niche", "or below", "or under",
];

/** EXCLUSION after the list ("pizza, paneer ya momos mat dikhana", "biryani ke siwa"). */
export const EXCL_AFTER = [
  "ke alawa", "ke alava", "ke siva", "ke siwa", "ke ilawa", "ke ilava", "ke bina", "ke sivay", "ke siway",
  "nahi chahiye", "nahin chahiye", "mat dikhao", "mat dikhana", "mat dikhaiye", "mat dikhaao", "mat bhejo", "mat lao", "mat do",
  "mat chahiye", "nahi khana", "nahi khaana", "nahi khani", "nahi", "nahin", "mat", "nako",
];

/** ONLY / NO SIDES: "bas kebab, extra nahi", "only fried rice, no extras", "just the noodles, nothing on the side". It
 *  means the plain dish, never an exclusion of it. */
const NO_SIDES = rx([
  "(?:extra|extras|side|sides|side wala|side wali|combo|combos|saath mein kuch|sath mein kuch|kuch aur|aur kuch|add on|add ons|addon|addons) (?:nahi|nahin|nai|mat|na|nako|not needed|nahi chahiye)",
  "nothing else",
  "(?:saath|sath|sathme|saathme)(?: (?:me|mein|main))? (?:kuch|kuchh|koi)(?: bhi)?(?: (?:aur|extra))? (?:nahi|nahin|mat|na)(?: chahiye)?",
  "(?:[a-z]+ )?(?:wagera|vagera|waghera|etc) (?:nahi|nahin|mat|na)(?: chahiye)?",
  "koi (?:combo|side|extra)s? (?:nahi|nahin|mat|na)(?: chahiye)?",
  "(?:kuch |kuchh )?(?:mat|na) (?:jodna|jodo|dena|lagana|add karna)",
  "(?:no [a-z]+ ){1,5}(?:nothing|nothing else|kuch nahi)",
  "(?:no|without|skip|nothing|zero) (?:extras?|sides?|add ?ons?|on the side|else on the side|with it|combos?)",
  "nothing (?:else )?on the side",
  "(?:by )?itself|on its own|alone|akela|akele",
]);
const ONLY = rx(["bas", "sirf", "only", "just", "keval", "kewal"]);
export function stripOnly(t: string): { text: string; only: boolean } {
  let only = false;
  let s = t.replace(NO_SIDES, () => ((only = true), " "));
  if (only) s = s.replace(ONLY, " ");
  return { text: s.replace(/\s+/g, " "), only };
}

// TASTE: heat words, negators and intensifiers as classes; the nearest negator decides ("nothing spicy", "mirchi
// bilkul nahi", "really hot", "ekdum mirchi wala").
const HEAT = new Set(["spicy", "spicier", "spiciest", "spice", "spiced", "teekha", "teekhi", "teekhe", "tikha", "tikhi", "tikhe", "mirchi", "mirch", "mirchiwala", "hot", "hotter", "fiery", "masaledar", "jhaal", "jhal"]);
const NEG_BEFORE = new Set(["no", "not", "nothing", "without", "bina", "zero", "never", "non", "less", "kam", "low", "nahi", "nahin", "mat", "dont", "avoid", "skip", "none", "minimal"]);
const NEG_AFTER = new Set(["nahi", "nahin", "nai", "mat", "na", "not", "nako", "free", "less"]);
const ABSOLUTE = new Set(["zero", "bilkul", "at", "all", "bina", "free"]);
const MILD = new Set(["mild", "milder", "gentle", "gentler", "soothing", "bland", "phika", "pheeka", "feeka", "subtle", "nonspicy"]);
const INTENSE = new Set(["really", "very", "extra", "super", "ekdum", "bahut", "zyada", "jyada", "full", "proper", "seriously", "properly", "mast", "too"]);
/** Words that make "hot" mean warm, not spicy ("hot soup", "piping hot", "served hot"). */
const WARM_NEXT = new Set(["chocolate", "coffee", "tea", "chai", "drink", "soup", "dog", "dogs", "water", "milk"]);
const WARM_PREV = new Set(["piping", "served", "warm", "garam", "steaming", "fresh"]);

export interface Taste { spice?: "spicy" | "mild"; noSpice?: boolean }
export function tasteOf(t: string): Taste {
  const w = t.trim().split(/\s+/);
  let spicy = false;
  let mild = false;
  let none = false;
  for (let i = 0; i < w.length; i++) {
    const x = w[i]!;
    if (MILD.has(x) && w[i - 1] !== "not") mild = true;
    if (!HEAT.has(x)) continue;
    if (x === "hot" || x === "hotter") {
      // "Hot" is warm next to a drink/soup or a serving word, and in "hot food" unless an intensifier says spicy.
      if (WARM_NEXT.has(w[i + 1] ?? "") || WARM_PREV.has(w[i - 1] ?? "")) continue;
      if ((w[i + 1] === "food" || w[i + 1] === "meal") && !INTENSE.has(w[i - 1] ?? "")) continue;
      if (w[i + 1] === "and" && /^(?:soup|comforting|fresh|steaming)$/.test(w[i + 2] ?? "")) continue;
    }
    const before = w.slice(Math.max(0, i - 3), i);
    const after = w.slice(i + 1, i + 4);
    // "mirchi wala nahi" / "spicy bilkul nahi": the negator after, skipping wala/bilkul/zyada/one.
    const afterNeg = after.findIndex((y) => NEG_AFTER.has(y));
    const afterGap = afterNeg >= 0 && after.slice(0, afterNeg).every((y) => /^(?:wala|wali|vala|bilkul|zyada|jyada|bhi|one|version|at|all|food|khana|chahiye|please|kuch)$/.test(y));
    const beforeNeg = before.some((y) => NEG_BEFORE.has(y));
    if ((afterNeg >= 0 && afterGap) || beforeNeg) {
      mild = true;
      if ([...before, ...after].some((y) => ABSOLUTE.has(y))) none = true;
    } else spicy = true;
  }
  if (mild) return none ? { spice: "mild", noSpice: true } : { spice: "mild" };
  if (spicy) return { spice: "spicy" };
  return {};
}

/** BROAD: a question word with an eating word and no food ("what do i eat tonight", "khaane ka time ho gaya, kya loon"). */
const ASK_WORD = /\b(?:what|whats|kya|suggest|ideas?)\b/;
const EAT_WORD = /\b(?:eat|eating|have|order|khana|khaana|khaane|khane|khayein|khayen|khaun|loon|lun|lu|le lu|mangaun|mangwaun|mangaye|mangwayein|mangwa|mangao|mangwao|food|hungry|bhook|bhookh)\b/;
export function broadAsk(t: string): boolean {
  return ASK_WORD.test(t) && EAT_WORD.test(t);
}
