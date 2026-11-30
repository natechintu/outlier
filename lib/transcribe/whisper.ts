import { join } from "node:path";
import { AppError } from "@/lib/core/errors";
import { createLogger } from "@/lib/core/logger";
import { ALIGN_LEAD_SECONDS, ALIGN_MODEL, applyStarts, logSoftmax, wordStarts } from "./align";
import { SAMPLE_RATE, snapToAudio, splitAtPauses, type AudioPiece } from "./audio";
import type { TimedWord } from "./captions";

const log = createLogger({ module: "transcribe.whisper" });

/**
 * Whisper base, run on the server's own CPU: nothing to pay per use. Measured
 * 30s of voiceover in ~6s and ~0.9 GB; small read the same test no better in
 * 15s and 1.6 GB, too much next to the app under its 3 GB limit. The
 * `_timestamped` export carries the attention needed for word timings.
 */
const MODEL = "onnx-community/whisper-base_timestamped";

/** Half the box's six cores: the site, the scraper and Postgres keep the rest. */
const THREADS = 3;

/** Let the model go after this long unused, giving its memory back. */
const IDLE_UNLOAD_MS = 20 * 60_000;

/** Files waiting behind the one being read; past this people are told to try again shortly. */
const MAX_WAITING = 4;

interface WordChunk {
  text: string;
  timestamp: [number, number | null];
}

type Recognizer = ((audio: Float32Array, options: Record<string, unknown>) => Promise<{ text: string; chunks?: WordChunk[] }>) & {
  dispose(): Promise<void>;
};

/** The aligning model: CTC log-probabilities for a piece of audio, 50 frames a second. */
interface Aligner {
  logProbs(audio: Float32Array): Promise<{ logp: Float32Array; frames: number; vocab: number }>;
  dispose(): Promise<void>;
}

/** Only English has an aligning model here; other languages keep the snapped Whisper times. */
const ALIGNED_LANGUAGES = new Set(["en"]);

/** An aligned start this far from Whisper's (snapped) one means the two models heard different things: keep Whisper's. */
const MAX_ALIGN_MOVE_SECONDS = 0.6;

export interface Transcript {
  text: string;
  words: TimedWord[];
  seconds: number;
}

/**
 * One file at a time, the model loaded on first use. A second file waits its
 * turn rather than running alongside: two at once would take as long in total
 * and double the memory.
 */
export class WhisperEngine {
  private recognizer: Promise<Recognizer> | null = null;
  private aligner: Promise<Aligner> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private waiting = 0;
  private idleTimer: NodeJS.Timeout | null = null;

  constructor(private readonly cacheDir: string = process.env.WHISPER_CACHE_DIR ?? join(process.cwd(), ".cache", "whisper")) {}

  /** How many files are ahead of a new one. */
  get busy(): number {
    return this.waiting;
  }

  async transcribe(samples: Float32Array, options: { language?: string } = {}): Promise<Transcript> {
    if (this.waiting > MAX_WAITING) {
      throw new AppError("RATE_LIMITED", "A lot of people are transcribing right now. Try again in a minute.", { expose: true, retryable: true });
    }
    this.waiting += 1;
    const run = this.queue.then(() => this.read(samples, options));
    this.queue = run.catch(() => {});
    try {
      return await run;
    } finally {
      this.waiting -= 1;
      this.scheduleUnload();
    }
  }

  private async read(samples: Float32Array, { language }: { language?: string }): Promise<Transcript> {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    const recognize = await this.load();
    const started = Date.now();
    const words: TimedWord[] = [];
    // Which piece each word came from, so the aligner reads the same stretch of audio Whisper did.
    const pieceOf: number[] = [];
    const text: string[] = [];
    const pieces = splitAtPauses(samples);
    for (const [index, piece] of pieces.entries()) {
      const out = await recognize(piece.samples, { return_timestamps: "word", ...(language ? { language, task: "transcribe" } : {}) });
      const end = piece.offset + piece.samples.length / SAMPLE_RATE;
      for (const chunk of out.chunks ?? []) {
        const [from, to] = chunk.timestamp;
        const word = chunk.text.trim();
        if (!word) continue;
        const start = piece.offset + (from ?? 0);
        words.push({ text: word, start, end: Math.min(to === null ? end : piece.offset + to, end) });
        pieceOf.push(index);
      }
      if (out.text.trim()) text.push(out.text.trim());
    }
    const snapped = snapToAudio(samples, words);
    let timed = snapped;
    let aligned = 0;
    if (ALIGNED_LANGUAGES.has(language ?? "en") && snapped.length > 0) {
      try {
        ({ words: timed, aligned } = await this.align(pieces, pieceOf, snapped));
      } catch (error) {
        // Captions a little late beat no captions: keep the snapped times.
        log.warn("word alignment failed, keeping Whisper's times", { error });
      }
    }
    const seconds = samples.length / SAMPLE_RATE;
    log.info("transcribed", { seconds: Math.round(seconds), took: Date.now() - started, words: words.length, aligned });
    return { text: text.join(" "), words: timed, seconds };
  }

  /** Each word's start from the aligning model, piece by piece; words it can't place keep their snapped start. */
  private async align(pieces: readonly AudioPiece[], pieceOf: readonly number[], words: readonly TimedWord[]): Promise<{ words: TimedWord[]; aligned: number }> {
    const aligner = await this.loadAligner();
    const starts: (number | null)[] = words.map(() => null);
    for (const [index, piece] of pieces.entries()) {
      const ids = pieceOf.flatMap((p, i) => (p === index ? [i] : []));
      if (ids.length === 0) continue;
      const { logp, frames, vocab } = await aligner.logProbs(piece.samples);
      const found = wordStarts(logp, frames, vocab, piece.samples.length / SAMPLE_RATE / frames, ids.map((i) => words[i]!.text));
      if (!found) continue;
      for (const [k, i] of ids.entries()) {
        const at = found[k];
        if (at === null || at === undefined) continue;
        const start = piece.offset + at - ALIGN_LEAD_SECONDS;
        if (Math.abs(start - words[i]!.start) <= MAX_ALIGN_MOVE_SECONDS) starts[i] = start;
      }
    }
    return { words: applyStarts(words, starts), aligned: starts.filter((s) => s !== null).length };
  }

  private loadAligner(): Promise<Aligner> {
    this.aligner ??= (async () => {
      const started = Date.now();
      const { AutoModelForCTC, AutoProcessor, env } = await import("@huggingface/transformers");
      env.cacheDir = this.cacheDir;
      const processor = (await AutoProcessor.from_pretrained(ALIGN_MODEL)) as unknown as (audio: Float32Array) => Promise<Record<string, unknown>>;
      const model = (await AutoModelForCTC.from_pretrained(ALIGN_MODEL, {
        dtype: "q8",
        session_options: { intraOpNumThreads: THREADS, interOpNumThreads: 1 },
      })) as unknown as ((inputs: Record<string, unknown>) => Promise<{ logits: { dims: number[]; data: Float32Array } }>) & { dispose(): Promise<unknown> };
      log.info("aligner loaded", { model: ALIGN_MODEL, took: Date.now() - started });
      return {
        logProbs: async (audio: Float32Array) => {
          const { logits } = await model(await processor(audio));
          const [, frames = 0, vocab = 0] = logits.dims;
          return { logp: logSoftmax(logits.data, frames, vocab), frames, vocab };
        },
        dispose: async () => {
          await model.dispose();
        },
      };
    })().catch((error: unknown) => {
      this.aligner = null;
      throw error;
    });
    return this.aligner;
  }

  private load(): Promise<Recognizer> {
    this.recognizer ??= (async () => {
      const started = Date.now();
      const { pipeline, env } = await import("@huggingface/transformers");
      env.cacheDir = this.cacheDir;
      const recognizer = (await pipeline("automatic-speech-recognition", MODEL, {
        dtype: "q8",
        session_options: { intraOpNumThreads: THREADS, interOpNumThreads: 1 },
      })) as unknown as Recognizer;
      log.info("whisper loaded", { model: MODEL, took: Date.now() - started });
      return recognizer;
    })().catch((error: unknown) => {
      this.recognizer = null;
      log.error("whisper failed to load", { error });
      throw new AppError("UPSTREAM_ERROR", "Transcription isn't available right now. Try again in a few minutes.", { expose: true, retryable: true, cause: error });
    });
    return this.recognizer;
  }

  private scheduleUnload(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.waiting > 0 || !this.recognizer) return;
    this.idleTimer = setTimeout(() => {
      const loaded = this.recognizer;
      if (!loaded || this.waiting > 0) return;
      this.recognizer = null;
      void loaded.then((r) => r.dispose()).catch(() => {});
      const aligner = this.aligner;
      this.aligner = null;
      void aligner?.then((a) => a.dispose()).catch(() => {});
      log.info("whisper unloaded after idle");
    }, IDLE_UNLOAD_MS);
    this.idleTimer.unref();
  }
}
