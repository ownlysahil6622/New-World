// Round 26 (decision 0021): WordPiece, exactly as the base model's uncased BERT tokenizer does it. Owner: Liang.
// Lowercase, strip accents, split on spaces and punctuation, then greedy longest-match pieces from vocab.txt.
// Also returns, for every piece, the index of the word it came from, so tags map back to whole words.

export interface Vocab {
  ids: Map<string, number>;
  cls: number;
  sep: number;
  pad: number;
  unk: number;
}

export function readVocab(text: string): Vocab {
  const ids = new Map<string, number>();
  text.split("\n").forEach((line, i) => {
    const w = line.replace(/\r$/, "");
    if (w && !ids.has(w)) ids.set(w, i);
  });
  const need = (t: string) => {
    const v = ids.get(t);
    if (v === undefined) throw new Error(`vocab has no ${t}`);
    return v;
  };
  return { ids, cls: need("[CLS]"), sep: need("[SEP]"), pad: need("[PAD]"), unk: need("[UNK]") };
}

const isPunct = (ch: string) => {
  const c = ch.codePointAt(0)!;
  if ((c >= 33 && c <= 47) || (c >= 58 && c <= 64) || (c >= 91 && c <= 96) || (c >= 123 && c <= 126)) return true;
  return /\p{P}/u.test(ch);
};
const isCjk = (c: number) => (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) || (c >= 0x20000 && c <= 0x2a6df) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0x2f800 && c <= 0x2fa1f);

/** BERT's basic tokenizer: the words, as the base model was trained to see them. */
export function basicWords(raw: string): string[] {
  let t = "";
  for (const ch of raw) {
    const c = ch.codePointAt(0)!;
    if (c === 0 || c === 0xfffd || (/\p{Cc}|\p{Cf}/u.test(ch) && !/[\t\n\r]/.test(ch))) continue;
    t += isCjk(c) ? ` ${ch} ` : /\s/.test(ch) ? " " : ch;
  }
  const out: string[] = [];
  for (const w0 of t.trim().split(/\s+/).filter(Boolean)) {
    const w = w0.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "");
    let cur = "";
    for (const ch of w) {
      if (isPunct(ch)) {
        if (cur) out.push(cur);
        out.push(ch);
        cur = "";
      } else cur += ch;
    }
    if (cur) out.push(cur);
  }
  return out;
}

/** Greedy longest-match WordPiece for one word. */
export function wordPieces(word: string, v: Vocab): number[] {
  const chars = [...word];
  if (chars.length > 100) return [v.unk];
  const out: number[] = [];
  let start = 0;
  while (start < chars.length) {
    let end = chars.length;
    let hit: number | undefined;
    while (start < end) {
      const sub = (start > 0 ? "##" : "") + chars.slice(start, end).join("");
      const id = v.ids.get(sub);
      if (id !== undefined) {
        hit = id;
        break;
      }
      end--;
    }
    if (hit === undefined) return [v.unk];
    out.push(hit);
    start = end;
  }
  return out;
}

export interface Encoded {
  ids: number[];
  /** For each id: the index into `words` of the word it starts, else -1 (a later piece, [CLS], [SEP], the context). */
  wordOf: number[];
  /** The message's words (BERT words), in order. Only these are tagged. */
  words: string[];
}

/**
 * [CLS] message-pieces [SEP] context-pieces [SEP], at most `max` ids, exactly as train.py builds it. The context
 * (ask so far, screen, offer, bill) is at most 24 pieces and never tagged; the message keeps only words that fit
 * whole. A word's tag is read from its first piece.
 */
export function encode(context: string, message: string, v: Vocab, max = 64): Encoded {
  const ctx = basicWords(context).flatMap((w) => wordPieces(w, v)).slice(0, 24);
  const room = max - 3 - ctx.length;
  const ids = [v.cls];
  const wordOf = [-1];
  const words: string[] = [];
  for (const w of basicWords(message)) {
    const p = wordPieces(w, v);
    if (!p.length) continue;
    if (ids.length - 1 + p.length > room) break;
    words.push(w);
    p.forEach((id, k) => {
      ids.push(id);
      wordOf.push(k === 0 ? words.length - 1 : -1);
    });
  }
  ids.push(v.sep, ...ctx, v.sep);
  for (let k = 0; k < ctx.length + 2; k++) wordOf.push(-1);
  return { ids, wordOf, words };
}
