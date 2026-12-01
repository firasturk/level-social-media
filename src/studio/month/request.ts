/**
 * The Month screen's pure parts: what a typed request means (a number of posts named in it, last
 * month named in it), the brief sent to the planner, the "What's wrong?" chips with the instruction
 * each one falls back to, the keeper of what was typed but not sent, the feed's drag mapped to the
 * reorder route, and the few words the screen shows. Nothing here calls the server or touches the page.
 */
import type { IdeaProposal } from "@shared/research";
import { MAX_POST_COUNT, monthLabel } from "@shared/posts";

/* ── A number of posts named in the text ── */

const WORD_NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, eighteen: 18, twenty: 20,
  ثلاث: 3, ثلاثة: 3, اربع: 4, أربع: 4, اربعة: 4, أربعة: 4, خمس: 5, خمسة: 5, ست: 6, ستة: 6, سبع: 7, سبعة: 7, ثمان: 8, ثماني: 8, ثمانية: 8, تسع: 9, تسعة: 9, عشر: 10, عشرة: 10,
};
const POST_WORDS = "posts?|tiles?|pictures?|pics?|images?|designs?|منشورات|منشور|بوستات|بوست|صور|صورة|تصاميم|تصميم";
const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));

/**
 * The number of posts a request names ("12 posts: products and one offer", "٩ منشورات", "nine
 * posts"), or null when it names none. "post 5" is a post's number, never a count.
 */
export function postsNamed(text: string): number | null {
  const t = digits(text).toLowerCase();
  const byDigit = new RegExp(`(?<![\\d.])(\\d{1,2})\\s*(?:new |more |extra )?(?:${POST_WORDS})(?![a-z])`, "u").exec(t);
  if (byDigit) return clampCount(Number(byDigit[1]));
  const words = Object.keys(WORD_NUMBERS).join("|");
  const byWord = new RegExp(`(?<![\\p{L}])(${words})\\s+(?:new |more |extra )?(?:${POST_WORDS})(?![a-z])`, "u").exec(t);
  return byWord ? clampCount(WORD_NUMBERS[byWord[1]]) : null;
}
const clampCount = (n: number): number | null => (Number.isFinite(n) && n >= 1 ? Math.min(MAX_POST_COUNT, Math.round(n)) : null);

/** The posts an empty month is planned with when the request names no number: the nine tiles on the screen. */
export const DEFAULT_POSTS = 9;

/** The request asks for a month like the last one ("9 posts like October 2026", "like last month", "زي الشهر الماضي"). */
export function wantsLastMonth(text: string, lastMonth: string | null): boolean {
  if (!lastMonth) return false;
  const t = text.toLowerCase();
  const label = monthLabel(lastMonth).toLowerCase();
  const name = label.split(" ")[0];
  return t.includes(`like ${label}`) || t.includes(`like ${name}`) || /like last month|same as last month|زي الشهر الماضي|مثل الشهر الماضي/.test(t);
}

/**
 * What the planner is sent for an empty month: the words as typed, then one line that names the
 * client and the month, and the number of posts when the words name none. (The planner refuses a
 * request under 20 characters; the line also keeps a short request above that.)
 */
export function buildBrief(text: string, ctx: { client: string; month: string; count: number }): string {
  const typed = text.trim();
  const named = postsNamed(typed) !== null;
  return `${typed}\n\nFor ${ctx.client}, ${monthLabel(ctx.month)}.${named ? "" : ` ${ctx.count} post${ctx.count === 1 ? "" : "s"}.`}`;
}

/** The posts a reference grid's month gets: the number the words name, else the grid's own tiles. */
export function gridPostCount(text: string, gridTiles: number | null | undefined): number | undefined {
  return postsNamed(text) ?? (gridTiles && gridTiles > 0 ? Math.min(MAX_POST_COUNT, gridTiles) : undefined);
}

/* ── "What's wrong?" ── */

export type WrongKind = "physics" | "unreal" | "product" | "hands" | "text" | "colours" | "other";

/** The chips, in the order shown, each with the instruction used when the server's own is not at hand. */
export const WRONG_CHIPS: { label: string; kind: WrongKind }[] = [
  { label: "Lying or spilled", kind: "physics" },
  { label: "Looks unreal", kind: "unreal" },
  { label: "Wrong product", kind: "product" },
  { label: "Hands or faces", kind: "hands" },
  { label: "Text in the picture", kind: "text" },
  { label: "Not our colours", kind: "colours" },
];

const KEEP = "Keep the same product, composition and light.";
const FALLBACK_EDITS: Record<WrongKind, string> = {
  physics: `Fix the physics: every object stands upright and rests naturally on a surface; nothing lies on its side, tips over, floats or spills unless the idea asks for it. ${KEEP}`,
  unreal: `Make it read as a real photograph: true materials, believable light and shadows, real scale and proportions, no plastic or computer-made look. ${KEEP}`,
  product: "The product is wrong. Show exactly the client's real product as in its photo: the same shape, label, colours and proportions, with nothing invented or changed. Keep the rest of the picture as it is.",
  hands: `Fix the people: natural hands with five fingers each, natural faces and skin, nothing distorted, doubled or extra. ${KEEP}`,
  text: "Remove every word, letter, number and logo that was drawn into the picture itself; only the product's own real label stays. Keep everything else as it is.",
  colours: "Use the brand's own colours for the background and the props, and take out the colours that are not the brand's. Keep the same product and composition.",
  other: `Make this picture again with more care: a real, believable photograph of the same idea. ${KEEP}`,
};

/** The instruction for one kind of fault, written here: used when the server has no answer for it. */
export function fallbackEdit(kind: WrongKind, note?: string): string {
  const base = FALLBACK_EDITS[kind] ?? FALLBACK_EDITS.other;
  const extra = note?.trim();
  return extra ? `${base} ${extra}` : base;
}

/** The chip's kind by its label (null for a label that is not a chip). */
export function wrongKindOf(label: string): WrongKind | null {
  return WRONG_CHIPS.find((c) => c.label === label)?.kind ?? null;
}

/* ── What was typed or picked but not sent ── */

export interface PickedGrid {
  id: string;
  title: string;
  tiles: number;
  /** For the grid's picture (its address carries when it last changed). */
  updated: number;
}

export interface Unsent {
  /** The request box's words. */
  text: string;
  /** The reference grid attached to the request. */
  grid: PickedGrid | null;
  /** "Change the picture" words typed on a post and not sent, by post number. */
  edits: Record<string, string>;
}

export const NOTHING_UNSENT: Unsent = { text: "", grid: null, edits: {} };

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** One value per client and month in this tab's storage; unreadable or blocked storage reads as nothing kept. */
export function monthKeeper<T>(prefix: string, storage: Store | null) {
  const key = (client: string, month: string) => `${prefix}:${client}|${month}`;
  return {
    read(client: string, month: string): T | null {
      try {
        const raw = storage?.getItem(key(client, month));
        return raw ? (JSON.parse(raw) as T) : null;
      } catch {
        return null;
      }
    },
    write(client: string, month: string, value: T | null): void {
      try {
        if (value === null) storage?.removeItem(key(client, month));
        else storage?.setItem(key(client, month), JSON.stringify(value));
      } catch {
        /* private mode: nothing is kept */
      }
    },
  };
}

/** The keeper of the unsent request: empty words, no grid and no edits are not stored at all. */
export function draftKeeper(storage: Store | null) {
  const keep = monthKeeper<Unsent>("lsm-month-unsent", storage);
  return {
    read(client: string, month: string): Unsent {
      const v = keep.read(client, month);
      return { text: typeof v?.text === "string" ? v.text : "", grid: v?.grid?.id ? v.grid : null, edits: v?.edits && typeof v.edits === "object" ? v.edits : {} };
    },
    write(client: string, month: string, v: Unsent): void {
      const edits = Object.fromEntries(Object.entries(v.edits).filter(([, words]) => words.trim()));
      const empty = !v.text.trim() && !v.grid && !Object.keys(edits).length;
      keep.write(client, month, empty ? null : { text: v.text, grid: v.grid, edits });
    },
  };
}

/** A month being planned, so a reload in the middle shows it: what was asked, and when. */
export interface PlanningRun {
  kind: "brief" | "grid";
  at: number;
  text: string;
  grid: PickedGrid | null;
  count: number;
  /** "plan": the posts are being written; "make": they are written and their pictures are to be started. */
  step: "plan" | "make";
}

/** How long a planning run is waited for after a reload before the screen gives the request back. */
export const RUN_PATIENCE_MS = 150_000;

export const runKeeper = (storage: Store | null) => monthKeeper<PlanningRun>("lsm-month-run", storage);

/** A proposal waiting for its answer: the request it answers, the posts it is for, and the ideas turned down before it. */
export interface KeptProposal {
  text: string;
  count: number;
  proposal: IdeaProposal;
  avoid: string[];
}

export const proposalKeeper = (storage: Store | null) => monthKeeper<KeptProposal>("lsm-month-proposal", storage);

/* ── The feed's drag ── */

/**
 * A tile dropped onto another in a feed that shows the newest post first: the dragged post takes
 * the other's place and the posts between them move one place. Answers what the reorder route is
 * asked (`before` is the post it then stands before in the month's own order; null = the end), or
 * null when nothing moves.
 */
export function dropTarget(order: number[], from: number, onto: number): { index: number; before: number | null } | null {
  const plan = [...order].sort((a, b) => a - b);
  if (from === onto || !plan.includes(from) || !plan.includes(onto)) return null;
  if (from > onto) return { index: from, before: onto };
  const next = plan[plan.indexOf(onto) + 1];
  return { index: from, before: next ?? null };
}

/* ── The few words on the screen ── */

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "9 posts · 7 approved · 1 comment" */
export function countLine(posts: number, approved: number, comments: number): string {
  if (!posts) return "No posts yet";
  return [plural(posts, "post"), approved ? `${approved} approved` : "", comments ? plural(comments, "comment") : ""].filter(Boolean).join(" · ");
}

export type Phase = "research" | "last" | "grid" | "ideas" | "scenes" | "start";

/** What is happening while a month is planned, in plain words, with the seconds it has taken. */
export function phaseLine(phase: Phase, posts: number | null, seconds: number): string {
  const what =
    phase === "research" ? "Looking at Pinterest, Behance and Higgsfield for ideas" : phase === "last" ? "Starting from last month" : phase === "grid" ? "Reading the grid" : phase === "ideas" ? `Writing ${posts ? `${posts} ` : "the "}ideas` : phase === "scenes" ? "Setting each scene" : "Starting the pictures";
  return `${what}… ${Math.max(0, Math.round(seconds))}s`;
}

/** "Making pictures: 4 of 9" */
export function makingLine(done: number, of: number): string {
  return `Making pictures: ${Math.min(done, of)} of ${of}`;
}

/** What the system already has for this client, and the essentials it lacks. */
export function knownLine(
  client: { logo: boolean; colors: unknown[]; fonts?: { headline?: string; body?: string }; fontFiles?: unknown[] },
  facts: { products: number; lastMonth: string | null },
): { known: string[]; missing: string[] } {
  const known: string[] = [];
  const missing: string[] = [];
  if (client.logo) known.push("logo");
  else missing.push("logo");
  if (client.colors.length) known.push(plural(client.colors.length, "brand colour"));
  else missing.push("brand colours");
  if (client.fonts?.headline || client.fonts?.body || client.fontFiles?.length) known.push("fonts");
  if (facts.products) known.push(plural(facts.products, "product photo"));
  if (facts.lastMonth) known.push(`${monthLabel(facts.lastMonth).split(" ")[0]}'s look`);
  return { known, missing };
}

export interface Suggestion {
  label: string;
  /** The words put in the request box; absent for a suggestion that opens something instead. */
  text?: string;
  opens?: "grid";
}

/** Three one-tap ways to start an empty month, from what is known. */
export function suggestions(lastMonth: string | null): Suggestion[] {
  const first = lastMonth ? `9 posts like ${monthLabel(lastMonth)}` : "9 posts: our best products";
  const second = "12 posts: products and one offer";
  return [{ label: first, text: first }, { label: second, text: second }, { label: "Follow a grid", opens: "grid" }];
}

/** The month before or after ("2026-12" → "2027-01"). */
export function stepMonth(month: string, by: number): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return month;
  const d = new Date(Number(m[1]), Number(m[2]) - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Arabic (or another right-to-left script) leads the text: it is set right to left in Tajawal. */
export function isRtl(text: string | null | undefined): boolean {
  return /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test((text ?? "").trim().slice(0, 40));
}
