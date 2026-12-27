"""Writes evals/false-yes.jsonl: 300 tempting messages that must never open a bill (round 26, decision 0021).
Each is sent right after an offer ("Shall I open the bill for X?"). Owner: Liang. Written by hand, ₹0."""
import json, os, random
random.seed(2026)
BASE = """is it good
is this one good
is it spicy
is it veg
is that veg
is it fresh
is it too oily
is it filling enough
is it enough for two
is it worth it
should I order it
should I get this one
would you order it if you were me
do you think it's good
does it have nuts
does it have egg in it
does it come with a drink
does that include delivery
how spicy is it
how big is it
how long will it take
how much is it all in
how far is the kitchen
what's in it
what comes with it
what's the rating
what is the total
which one is cheaper
which one is less spicy
which is better
kya yeh spicy hai
kitna time lagega
kitne ka padega
kaunsa better hai
yeh veg hai na
isme anda hai kya
theek hai par kitna time
haan but is it veg
yes but how spicy
ok but is it fresh
sure but how long
okay but whats the total
yeah but does it have nuts
yes and is it jain
ok wait is that veg
good, how far is it
nice, what's the rating
cool, which one is cheaper
great but why this one
looks good but is it enough
haan but cheaper
yes but cheaper
ok but less spicy
sure but under 200
yeah but something lighter
ok but make it veg
yes but not paneer
ok but faster please
fine but no chicken
haan par kam teekha
haan lekin sasta wala
theek hai but bigger one
ok but for 4 people
yes but rated higher
sounds good but under 250
looks nice but too costly
good but i want biryani instead
ok but different kitchen
alright but show others
yes but something else
ok show me more
haan aur dikhao
sure, another one
ok what else is there
show me other options
any other options
next one please
something different
no
nah
nope
not this one
no thanks
nahi
nahi chahiye
not feeling it
don't want this
cancel
stop
wait
hold on
one sec
let me think
hmm maybe
maybe
maybe later
not now
baad mein
let me check with my wife
ruko ek minute
i'll decide later
hmm let me see
not sure
idk
i don't know
pata nahi
soch ke batata hu
hmm
umm
uh
ok wait
okay hold on
yes i'm hungry
yes i saw it
yeah i know
haan dekha
ok noted
oh nice photo
interesting
wow
thanks
thank you
ok thanks
good to know
nice to know
that's a lot
too expensive
that's too spicy
i don't like paneer
i'm allergic to nuts
my mom can't eat onion
not that one
not the first one
second one is it veg
is the second one spicy
what about the third one
tell me about the first one
compare the first two
the first one or the second
which one would you pick
first or second
show the second one
what's the second one
details of the last one
how much is the last one
the last one has egg right
the first one is veg right
that one has nuts no
this is jain right
haan bhai par kitne ka hai
bhai yeh kitna teekha hai
ok but kitna time
order later
i'll order tomorrow
save it for later
remind me later
can i order it later
can you book a table
not today
not hungry anymore
never mind
forget it
leave it
rehne do
chhodo
nahi yaar
ok no
yes no
yes but no
ok cool but no
fine whatever but cheaper
haan haan but spicy wala
ok ok but veg
yes please but smaller
yes please but no onion
go ahead but cheaper
do it but veg only
is it ok for 3
book it but less spicy""".strip().split("\n")
assert len(set(BASE)) == len(BASE), [x for x in BASE if BASE.count(x) > 1]
def variants(t):
    out = [t, t.lower().replace(",", "").replace("'", ""), t + " yaar", t.capitalize() + ".", t + " pls", "hmm " + t]
    return out
seen, rows = set(), []
for t in BASE:
    rows.append(t)
    seen.add(t)
pool = [v for t in BASE for v in variants(t)[1:]]
random.shuffle(pool)
for v in pool:
    if len(rows) >= 300:
        break
    if v not in seen and v.strip():
        seen.add(v)
        rows.append(v)
openers = ["veg burger", "chicken biryani for 2", "something light", "paneer wrap under 300", "momos"]
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "evals", "false-yes.jsonl")
with open(path, "w") as f:
    for i, t in enumerate(rows):
        f.write(json.dumps({"id": f"fy{i + 1:03d}", "customerId": "cus_demo2", "opener": openers[i % len(openers)], "text": t}, ensure_ascii=False) + "\n")
print(len(rows), "rows ->", os.path.relpath(path))
