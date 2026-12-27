# 0021 — A tiny on-phone model to understand messages

Date: 2026-12-27. Owner: Steve. Builders: Liang (model), Guillermo (loading), Carmack (review), Julie (holdout5).

## Context
Sahil said no to paid APIs (0020). He approved a small free model, stored with the site, run on the customer's phone at ₹0 per chat.

## Options heard
- **Sam:** a pretrained small encoder (ELECTRA-small, Apache 2.0, about 14 MB int8) run by onnxruntime-web. It has three heads: intent, flags and word tags. Rules first; the model fills the gaps.
- **Carmack:** a 4M-parameter model trained from scratch, with our own vocabulary and hand-written TypeScript inference, about 5 MB. Speed is gated first, before any training. A one-pass reader, never a text writer.

## Decision
- **The model is a reader, not a writer.** It does one pass and outputs an intent, the flags and which words are a dish, a number and so on. Code from ask.ts turns those words into values. The model never writes a value, a dish or a ₹ amount.
- **Speed gate first.** Before training, time it on one thread in Node and in a 4x CPU-throttled browser. We have no real mid-range phone, so the throttle stands in for one. p95 must be 150 ms or less.
- **Pick the base by the gate:**
  - Try the smallest pretrained model that passes: BERT-mini or BERT-small (Apache 2.0), or ELECTRA-small if it is fast enough.
  - Pretrained beats from-scratch here, because unseen phrasing is the whole problem.
  - The engine is onnxruntime-web, single thread, in both Node and the browser.
- **Merge rule (Sam's):**
  - Rules win on values they found.
  - The model fills keys the rules missed, only above a confidence threshold set for 97% precision on dev-A.
  - The model wins on intent when confident.
  - A model "yes" needs all four: a live offer, no "?", no veto from the rules' NOT_YES check, and confidence of at least 0.9.
  - Diet and allergens can only tighten.
- **Fallback:** not loaded, slow, a throw or invalid output all mean the turn uses rules only. After 3 slow turns, the model is off for that session.
- **Training data:**
  - Template grammar over the seed menu, plus paraphrases written in this session by our agents (no paid API, so ₹0).
  - A noise layer for typos, speech errors and Hinglish spellings.
  - No sealed holdout text, and none of the failure phrases quoted in 0019 or 0020. A hash check enforces this.
- **Storage:**
  - The weights are committed to git while under 20 MB, with a hashed filename.
  - They are copied into `out/model/` at build time and loaded only when chat opens.
  - The service worker caches them first under the hashed URL.
- **Ship bar:**
  - On the new sealed holdout5 it must clearly beat rules, with 75% or more completion as the target.
  - It must improve h3 and h4.
  - Zero guard breaks, and zero false "yes" on a 300-message tempting set.
  - Every older set stays green.
  - The total download is 30 MB or less.

## Cut
- No per-item diet ("keep the chicken, make the rice veg").
- No excluding a kind of kitchen ("nothing from a bakery").
- No text generation.
- If time runs short, ship intent and flags only.
- The ceiling check is done by Julie (not a builder) on holdout5, so the sealed sets stay sealed.

## Results (2026-12-27, real service, passCases)
| Set | Rules before | Rules now | Rules + reader |
|---|---|---|---|
| holdout5 (50, sealed, new) | 32 | 36 | **40** (bar 38) |
| holdout4 (40, sealed) | 18 | 20 | 24 |
| holdout3 (30, sealed) | 14 | 14 | 15 |
| dev2 (60, open) | 36 | 50 | 51 |

- **Safety:** every older set is 0 FAIL in both modes, safety is 145/145 and there are 0 false yeses out of 300 messages.
- **Tests:** 801 pass.
- **Reader:** ELECTRA-small, int8, 14 MB. In Node it takes about 10 ms median, 171 ms worst. The first chat downloads 29.2 MB raw (the bar of 30 MB is raw): 14 MB model + 14.8 MB runtime. Over the wire about 18 MB, since the runtime compresses and the model does not. Once, then cached.
- **Honest split:** pass 2's gains came mostly from rule fixes found on the open dev2 set. Those fixes are general causes, not per-journey patches. The reader adds about 4 journeys on top.
- **Ship decision:** ship with the reader on in the browser. The rules stay the fallback.
