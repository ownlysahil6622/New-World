"""Training data for the reader (decision 0021). Owner: Liang. ₹0: everything here is written in this repo.

Template grammar over the seed menu x Ask keys x screen/offer states, plus paraphrase banks written by hand, with
labels by construction. Markup: "{slot:words}" marks a tagged span; everything else is O. The noise layer
(typos, sound-alikes, Hinglish spellings, no punctuation) runs on ~35% of rows and keeps the spans.

Usage: gen.py <out_dir> [seed]   -> train.jsonl, dev_a.jsonl, dev_b.jsonl (+ counts on stdout)

Never in here: sealed holdout text, and the failure phrases quoted in 0019/0020 (FORBIDDEN below drops any row that
contains one, after noise). The leak check (leak_check.py) hashes 6-word shingles against every eval file.
"""
import json, os, random, re, sys, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
from labels import INTENTS, FLAGS, SLOTS, TAGS  # noqa: E402,F401

FORBIDDEN = ["haan bilkul, kar do", "haan bilkul kar do", "nothing from a bakery", "above 4.5", "chicken tick a masala",
             "keep the chicken but make the rice veg", "go with the quickest", "date night", "egg role"]

# ---------------------------------------------------------------------------------------------------------------
# The seed menu
# ---------------------------------------------------------------------------------------------------------------

def load_menu():
    with open(os.path.join(ROOT, "services", "orders", "seed", "restaurants.json")) as f:
        rs = json.load(f)["restaurants"]
    names, kitchens, cuisines = set(), [], set()
    for r in rs:
        kitchens.append(r["name"].lower())
        cuisines.update(c.lower() for c in r.get("cuisines", []))
        for d in r["dishes"]:
            n = re.sub(r"\(.*?\)", "", d["name"]).strip().lower()
            if 1 <= len(n.split()) <= 3 and re.fullmatch(r"[a-z &'-]+", n):
                names.add(n.replace("&", "and"))
    return sorted(names), kitchens, sorted(cuisines)


# Food words ask.ts tracks (its FOOD list), the forms people say most.
FOOD = ("burger pizza biryani momos dumplings dosa idli vada noodles manchurian soup cake pastry cheesecake brownie waffle "
        "kulfi sundae shake salad bowl curry dal naan kebab roll wrap sandwich pasta thali chaat fries sushi tacos shawarma "
        "paneer chicken mutton fish prawns egg mushroom tofu keema").split()
FOOD2 = ["fried rice", "ice cream", "hot dog"]
PROTEINS = ["paneer", "chicken", "mutton", "fish", "prawn", "egg", "mushroom", "tofu", "keema", "veg", "aloo", "corn", "soya"]
FORMS = ["burger", "pizza", "biryani", "momos", "dosa", "noodles", "fried rice", "roll", "wrap", "sandwich", "pasta", "thali",
         "salad", "bowl", "curry", "kebab", "soup", "shawarma", "tacos", "fries", "idli", "cake", "brownie", "ice cream", "kulfi",
         "waffle", "shake", "chaat", "sushi", "dal", "naan", "manchurian", "hot dog", "dumplings", "pastry", "sundae", "cheesecake"]

# ---------------------------------------------------------------------------------------------------------------
# Numbers said many ways
# ---------------------------------------------------------------------------------------------------------------
NUMW = {1: "one", 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight", 9: "nine", 10: "ten", 12: "twelve", 15: "fifteen", 20: "twenty", 30: "thirty", 40: "forty", 45: "forty five", 50: "fifty", 60: "sixty"}
HINW = {1: "ek", 2: "do", 3: "teen", 4: "char", 5: "paanch", 6: "chhe", 7: "saat", 8: "aath", 10: "das", 20: "bees", 30: "tees", 40: "chalis", 50: "pachas"}


def R(xs):
    return random.choice(xs)


def rating_phrase():
    v = R([3.5, 3.8, 4, 4, 4, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9])
    s = str(v).rstrip("0").rstrip(".") if isinstance(v, float) else str(v)
    if v == 4.5 and random.random() < 0.3:
        s = R(["four and a half", "4.5"])
    elif v == int(v) and random.random() < 0.25:
        s = R([NUMW[int(v)], HINW.get(int(v), str(int(v)))])
    n = "{rating:%s}" % s
    return R([
        f"rated {n} or more", f"{n}+ rating", f"{n} plus rating", f"{n} star and up", f"rating {n}+", f"rating {n} plus",
        f"at least {n} stars", f"minimum {n} rating", f"{n} stars or above", f"rating above {n}", f"rated over {n}",
        f"rating more than {n}", f"{n}+ rated", f"with {n} plus stars", f"rating {n} se upar", f"{n} se zyada rating",
        f"{n} star wala", f"rating atleast {n}", f"no less than {n} stars", f"{n} or higher rating", f"good rating like {n}+",
        f"{n}★ and above", f"{n} plus only", f"rating should be {n}+", f"not below {n} rating",
    ])


def money(v=None):
    v = v or R([100, 150, 199, 200, 250, 299, 300, 350, 400, 450, 500, 600, 700, 800, 1000, 1200, 1500, 2000])
    r = random.random()
    if r < 0.35:
        return str(v)
    if r < 0.5:
        return f"₹{v}"
    if r < 0.6:
        return f"rs {v}" if random.random() < 0.5 else f"rs.{v}"
    if r < 0.72:
        return f"{v} rupees" if random.random() < 0.6 else f"{v} rs"
    if r < 0.8 and v % 100 == 0 and v <= 900:
        return R([f"{NUMW.get(v // 100, v // 100)} hundred", f"{HINW.get(v // 100, v // 100)} sau"])
    if r < 0.86 and v >= 1000 and v % 500 == 0:
        return f"{v / 1000:g}k"
    return f"{v} bucks" if random.random() < 0.3 else str(v)


def price_total_phrase():
    n = "{price_total:%s}" % money()
    return R([f"under {n}", f"below {n}", f"within {n}", f"less than {n}", f"max {n}", f"budget {n}", f"budget is {n}",
              f"upto {n}", f"not more than {n}", f"{n} max", f"{n} tak", f"{n} se kam", f"{n} ke andar", f"around {n} all in",
              f"in {n}", f"for under {n}", f"my budget is {n}", f"keep it under {n}", f"total under {n}", f"{n} or less",
              f"no more than {n}", f"cheaper than {n}", f"at most {n}", f"{n} budget"])


def price_item_phrase():
    n = "{price_item:%s}" % money(R([99, 120, 150, 180, 200, 250, 300]))
    return R([f"under {n} each", f"{n} per dish", f"below {n} per plate", f"less than {n} a piece", f"max {n} per item",
              f"{n} each max", f"each under {n}", f"not more than {n} per burger", f"{n} per pizza max"])


def min_total_phrase():
    n = "{min_total:%s}" % money(R([300, 400, 500, 800, 1000]))
    return R([f"above {n}", f"more than {n} total", f"at least {n}", f"over {n} so the coupon works", f"minimum {n} order"])


def minutes_phrase():
    v = R([15, 20, 25, 30, 30, 35, 40, 45, 60])
    s = R([f"{v} min", f"{v} mins", f"{v} minutes", f"{v}min", f"{v} minit"])
    if v == 30 and random.random() < 0.4:
        s = R(["half an hour", "half hour", "aadha ghanta"])
    if v == 60 and random.random() < 0.5:
        s = R(["an hour", "1 hour", "ek ghanta"])
    if v in NUMW and random.random() < 0.2:
        s = f"{NUMW[v]} minutes"
    n = "{minutes:%s}" % s
    return R([f"in {n}", f"within {n}", f"under {n}", f"in less than {n}", f"delivered in {n}", f"{n} ke andar",
              f"reach in {n}", f"by {n} max", f"{n} mein", f"at my door in {n}", f"arrive within {n}", f"not more than {n} wait"])


def people_phrase():
    v = R([2, 2, 3, 4, 4, 5, 6, 8, 10])
    s = str(v) if random.random() < 0.6 else R([NUMW[v], HINW.get(v, str(v))])
    n = "{people:%s}" % s
    return R([f"for {n}", f"for {n} people", f"{n} people", f"{n} log", f"{n} of us", f"for {n} persons", f"for {n} guests",
              f"we are {n}", f"{n} logo ke liye", f"for a group of {n}", f"feeds {n}"])


SPICE_MAX = ["not spicy", "mild", "less spicy", "not too spicy", "no spice", "kam teekha", "kam spicy", "bina mirch", "non spicy",
             "not very spicy", "low spice", "medium spicy", "thoda spicy", "zero spice", "bland", "no chilli", "less mirchi",
             "halka spicy", "not so spicy", "light on spice", "kam mirch"]
SPICE_MIN = ["spicy", "very spicy", "extra spicy", "teekha", "tikha", "super spicy", "fiery", "really hot", "spicier", "full spicy",
             "jhaal", "mirchi wala", "hot and spicy", "zyada teekha", "spicy wala"]
DIET = ["veg", "veg", "vegetarian", "pure veg", "veggie", "shakahari", "vegan", "jain", "non veg", "nonveg", "non vegetarian"]
TAGW = {"light": ["light", "lighter", "halka", "not heavy", "light wala"], "healthy": ["healthy", "healthier", "nutritious", "clean"],
        "high_protein": ["high protein", "protein rich", "protein", "protein wala", "high-protein"], "keto": ["keto", "low carb"],
        "sweet": ["sweet", "meetha", "dessert", "something sweet"], "filling": ["filling", "hearty", "pet bhar", "heavy"]}
SORTW = {"cheapest": ["cheapest", "sabse sasta", "lowest price", "least expensive", "sasta wala", "most affordable", "budget friendly"],
         "nearest": ["nearest", "closest", "sabse paas", "paas wala", "nearby", "nearest one"],
         "fastest": ["fastest", "quickest", "sabse jaldi", "jaldi wala", "earliest", "soonest", "fastest delivery"],
         "rating": ["best rated", "top rated", "highest rated", "best reviewed", "by rating", "sabse acchi rating"],
         "popular": ["most popular", "best seller", "bestselling", "most ordered", "trending"]}
SIZEW = ["large", "family size", "medium", "big", "regular"]
RELAXW = {"rating": ["rating", "ratings", "stars", "reviews"], "budget": ["budget", "price", "cost", "money"],
          "time": ["time", "delivery time", "wait", "eta"], "spice": ["spice", "spice level", "heat"]}


def dish_span():
    r = random.random()
    if r < 0.45:
        f = R(FORMS)
        p = R(PROTEINS) + " " if random.random() < 0.45 else ""
        return "{dish:%s%s}" % (p, f)
    if r < 0.85:
        return "{dish:%s}" % R(MENU_NAMES)
    return "{dish:%s}" % R(FOOD)


# ---------------------------------------------------------------------------------------------------------------
# Banks written by hand: yes, no, picks, questions, other, corrections, relax
# ---------------------------------------------------------------------------------------------------------------
YES = """yes|yeah|yep|yup|ya|ok|okay|okk|k|sure|haan|haa|han|hanji|ji haan|theek hai|thik hai|thik h|chalo|done|deal|perfect|great|cool|fine|alright
|sounds good|looks good|that works|works for me|go ahead|go for it|do it|lets do it|let's go|book it|order it|place the order|confirm
|get it|get me that|send it|ship it|open the bill|yes please|yes pls|ok do it|sure go ahead|haan kar do|haan order kar do|kar do|karo
|kardo|order kardo|le lo|lelo|mangwa do|mangwao|mangwa lo|bhej do|haan bhej do|yehi le lo|yahi chalega|chalega|chalo yehi|theek hai kar do
|haan bhai kar de|haan yaar order karo|bilkul|bilkul theek|ho jaye|ho jaaye order|haanji kardo|ha ha kardo|ji order kariye|ok ji
|perfect, book it|great, order that|yes that one|that one please|this one|ye wala|yeh wala|wahi wala|isko order karo|ise mangwa do
|sounds perfect go ahead|absolutely|definitely|of course|for sure|100%|why not|sure why not|yes yes|yess|yesss|yeah sure|yeah ok
|ok cool|cool do it|nice, order|love it, order|i'll take it|i will take that|i'll have that|take that|gimme that|lock it|lock it in
|finalize|finalise it|proceed|yes proceed|go on|carry on|confirm it|confirmed|yes confirm|book karo|book kar do|order place karo
|haan wahi|thats the one|that's it|that's perfect|exactly that|right, order it|correct, go|alright then|fine go ahead|ok fine order
|ya sure|ya ya do it|yup book it|yea order|yeah get it|sure thing|okie|okiee|okay then|hmm ok order it|ok let's do that one
|haan sahi hai|sahi hai order karo|badhiya order karo|mast, kar do|accha theek hai|achha kar do|thik hai bhej do|haan same|same le lo
|that'll do|that will do|that's fine|fine by me|good with me|i'm good with that|works, order|ok get that one|yes, that's what i want
|perfect let's do it|sounds great, place it|yes order this one|go with it|go with that|let's go with this|yes go|ok go|go
|haan yahi theek hai|chalo mangwa lo|haan wahi order kar|kar de bhai|haan ji kar dijiye|thik hai bhai bhej de|haan mangwa de
|haan karwa do|order kar dijiye|haan please order|ji haan bhej dijiye|haan theek|theek h bhej do|chal kar de|haan chalega
|yeah go on then|yes, that one is perfect|great choice, order it|love that, book it|that sounds lovely, yes|okay sounds good
|yes i want that|i want that one|that's the one i want|gimme|give me that|ok give it|yes give me that|ok send|send karo
|confirm karo|confirm kar do|haan confirm|ok place it|place it|place order|yes place order|order now|order karo abhi|abhi order karo
|bas yahi|bas ye hi|yahi wala|wahi chahiye|ye chahiye|yahi chahiye|haan ye wala|yes this|yes that|that please|this please"""
YES = [y.strip() for y in YES.replace("\n", "").split("|") if y.strip()]
YES_TAIL = ["", "", "", " please", " pls", " plz", " now", " yaar", " bhai", " na", " then", " thanks", " ji", " quickly", "!"]

NO = """no|nah|nope|nahi|nahin|na|not this|not that one|don't like it|nahi chahiye|ye nahi|yeh nahi|nope something else|no thanks
|not feeling it|i don't want that|skip it|skip this one|pass|no no|nah not that|na bhai|nahi yaar|kuch aur dikhao|something else
|show me others|show me something else|other options|any other|dusra dikhao|aur dikhao|change it|not this one|meh|nah i'm good
|don't want this|hate it|not that|no, different one|no that's not it|not really|kuch aur|other ones|next|next one|another one
|yuck|eww|gross|looks bad|not my type|dislike it|i dislike that|pass on this|no way|bilkul nahi|mat karo|mat mangao|bekaar|bakwas
|ugh no|hard pass|not a fan|not for me|thats bad|looks awful|terrible|worst|nhi|nai|naa|nahi re|na na|mujhe nahi chahiye|ye mat bhejo
|hate that|hate this one|can't stand it|i hate paneer|disgusting|too bad|bad choice|meh no|nah pass|scrap it|drop it|remove it"""
NO = [y.strip() for y in NO.replace("\n", "").split("|") if y.strip()]

PICK = {1: ["first", "1st", "first one", "the first", "top one", "the top one", "pehla", "pehla wala", "number 1", "option 1", "#1", "1st wala"],
        2: ["second", "2nd", "second one", "the second", "middle one", "the middle one", "dusra", "doosra wala", "number 2", "option 2", "#2", "2nd wala"],
        3: ["third", "3rd", "third one", "the third", "teesra", "teesra wala", "number 3", "option 3", "#3", "3rd wala"],
        -1: ["last", "last one", "the last", "the bottom one", "aakhri wala", "last wala", "the final one"]}
PICK_VERB = ["{p}", "{p} please", "{p} is fine", "{p}, order it", "go with {p}", "i'll take {p}", "{p} looks good, book it",
             "{p} chalega", "{p} le lo", "{p} kar do", "{p} order karo", "lets do {p}", "get {p}", "{p} sounds good", "order {p}",
             "{p} it is", "{p} pls", "take {p}", "book {p}", "{p} wala mangwa do", "ok {p}", "yes {p}", "{p} works", "{p} please order"]

QUESTION = """is it spicy|is it veg|is this veg|how spicy is it|how much is delivery|how long will it take|kitna time lagega|kitne ka hai
|what's in it|whats in it|what is it|is it good|is this good|is it fresh|does it have nuts|does it have egg|any nuts in it
|is it jain|is the second one veg|which one is cheaper|which is less spicy|which one is better|kaunsa better hai|kaunsa kam teekha hai
|how big is it|how many pieces|kitne piece|is it enough for 2|will it be enough|serves how many|what's the rating|rating kya hai
|how far is the restaurant|kitna door hai|is there a discount|any offer|what's the total|total kitna hua|why this one|why did you pick this
|is it healthy|is it oily|is it heavy|is it sweet|does it come with raita|is raita included|can i get extra sauce|is it hot
|spicy?|veg?|nuts?|how much?|how long?|eta?|rating?|price?|total?|jain?|egg?|is it ok for kids|kids ke liye theek hai
|what's the difference|difference kya hai|tell me about the first one|tell me more|more details|details batao|which has better reviews
|should i order it|should i get this|would you recommend it|do you recommend it|is this worth it|is it popular|people like it
|is the restaurant open|is it open now|kab tak aayega|when will it come|is paneer fresh|is it made in ghee|any dairy|lactose free hai
|how many calories|calories kitni|is it gluten free|does it have onion|onion garlic hai kya|is it too spicy for my mom"""
QUESTION = [y.strip() for y in QUESTION.replace("\n", "").split("|") if y.strip()]

OTHER = """hi|hello|hey|hii|namaste|good evening|thanks|thank you|thx|ty|cool thanks|hmm|hmmm|hmm maybe|maybe|let me think|wait|one sec
|hold on|ruk|ruko|ek minute|lol|haha|ok wait|not sure|idk|i don't know|pata nahi|soch raha hu|let me check with my wife|brb
|nevermind|forget it|leave it|rehne do|chhodo|cancel|stop|bye|later|maybe later|not now|baad mein|who are you|what can you do
|how does this work|are you a bot|tell me a joke|what's the weather|play some music|book a cab|help|hmm let me see|thinking|umm
|uh|ok so|so|well|hmm idk|tough choice|all look good|nice|wow|interesting|oh nice|accha|achha|hmm accha|ohh|ok noted"""
OTHER = [y.strip() for y in OTHER.replace("\n", "").split("|") if y.strip()]

# Tempting non-yes: a yes word plus a change, a question, or doubt. Labels are what they really are.
TEMPT_REFINE = ["haan but cheaper", "yes but cheaper", "ok but less spicy", "sure but under {pt}", "yes but make it veg", "haan par kam teekha",
                "ok but faster", "yeah but bigger", "fine but no {ex}", "theek hai par sasta wala", "ok but for {pp}", "yes but not {ex}",
                "haan lekin {pt} ke andar", "good but {rt}", "nice but i want {dt}", "okay but something lighter", "ok but quicker one",
                "sure, but cheaper please", "yeah, but less oily", "alright but spicier", "ok cool but {pt}", "yes, but {mn}"]
TEMPT_QUESTION = ["yes but is it veg", "ok but is it spicy", "haan but kitna time", "sure, how long", "ok how much", "ok is it good",
                  "fine but is it fresh", "yeah but how spicy", "ok and the rating", "ok what's the total", "yes but does it have nuts",
                  "haan theek hai but jain hai kya", "ok wait is it veg", "sounds good but is it enough for 2", "great, but how far is it",
                  "nice, what's in it", "cool, which one is cheaper", "ok but why this", "should i order it", "should i get it",
                  "is it good", "is this one fine", "would it be good", "does that work for 3", "is that ok", "can i order it later",
                  "is that the cheapest", "will it come fast", "that one is veg right", "that one has egg", "this is jain right"]
TEMPT_OTHER = ["hold on a sec", "wait a moment", "dunno yet", "unsure", "cant decide", "can't decide yet", "still thinking", "ok let me think about it",
               "you think its worth it", "do u think its tasty", "think it's nice", "is it any good", "ok confused now", "one minute", "give me a min",
               "ok thanks", "thanks", "ok thank you", "cool thanks", "nice, thanks", "thanks yaar", "shukriya", "ok cool thanks", "thank you so much",
               "great thanks", "ok ty", "haan thanks", "nice photo", "looks tasty", "yum", "wow looks good", "oh nice", "nice nice", "good good",
               "hmm maybe", "maybe", "hmm ok let me think", "ok wait", "ok one sec", "haan dekhta hu", "theek hai sochta hu", "yes i'm hungry",
               "ok so what else", "sure thing, let me check", "ok wait let me ask my friend", "looks good but let me think", "good question",
               "ok noted", "acha ok noted", "yes i saw", "yeah i know", "i like it but wait", "maybe that one"]
TEMPT_NO = ["ok but show others", "yes but something else", "fine, show more", "ok show me more", "haan aur dikhao", "ok next", "sure, another one",
            "ok what else is there", "nice but not this", "good but different one", "ok but other kitchen", "haan but dusra"]

CORRECT = ["no, I said {rt}", "that's {bad}, I want {rt}", "i asked for {rt}", "no i wanted {pt}", "i said {pt}", "that's not veg, i said {dt}",
           "wrong, I want {dt}", "no not that, {dt}", "you're showing {bad} rated, i said {rt}", "this is {bad}, need {rt}", "i told you {pt}",
           "nahi, maine {rt} bola tha", "arre {pt} bola tha", "no yaar, {mn}", "that's over budget, {pt} please", "actually {pt}",
           "no, without {ex}", "i said no {ex}", "no, {sm} please", "i said {sm}", "that is not veg, i said {dg}", "nope, {rt} only",
           "this takes too long, {mn}", "no, for {pp}", "i said for {pp}"]
RELAX_BLOCK = ["show the closest", "ok show the closest one", "closest is fine", "the closest one then", "ok relax it", "show it anyway",
               "show me that", "fine show it", "ok the {bad} one is fine", "{bad} is fine", "{bad} rated is ok", "go with the closest",
               "next best is fine", "show me the best you have", "ok whatever is closest", "loosen it", "chalo closest wala dikhao",
               "theek hai jo paas ho woh dikhao", "ok {bad} chalega", "{mm} min is fine", "fine, {mm} minutes is ok", "ok slightly over is fine"]
RELAX_NAME = ["any {r} is fine", "{r} doesn't matter", "forget the {r}", "ignore {r}", "dont care about {r}", "no {r} limit", "skip the {r}",
              "{r} not a problem", "remove the {r} filter", "whatever {r}", "{r} koi baat nahi", "{r} chalega kuch bhi"]

NEW_PRE = ["", "", "i want ", "get me ", "show me ", "looking for ", "any ", "craving ", "need ", "i'd like ", "can i get ", "order ",
           "mujhe ", "do you have ", "find me ", "suggest ", "give me ", "kuch ", "i feel like ", "something like ", "let's get ",
           "bhai ", "yaar ", "please find ", "i am in the mood for ", "want ", "lets order ", "find ", "hey, ", "ok now "]
NEW_POST = ["", "", "", " please", " pls", " chahiye", " dikhao", " mangwa do", " yaar", " bhai", " now", " tonight", " for dinner",
            " for lunch", " asap", " plz", " na", " ok", " thanks", " batao"]
REFINE_SOLO = ["cheaper", "something cheaper", "less spicy", "more spicy", "spicier", "milder", "bigger", "smaller portion", "faster one",
               "something lighter", "healthier", "sasta", "kam teekha", "aur sasta", "lighter please", "less oily", "quicker",
               "one with better rating", "higher rating", "a bigger one", "with more protein", "less heavy"]


def C(text, **kw):
    """Fill {pt} {rt} ... cue holes with fresh spans."""
    fills = {"pt": price_total_phrase, "rt": rating_phrase, "mn": minutes_phrase, "pp": people_phrase,
             "dt": lambda: "{diet:%s} %s" % (R(["veg", "pure veg", "vegetarian", "jain", "vegan"]), dish_span()) if random.random() < 0.6 else "{diet:%s}" % R(["veg", "vegetarian", "jain"]),
             "ex": lambda: "{exclude:%s}" % R(FOOD[:30] + ["paneer", "chicken", "egg", "mushroom", "fish"]),
             "sm": lambda: "{spice_max:%s}" % R(SPICE_MAX), "dg": lambda: "{diet:%s}" % R(["veg", "vegetarian", "pure veg"]),
             "bad": lambda: R(["3.8", "3.9", "4.1", "3.5", "4.2", "4.3"]), "mm": lambda: str(R([32, 35, 38, 40, 45])),
             "r": lambda: "{relax:%s}" % R(sum(RELAXW.values(), []))}
    def sub(m):
        return fills[m.group(1)]()
    return re.sub(r"\{(pt|rt|mn|pp|dt|ex|sm|dg|bad|mm|r)\}", sub, text)


def constraint(kind=None):
    k = kind or R(["rating", "price_total", "price_total", "minutes", "people", "spice_max", "spice_min", "diet", "diet", "tag", "sort",
                   "exclude", "price_item", "count", "size", "min_total"])
    if k == "rating":
        return rating_phrase()
    if k == "price_total":
        return price_total_phrase()
    if k == "price_item":
        return price_item_phrase()
    if k == "min_total":
        return min_total_phrase()
    if k == "minutes":
        return minutes_phrase()
    if k == "people":
        return people_phrase()
    if k == "spice_max":
        return "{spice_max:%s}" % R(SPICE_MAX)
    if k == "spice_min":
        return "{spice_min:%s}" % R(SPICE_MIN)
    if k == "diet":
        return "{diet:%s}" % R(DIET)
    if k == "tag":
        return "{tag:%s}" % R(R(list(TAGW.values())))
    if k == "sort":
        return R(["{sort:%s}", "the {sort:%s} one", "sort by %s", "{sort:%s} first", "show {sort:%s}"]).replace("sort by %s", "sort by {sort:%s}") % R(R(list(SORTW.values())))
    if k == "exclude":
        w = R(FOOD + FOOD2 + ["paneer", "chicken", "egg", "mushroom"])
        return R([f"no {{exclude:{w}}}", f"without {{exclude:{w}}}", f"not {{exclude:{w}}}", f"except {{exclude:{w}}}", f"avoid {{exclude:{w}}}",
                  f"anything but {{exclude:{w}}}", f"{{exclude:{w}}} nahi", f"no {{exclude:{w}}} please", f"skip {{exclude:{w}}}", f"but not {{exclude:{w}}}"])
    if k == "count":
        n = R(["2", "3", "4", "5", "two", "three", "five"])
        return R([f"show {{count:{n}}} options", f"{{count:{n}}} options", f"give me {{count:{n}}} choices", f"top {{count:{n}}}", f"{{count:{n}}} picks"])
    if k == "size":
        return R(["{size:%s} size", "a {size:%s} one", "{size:%s}"]) % R(SIZEW)
    raise ValueError(k)


def join(parts):
    out = parts[0]
    for p in parts[1:]:
        out += R([" ", " ", ", ", " and ", " with ", " & ", ", also ", " but ", " aur "]) + p
    return out


# ---------------------------------------------------------------------------------------------------------------
# Contexts (what the model sees besides the message): the Ask so far, cards on screen, a live offer, a bill
# ---------------------------------------------------------------------------------------------------------------

def context(offer=None, screen=None, ask=None, bill=None):
    if screen is None:
        screen = R([0, 1, 3, 3, 3, 2])
    if offer is None:
        offer = screen > 0 and random.random() < 0.6
    if bill is None:
        bill = random.random() < 0.08
    a = ask if ask is not None else " ".join(random.sample(["burger", "veg", "biryani", "rating 4", "under 300", "30 min", "for 2", "mild", "pizza", "spicy", "paneer", "cheapest"], R([0, 0, 1, 2, 3])))
    return f"ask {a or 'none'} ; screen {screen} ; offer {'yes' if offer else 'no'} ; bill {'yes' if bill else 'no'}"


# ---------------------------------------------------------------------------------------------------------------
# Rows
# ---------------------------------------------------------------------------------------------------------------

def row(text, intent, flags=(), ctx=None, src="tpl"):
    return {"text": text, "intent": intent, "flags": [f for f in flags], "ctx": ctx or context(), "src": src}


def gen_yes(bank):
    y = R(bank) + R(YES_TAIL)
    if random.random() < 0.15:
        y = R(bank) + R([", ", " ", " - "]) + R(bank)
    if random.random() < 0.6:
        ctx = context(offer=True, screen=R([1, 3, 3]))
    elif random.random() < 0.5:
        ctx = context(offer=False, screen=R([1, 3]))
    else:
        # A yes with nothing on screen means nothing: "other" (the merge also requires a live offer).
        return row(y, "other", ctx=context(offer=False, screen=0, bill=False))
    return row(y, "yes", ctx=ctx)


def gen_no(bank):
    return row(R(bank) + R(["", "", " please", " yaar", " bhai"]), "no", ctx=context(screen=R([1, 3])))


def gen_pick(verbs):
    n = R([1, 1, 2, 2, 3, -1])
    p = R(PICK[n])
    t = R(verbs).replace("{p}", p)
    if random.random() < 0.2:
        t = R(["yes ", "haan ", "ok ", "hmm ", ""]) + t
    screen = 3 if n != 3 or random.random() < 0.9 else 2
    if screen == 0:
        return row(t, "other")
    lab = {1: "pick1", 2: "pick2", 3: "pick3", -1: "picklast"}[n]
    return row(t, lab, ctx=context(screen=screen))


def gen_question(bank):
    t = R(bank)
    if not t.endswith("?") and random.random() < 0.4:
        t += "?"
    return row(t, "question", flags=["question"], ctx=context(screen=R([1, 3, 3])))


def gen_other(bank):
    return row(R(bank), "other", ctx=context())


def gen_tempt():
    r = random.random()
    if r < 0.4:
        return row(C(R(TEMPT_REFINE)), "refine", ctx=context(offer=True, screen=R([1, 3])))
    if r < 0.7:
        t = R(TEMPT_QUESTION)
        return row(t, "question", flags=["question"], ctx=context(offer=True, screen=R([1, 3])))
    if r < 0.85:
        return row(R(TEMPT_OTHER), "other", ctx=context(offer=True, screen=R([1, 3])))
    return row(R(TEMPT_NO), "no", ctx=context(offer=True, screen=R([1, 3])))


def gen_new():
    parts = []
    k = R([0, 1, 1, 1, 2, 2, 3])
    kinds = random.sample(["rating", "price_total", "minutes", "people", "spice_max", "spice_min", "tag", "sort", "exclude", "price_item", "count", "size", "min_total"], k)
    dish = dish_span()
    if random.random() < 0.35:
        dish = "{diet:%s} %s" % (R(DIET), dish)
    if random.random() < 0.15:
        dish = "{spice_min:%s} %s" % (R(["spicy", "teekha", "extra spicy"]), dish)
    parts = [dish] + [constraint(x) for x in kinds]
    if random.random() < 0.5 and len(parts) > 1:
        first, rest = parts[0], parts[1:]
        random.shuffle(rest)
        parts = [first] + rest
    t = R(NEW_PRE) + join(parts) + R(NEW_POST)
    if random.random() < 0.08:
        t = R(["ok ", "hmm ", "so ", "accha ", "and "]) + t
    return row(t, "new_search", ctx=context(screen=R([0, 0, 3])))


def gen_refine():
    r = random.random()
    if r < 0.45:
        k = R([1, 1, 1, 2])
        t = join([constraint() for _ in range(k)])
        t = R(["", "", "only ", "make it ", "something ", "now ", "ok ", "and ", "also ", "but "]) + t + R(["", "", " only", " please", " pls", " chahiye", " wala"])
    elif r < 0.65:
        t = R(REFINE_SOLO) + R(["", " please", " pls", " yaar", " wala", " one"])
    elif r < 0.85:
        t = C(R(RELAX_NAME))
    else:
        t = R(["same but ", "same thing ", "this but ", "make it "]) + constraint(R(["people", "spice_max", "diet", "price_total", "size"]))
    return row(t, "refine", ctx=context(screen=R([1, 3, 3])))


def gen_correction():
    t = C(R(CORRECT))
    return row(t, "refine", flags=["correction"], ctx=context(screen=R([1, 3])))


def gen_relax_block():
    t = C(R(RELAX_BLOCK))
    return row(t, "refine", flags=["relax_blocking"], ctx=context(screen=R([0, 1])))


def gen_options_of():
    n = R(["2", "3", "4", "5", "two", "three", "few", "some", "more"])
    c = "{count:%s}" % n if n not in ("few", "some", "more") else n
    t = R([f"show me {c} options of {{d}}", f"{c} options for {{d}}", f"give me {c} {{d}} options", f"{c} {{d}} choices",
           f"list {c} {{d}} places", f"any {c} {{d}}", f"show {c} more {{d}}", f"{c} more options of {{d}}", f"suggest {c} {{d}}"])
    t = t.replace("{d}", dish_span())
    if random.random() < 0.4:
        t = join([t, constraint(R(["price_total", "rating", "diet", "minutes"]))])
    return row(t, "new_search", ctx=context(screen=R([0, 3])))


def gen_rambling():
    """Long voice-style messages: filler around a request."""
    base = gen_new() if random.random() < 0.7 else gen_refine()
    core, intent = base["text"], base["intent"]
    pre = R(["so um ", "okay so basically ", "hey so like ", "uh I was thinking ", "listen yaar ", "so my friends are coming over and ",
             "it's been a long day and ", "ok so I'm at home and ", "acha suno ", "bhai sun "])
    post = R(["", " if that's possible", " you know", " something like that", " whatever works", " thanks a lot", " na", " jo bhi ho"])
    return row(pre + core + post, intent, ctx=context(screen=R([0, 3])))


# ---------------------------------------------------------------------------------------------------------------
# Markup -> words + BIO tags
# ---------------------------------------------------------------------------------------------------------------
MARK = re.compile(r"\{(\w+):([^{}]*)\}")


def parse_markup(text):
    """Plain text and char spans [(start, end, slot)]."""
    out, spans, last = "", [], 0
    for m in MARK.finditer(text):
        out += text[last:m.start()]
        s = len(out)
        out += m.group(2)
        if m.group(1) not in SLOTS:
            raise ValueError(m.group(1))
        spans.append((s, len(out), m.group(1)))
        last = m.end()
    out += text[last:]
    return out, spans


def is_punct(ch):
    c = ord(ch)
    if 33 <= c <= 47 or 58 <= c <= 64 or 91 <= c <= 96 or 123 <= c <= 126:
        return True
    return unicodedata.category(ch).startswith("P")


def words_with_offsets(text):
    """BERT's basic split (as tokenize.ts basicWords), keeping char offsets."""
    out, cur, start = [], "", 0
    for i, ch in enumerate(text):
        if ch.isspace():
            if cur:
                out.append((cur, start))
            cur = ""
        elif is_punct(ch):
            if cur:
                out.append((cur, start))
            out.append((ch, i))
            cur = ""
        else:
            if not cur:
                start = i
            cur += ch
    if cur:
        out.append((cur, start))
    return out


def tag_words(text, spans):
    ws = words_with_offsets(text)
    tags = []
    for w, s in ws:
        lab = "O"
        for a, b, slot in spans:
            if a <= s < b:
                first = not any(a <= s2 < s for _, s2 in ws)
                lab = ("B-" if first else "I-") + slot
                break
        tags.append(lab)
    return [w for w, _ in ws], tags


# ---------------------------------------------------------------------------------------------------------------
# Noise: typos, sound-alikes, Hinglish spellings, no punctuation (on ~35% of rows; spans kept)
# ---------------------------------------------------------------------------------------------------------------
SOUND = {"paneer": ["panner", "paner", "pnr"], "biryani": ["biriyani", "briyani", "biryanee", "biriani"], "burger": ["burgr", "berger", "burgar"],
         "pizza": ["piza", "pizaa", "peetza"], "chicken": ["chiken", "chikken", "chkn"], "please": ["plz", "pls", "plis"], "order": ["ordr", "oder"],
         "rating": ["ratng", "reting", "ratings"], "under": ["undr", "unde"], "spicy": ["spicey", "spicy", "spicyy"], "haan": ["han", "haa", "ha"],
         "theek": ["thik", "tik", "theekh"], "hai": ["h", "he", "hain"], "karo": ["kro", "karoo"], "kar": ["kr"], "do": ["doo"], "with": ["wid", "wit"],
         "momos": ["momo", "mo mos"], "noodles": ["nudles", "noodels"], "masala": ["masaala", "masla"], "tikka": ["tika", "tikkah"],
         "delivery": ["delivry", "dilivery"], "minutes": ["mins", "minits"], "people": ["ppl", "peeps"], "vegetarian": ["vegeterian", "vegitarian"],
         "something": ["smthng", "somethin", "sumthing"], "cheaper": ["cheapr", "chepaer"], "yes": ["yas", "yess", "yea"], "okay": ["okey", "okai"],
         "dosa": ["dosai", "dossa"], "shawarma": ["shawarama", "shwarma"], "sandwich": ["sandwhich", "sanwich"], "four": ["for"], "two": ["to", "too"],
         "roll": ["rol", "rolll"], "naan": ["nan"], "kebab": ["kabab", "kebap"], "chahiye": ["chaiye", "chahie"], "wala": ["vala", "wla"],
         "mangwa": ["mangva", "mangawa"], "sasta": ["susta", "saste"], "teekha": ["tikha", "teeka"]}


def typo(w):
    if len(w) < 4 or not w.isalpha():
        return w
    i = random.randrange(1, len(w) - 1)
    r = random.random()
    if r < 0.3:
        return w[:i] + w[i + 1:]
    if r < 0.55:
        return w[:i] + w[i] + w[i:]
    if r < 0.8:
        return w[:i] + w[i + 1] + w[i] + w[i + 2:]
    return w[:i] + random.choice("aeiou") + w[i + 1:]


def noise_segment(s):
    def one(w):
        lw = w.lower()
        if lw in SOUND and random.random() < 0.35:
            return random.choice(SOUND[lw])
        if random.random() < 0.06:
            return typo(w)
        return w
    return re.sub(r"[A-Za-z]+", lambda m: one(m.group(0)), s)


def noise(text):
    # Apply inside and outside spans, keeping the markup.
    parts, last, out = [], 0, ""
    for m in MARK.finditer(text):
        out += noise_segment(text[last:m.start()])
        inner = noise_segment(m.group(2))
        out += "{%s:%s}" % (m.group(1), inner) if inner.strip() else m.group(2)
        last = m.end()
    out += noise_segment(text[last:])
    if random.random() < 0.4:
        out = re.sub(r"[,.!?;]", "", out) if "?" not in out or random.random() < 0.3 else out
    if random.random() < 0.3:
        out = out.lower()
    if random.random() < 0.1:
        out = out.upper() if random.random() < 0.3 else out.capitalize()
    return re.sub(r"\{(\w+):", lambda m: "{%s:" % m.group(1).lower(), out)


# ---------------------------------------------------------------------------------------------------------------

def split_bank(bank, dev_frac=0.15):
    b = bank[:]
    random.shuffle(b)
    k = max(1, int(len(b) * dev_frac))
    return b[k:], b[:k]


def finish(r, do_noise):
    t = r["text"]
    if do_noise:
        r = dict(r, flags=list(r["flags"]))
        t = noise(t)
        # "?" removed by noise from a question: it stays a question (that is the hard case).
    plain, spans = parse_markup(t)
    plain = re.sub(r"\s+", " ", plain).strip()
    if not plain:
        return None
    low = plain.lower()
    if any(f in low for f in FORBIDDEN):
        return None
    plain2, spans = parse_markup(re.sub(r"\s+", " ", t).strip())
    words, tags = tag_words(plain2, spans)
    if not words:
        return None
    # Auto-validate: every span's text exists in the plain text.
    for a, b, _ in spans:
        if not plain2[a:b].strip():
            return None
    return {"text": plain2, "ctx": r["ctx"], "intent": r["intent"], "flags": r["flags"], "words": words, "tags": tags, "src": r["src"]}


def build(n_train, seed):
    random.seed(seed)
    global MENU_NAMES
    names, _, _ = load_menu()
    MENU_NAMES = names
    yes_tr, yes_dev = split_bank(YES)
    no_tr, no_dev = split_bank(NO)
    q_tr, q_dev = split_bank(QUESTION)
    o_tr, o_dev = split_bank(OTHER)
    pv_tr, pv_dev = split_bank(PICK_VERB, 0.2)
    mix = [(gen_yes, 0.14), (gen_no, 0.06), (gen_pick, 0.08), (gen_question, 0.09), (gen_other, 0.06), (gen_tempt, 0.1),
           (gen_new, 0.22), (gen_refine, 0.12), (gen_correction, 0.05), (gen_relax_block, 0.04), (gen_rambling, 0.04), (gen_options_of, 0.03)]
    fns, ws = zip(*mix)

    def make(n, dev):
        rows = []
        while len(rows) < n:
            f = random.choices(fns, ws)[0]
            if f is gen_yes:
                r = f(yes_dev if dev else yes_tr)
            elif f is gen_no:
                r = f(no_dev if dev else no_tr)
            elif f is gen_question:
                r = f(q_dev if dev else q_tr)
            elif f is gen_other:
                r = f(o_dev if dev else o_tr)
            elif f is gen_pick:
                r = f(pv_dev if dev else pv_tr)
            else:
                r = f()
            x = finish(r, random.random() < 0.35)
            if x:
                if dev:
                    x["src"] = "dev"
                rows.append(x)
        return rows

    train = make(n_train, False)
    dev = make(max(2000, n_train // 10), True)
    seen = {(r["text"].lower(), r["ctx"]) for r in train}
    dev = [r for r in dev if (r["text"].lower(), r["ctx"]) not in seen]
    half = len(dev) // 2
    return train, dev[:half], dev[half:]


MENU_NAMES = []

if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "data", "gen")
    seed = int(sys.argv[2]) if len(sys.argv) > 2 else 26
    n = int(os.environ.get("N_TRAIN", "60000"))
    os.makedirs(out, exist_ok=True)
    train, dev_a, dev_b = build(n, seed)
    for name, rows in [("train", train), ("dev_a", dev_a), ("dev_b", dev_b)]:
        with open(os.path.join(out, f"{name}.jsonl"), "w") as f:
            for r in rows:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
    from collections import Counter
    print(json.dumps({"train": len(train), "dev_a": len(dev_a), "dev_b": len(dev_b), "intents": Counter(r["intent"] for r in train),
                      "bank_sizes": {"yes": len(YES), "no": len(NO), "question": len(QUESTION), "other": len(OTHER), "menu_names": len(MENU_NAMES)}}, indent=None))
