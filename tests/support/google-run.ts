/**
 * A month of posts on the synchronous Google path, driven end to end over the fakes: a mocked
 * vendor answers the picture requests and the review's vision calls (both go to the same
 * Interactions endpoint and are told apart by what they ask for). Nothing leaves the process: any
 * other call fails the test.
 */
import { vi } from "vitest";
import { advanceBatch } from "../../server/engine";
import { approveSpend } from "../../server/spend";
import { GOOGLE_KEY_SETTING, setSetting } from "../../server/settings";
import { postConfig } from "../../shared/config";
import type { PostBrief } from "../../shared/posts";
import type { QA } from "../../shared/types";
import { fakeEnv } from "./fakes";

export type RunEnv = ReturnType<typeof fakeEnv>;

/** What the reviewer answers when nothing is wrong. */
export const CLEAN_REVIEW = {
  productSame: true,
  productIssue: "",
  sizeRight: true,
  invented: "",
  text: "",
  bag: false,
  foreign: [] as string[],
  people: "",
  tile: "",
  aiLook: "",
  staging: "",
  idea: "",
  physics: "",
  brand: "",
  faces: [] as unknown[],
};

export const baseBrief: PostBrief = {
  post: true,
  index: 1,
  type: "product",
  title: "Mango on the paddle",
  brief: "The mango shake on a wooden paddle beside orange sunglasses.",
  palette: [],
  style: "",
  theme: "",
  format: "4:5",
  ref: "",
  refIsSource: false,
  hasProduct: true,
  product: "mango shake: a clear cup filled with a mango drink, open at the top",
  sellsDrinks: true,
};

/** A running month of `posts` queued pictures on `model`, with its client, product photo and budget. */
export async function seedMonth(posts: number, opts: { model?: string; brief?: Partial<PostBrief>; config?: Record<string, unknown> } = {}): Promise<RunEnv> {
  const env = fakeEnv();
  await setSetting(env, GOOGLE_KEY_SETTING, "test-google-key-not-real-0123456789");
  const t = Date.now();
  const config = postConfig("c1", "2026-11", {
    model: opts.model ?? "gemini-3-pro-image",
    plan: Array.from({ length: posts }, (_, i) => ({ index: i + 1, type: "product", title: `Post ${i + 1}`, brief: baseBrief.brief, product: "mango shake" }) as never),
    ...(opts.config ?? {}),
  });
  await env.DB.prepare("INSERT INTO users (id, email, name, password_hash, created) VALUES ('u1', 'u@test', 'U', 'x', ?)").bind(t).run();
  await env.DB.prepare("INSERT INTO clients (id, name, slug, status, created, updated) VALUES ('c1', 'Juice shop', 'juice-shop', 'active', ?, ?)").bind(t, t).run();
  await env.DB.prepare("INSERT INTO batches (id, owner, name, config, state, created, updated, client, month) VALUES ('b1', 'u1', 'November', ?, 'running', ?, ?, 'c1', '2026-11')")
    .bind(JSON.stringify(config), t, t)
    .run();
  await env.DB.prepare("INSERT INTO sources (id, batch, name, stem, key, mime, size, created) VALUES ('s1', 'b1', 'mango-shake.jpg', 'mango-shake', 'u1/b1/src/s1.jpg', 'image/jpeg', 10, ?)").bind(t).run();
  await env.BUCKET.put("u1/b1/src/s1.jpg", new TextEncoder().encode("the product photo").buffer as ArrayBuffer, { httpMetadata: { contentType: "image/jpeg" } });
  for (let i = 1; i <= posts; i++)
    await env.DB.prepare("INSERT INTO tasks (id, batch, source, card, status, prompt, brief, post, caption, preflight, updated) VALUES (?, 'b1', 's1', ?, 'queued', '', ?, ?, '{}', '{\"at\":1,\"notes\":[]}', ?)")
      .bind(`t${i}`, i, JSON.stringify({ ...baseBrief, ...(opts.brief ?? {}), index: i }), i, t)
      .run();
  await approveSpend(env, "b1", 10);
  return env;
}

export interface Vendor {
  /** The prompt of every picture request, in the order they were sent. */
  prompts: string[];
  /** The pictures attached to every picture request, each as the text of its bytes (the fakes store text), in the order sent. */
  attached: string[][];
  /** The instruction of every review, in the order they were asked. */
  reviews: string[];
  /** Every reading before paying (the preflight): its instruction and the pictures it was given. It finds nothing. */
  preflights: { instruction: string; attached: string[] }[];
  /** The most picture requests that were open at the same moment. */
  widest: number;
  /** How many picture requests are open now. */
  open: number;
  /** Every other address that was called (a test expects none). */
  other: string[];
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/**
 * The mocked Google: `picture(n)` may hold the n-th picture back (resolve it to answer), and
 * `review(n)` gives the n-th review's answer (a promise holds the review back).
 */
export function googleVendor(handlers: { picture?: (n: number) => Promise<void> | void; review?: (n: number, instruction: string) => Promise<unknown> | unknown } = {}): Vendor {
  const v: Vendor = { prompts: [], attached: [], reviews: [], preflights: [], widest: 0, open: 0, other: [] };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      // With a Google key the review also reads the picture for writing (OCR): it finds none here.
      if (url.startsWith("https://vision.googleapis.com/v1/images:annotate")) return json({ responses: [{}] });
      if (!url.endsWith("/v1beta/interactions")) {
        v.other.push(url);
        throw new Error(`A call the test did not expect: ${url}`);
      }
      const body = JSON.parse(String(init?.body)) as { input: { type: string; text?: string; data?: string }[]; response_format?: { type?: string } };
      const text = body.input[0]?.text ?? "";
      const attached = body.input.filter((x) => x.type === "image").map((x) => Buffer.from(x.data ?? "", "base64").toString("utf8"));
      // The reading before paying is a text call of its own: it is answered "nothing wrong" and kept apart from the reviews.
      if (body.response_format?.type !== "image" && text.includes("reading what an image engine is about to be paid to make")) {
        v.preflights.push({ instruction: text, attached });
        return json({ output_text: JSON.stringify({ ok: true, problems: [], scene: "", dropReference: false, note: "" }) });
      }
      if (body.response_format?.type === "image") {
        const n = v.prompts.push(text);
        v.attached.push(attached);
        v.open += 1;
        v.widest = Math.max(v.widest, v.open);
        try {
          await handlers.picture?.(n);
        } finally {
          v.open -= 1;
        }
        return json({ output_image: { data: Buffer.from(`picture ${n}`).toString("base64"), mime_type: "image/jpeg" } });
      }
      const n = v.reviews.push(text);
      return json({ output_text: JSON.stringify((await handlers.review?.(n, text)) ?? CLEAN_REVIEW) });
    }),
  );
  return v;
}

/** One driver pass that, like the client's tick, stays until every picture it started (and every refill) has settled. */
export async function drive(env: RunEnv): Promise<void> {
  const jobs: Promise<unknown>[] = [];
  await advanceBatch(env, "b1", { background: (p) => void jobs.push(p) });
  for (let i = 0; i < jobs.length; i++) await jobs[i].catch(() => {});
}

/** One pass that returns as soon as the pictures are sent; `settled()` waits for them afterwards. */
export async function pass(env: RunEnv): Promise<{ settled: () => Promise<void> }> {
  const jobs: Promise<unknown>[] = [];
  await advanceBatch(env, "b1", { background: (p) => void jobs.push(p) });
  return {
    settled: async () => {
      for (let i = 0; i < jobs.length; i++) await jobs[i].catch(() => {});
    },
  };
}

export interface TaskState {
  id: string;
  status: string;
  qa: QA | null;
  edit: string | null;
  auto_retries: number;
  output: string | null;
}

export async function tasksOf(env: RunEnv): Promise<TaskState[]> {
  const rows = (await env.DB.prepare("SELECT id, status, qa, edit, auto_retries, output FROM tasks WHERE batch = 'b1' ORDER BY card").all<{ id: string; status: string; qa: string | null; edit: string | null; auto_retries: number | null; output: string | null }>()).results;
  return rows.map((r) => ({ ...r, qa: r.qa ? (JSON.parse(r.qa) as QA) : null, auto_retries: r.auto_retries ?? 0 }));
}

export async function countOf(env: RunEnv, status: string): Promise<number> {
  return (await env.DB.prepare("SELECT COUNT(*) AS n FROM tasks WHERE batch = 'b1' AND status = ?").bind(status).first<{ n: number }>())!.n;
}

export async function stateOf(env: RunEnv): Promise<string> {
  return (await env.DB.prepare("SELECT state FROM batches WHERE id = 'b1'").first<{ state: string }>())!.state;
}

/** A promise with its resolver, to hold a vendor's answer back until the test lets it go. */
export function gate(): { wait: Promise<void>; open: () => void } {
  let open!: () => void;
  const wait = new Promise<void>((r) => (open = r));
  return { wait, open };
}
