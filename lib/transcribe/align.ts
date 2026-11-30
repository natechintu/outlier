/**
 * Exact word starts for English, the way WhisperX gets them: Whisper decides
 * what was said, and a small wav2vec2 model, which hears letters 50 times a
 * second, decides when. Whisper's own word times come from its attention and
 * run 0.1-0.3s late; snapping them to loudness (./audio.ts) fixes the words
 * that follow a pause, but fast voiceover has no pauses to find.
 *
 * Measured against voices with known word starts (Windows' speech voices at
 * several speeds, with and without a music bed, and an AI voiceover's own
 * timing file): within 50ms on 98-100% of words, against 58-80% with
 * snapping alone, and the late tail of 0.2s+ words is gone.
 */

/** wav2vec2 base fine-tuned on 960h of English speech, as ONNX. */
export const ALIGN_MODEL = "Xenova/wav2vec2-base-960h";

/** The model's alphabet, by id: CTC blank first, "|" between words. */
const VOCAB = ["<pad>", "<s>", "</s>", "<unk>", "|", ..."ETAONIHSRDLUMWCFGYPBVK'XJQZ"];
const ID = new Map(VOCAB.map((token, id) => [token, id]));
const BLANK = 0;
const WORD_GAP = ID.get("|")!;

/**
 * The model emits a letter a frame or two after its sound begins: on every test
 * voice the aligned starts ran 30-45ms late, steadily. Taken off every start.
 */
export const ALIGN_LEAD_SECONDS = 0.04;

/** A word's letters in the model's alphabet; empty for words it can't spell ("2026", "%"). */
export function spell(word: string): number[] {
  return [...word.toUpperCase().replace(/[’‘]/g, "'")].flatMap((c) => {
    const id = c === "|" ? undefined : ID.get(c);
    return id === undefined ? [] : [id];
  });
}

/**
 * Viterbi alignment of a token sequence to CTC log-probabilities (frames x
 * vocab, row-major): the frame where each token is first heard, or null when
 * the sequence can't fit (too many letters for the audio).
 */
export function forcedAlign(logp: Float32Array, frames: number, vocab: number, tokens: readonly number[], blank = BLANK): number[] | null {
  const count = tokens.length;
  const states = 2 * count + 1;
  if (count === 0 || frames < count) return null;
  const label = (s: number) => (s % 2 === 0 ? blank : tokens[(s - 1) / 2]!);
  const NEG = -1e30;
  let prev = new Float64Array(states).fill(NEG);
  let cur = new Float64Array(states);
  // Which state each one came from, one byte per frame and state: stay, one back, or two back.
  const back = new Uint8Array(frames * states);
  prev[0] = logp[label(0)]!;
  prev[1] = logp[label(1)]!;
  for (let t = 1; t < frames; t += 1) {
    const row = t * vocab;
    for (let s = 0; s < states; s += 1) {
      let best = prev[s]!;
      let from = 0;
      if (s >= 1 && prev[s - 1]! > best) {
        best = prev[s - 1]!;
        from = 1;
      }
      // A letter can follow the one before it directly unless they're the same letter ("ll" needs a blank between).
      if (s >= 2 && s % 2 === 1 && label(s) !== label(s - 2) && prev[s - 2]! > best) {
        best = prev[s - 2]!;
        from = 2;
      }
      cur[s] = best + logp[row + label(s)]!;
      back[t * states + s] = from;
    }
    [prev, cur] = [cur, prev];
  }
  let s = prev[states - 2]! > prev[states - 1]! ? states - 2 : states - 1;
  if (prev[s]! <= NEG / 2) return null;
  const first = new Array<number>(count).fill(-1);
  for (let t = frames - 1; t >= 0; t -= 1) {
    if (s % 2 === 1) first[(s - 1) / 2] = t;
    if (t > 0) s -= back[t * states + s]!;
  }
  return first.every((f) => f >= 0) ? first : null;
}

/** Log-softmax of raw CTC logits, row by row. */
export function logSoftmax(logits: Float32Array, frames: number, vocab: number): Float32Array {
  const out = new Float32Array(frames * vocab);
  for (let t = 0; t < frames; t += 1) {
    const row = t * vocab;
    let max = -Infinity;
    for (let v = 0; v < vocab; v += 1) max = Math.max(max, logits[row + v]!);
    let sum = 0;
    for (let v = 0; v < vocab; v += 1) sum += Math.exp(logits[row + v]! - max);
    const lse = max + Math.log(sum);
    for (let v = 0; v < vocab; v += 1) out[row + v] = logits[row + v]! - lse;
  }
  return out;
}

/**
 * When each word starts within one piece of audio, in seconds from the piece's
 * start, or null for a word the model can't spell. Null altogether when the
 * piece won't align.
 */
export function wordStarts(logp: Float32Array, frames: number, vocab: number, secondsPerFrame: number, words: readonly string[]): (number | null)[] | null {
  const tokens: number[] = [];
  const owner: number[] = [];
  for (const [i, word] of words.entries()) {
    const letters = spell(word);
    if (letters.length === 0) continue;
    if (tokens.length > 0) {
      tokens.push(WORD_GAP);
      owner.push(-1);
    }
    for (const letter of letters) {
      tokens.push(letter);
      owner.push(i);
    }
  }
  const first = forcedAlign(logp, frames, vocab, tokens);
  if (!first) return null;
  const starts: (number | null)[] = words.map(() => null);
  for (const [k, i] of owner.entries()) {
    if (i >= 0 && starts[i] === null) starts[i] = first[k]! * secondsPerFrame;
  }
  return starts;
}

/**
 * Put aligned starts (already in whole-recording seconds, lead applied) on the
 * words, keeping them in order and every word on screen at least a moment.
 * Words without one keep the start they had.
 */
export function applyStarts<T extends { start: number; end: number }>(words: readonly T[], starts: readonly (number | null)[]): T[] {
  const out = words.map((w, i) => ({ ...w, start: Math.max(0, starts[i] ?? w.start) }));
  for (let i = 1; i < out.length; i += 1) out[i]!.start = Math.max(out[i]!.start, out[i - 1]!.start + 0.03);
  for (let i = 0; i < out.length; i += 1) {
    const word = out[i]!;
    const next = out[i + 1]?.start ?? Infinity;
    // A start that moved past the word's old end: give it a short span, never into the next word.
    if (word.end < word.start + 0.05) word.end = Math.min(next, word.start + 0.2);
    if (word.end > next) word.end = next;
  }
  return out;
}
