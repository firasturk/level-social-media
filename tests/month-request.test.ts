import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_POST_COUNT } from "../shared/posts";

/**
 * The Month screen's pure parts (src/studio/month/request.ts); scripts/month-smoke.mjs walks the
 * screen itself. The tests are type-checked with the worker's files, which the browser code is not
 * part of: the module is loaded by its path and described here by what the tests use of it.
 */
type WrongKind = "physics" | "unreal" | "product" | "hands" | "text" | "colours" | "other";
interface Unsent {
  text: string;
  grid: { id: string; title: string; tiles: number; updated: number } | null;
  edits: Record<string, string>;
}
interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
interface MonthRequest {
  postsNamed(text: string): number | null;
  DEFAULT_POSTS: number;
  wantsLastMonth(text: string, lastMonth: string | null): boolean;
  buildBrief(text: string, ctx: { client: string; month: string; count: number }): string;
  gridPostCount(text: string, gridTiles: number | null | undefined): number | undefined;
  WRONG_CHIPS: { label: string; kind: WrongKind }[];
  fallbackEdit(kind: WrongKind, note?: string): string;
  wrongKindOf(label: string): WrongKind | null;
  NOTHING_UNSENT: Unsent;
  draftKeeper(storage: Store | null): { read(client: string, month: string): Unsent; write(client: string, month: string, v: Unsent): void };
  runKeeper(storage: Store | null): {
    read(client: string, month: string): { step: "plan" | "make" } | null;
    write(client: string, month: string, v: { kind: "brief" | "grid"; at: number; text: string; grid: null; count: number; step: "plan" | "make" } | null): void;
  };
  dropTarget(order: number[], from: number, onto: number): { index: number; before: number | null } | null;
  countLine(posts: number, approved: number, comments: number): string;
  phaseLine(phase: "research" | "last" | "grid" | "ideas" | "scenes" | "start", posts: number | null, seconds: number): string;
  makingLine(done: number, of: number): string;
  knownLine(client: { logo: boolean; colors: unknown[]; fonts?: { headline?: string; body?: string }; fontFiles?: unknown[] }, facts: { products: number; lastMonth: string | null }): { known: string[]; missing: string[] };
  suggestions(lastMonth: string | null): { label: string; text?: string; opens?: "grid" }[];
  stepMonth(month: string, by: number): string;
  isRtl(text: string | null | undefined): boolean;
}
const MODULE = "../src/studio/month/request";
const { buildBrief, countLine, DEFAULT_POSTS, draftKeeper, dropTarget, fallbackEdit, gridPostCount, isRtl, knownLine, makingLine, NOTHING_UNSENT, phaseLine, postsNamed, runKeeper, stepMonth, suggestions, wantsLastMonth, WRONG_CHIPS, wrongKindOf } = (await import(/* @vite-ignore */ MODULE)) as MonthRequest;

describe("a number of posts named in the request", () => {
  it("reads digits, words and Arabic before the word for posts", () => {
    expect(postsNamed("12 posts: products and one offer")).toBe(12);
    expect(postsNamed("9 posts like October 2026")).toBe(9);
    expect(postsNamed("nine posts for the summer drinks")).toBe(9);
    expect(postsNamed("we need 6 pictures and a reel")).toBe(6);
    expect(postsNamed("٩ منشورات عن العصائر")).toBe(9);
    expect(postsNamed("تسع منشورات للصيف")).toBe(9);
    expect(postsNamed("add 2 more posts")).toBe(2);
    expect(postsNamed("12 Posts")).toBe(12);
  });

  it("a post's own number is never a count, and no number is no count", () => {
    expect(postsNamed("make post 5 warmer")).toBeNull();
    expect(postsNamed("summer drinks, one offer")).toBeNull();
    expect(postsNamed("the offer is 20% off until the 15th")).toBeNull();
    expect(postsNamed("")).toBeNull();
  });

  it("stays inside what a month can hold", () => {
    expect(postsNamed("99 posts")).toBe(MAX_POST_COUNT);
    expect(postsNamed("0 posts")).toBeNull();
  });

  it("a reference grid gives its own tiles unless the words name a number", () => {
    expect(gridPostCount("", 9)).toBe(9);
    expect(gridPostCount("fresh and green", 12)).toBe(12);
    expect(gridPostCount("12 posts please", 9)).toBe(12);
    expect(gridPostCount("", 0)).toBeUndefined();
  });
});

describe("the brief sent to the planner", () => {
  it("keeps the words, names the client and the month, and adds the count only when none was named", () => {
    const short = buildBrief("summer drinks", { client: "Abu Saleh", month: "2027-08", count: DEFAULT_POSTS });
    expect(short.startsWith("summer drinks\n\n")).toBe(true);
    expect(short).toContain("For Abu Saleh, August 2027. 9 posts.");
    const named = buildBrief("12 posts: products and one offer", { client: "Abu Saleh", month: "2027-08", count: 12 });
    expect(named).toContain("For Abu Saleh, August 2027.");
    expect(named).not.toMatch(/\d+ posts\.$/);
  });

  it("is never under the planner's 20 characters, however short the request", () => {
    expect(buildBrief("drinks", { client: "A", month: "2027-08", count: 9 }).length).toBeGreaterThanOrEqual(20);
  });

  it("knows a request that asks for last month's look", () => {
    expect(wantsLastMonth("9 posts like November 2026", "2026-11")).toBe(true);
    expect(wantsLastMonth("9 posts like november", "2026-11")).toBe(true);
    expect(wantsLastMonth("same as last month", "2026-11")).toBe(true);
    expect(wantsLastMonth("9 posts like November 2026", null)).toBe(false);
    expect(wantsLastMonth("9 posts: our best products", "2026-11")).toBe(false);
  });
});

describe("What's wrong?", () => {
  it("each chip has its kind, in the owner's order", () => {
    expect(WRONG_CHIPS.map((c) => [c.label, c.kind])).toEqual([
      ["Lying or spilled", "physics"],
      ["Looks unreal", "unreal"],
      ["Wrong product", "product"],
      ["Hands or faces", "hands"],
      ["Text in the picture", "text"],
      ["Not our colours", "colours"],
    ]);
    expect(wrongKindOf("Lying or spilled")).toBe("physics");
    expect(wrongKindOf("Something else")).toBeNull();
  });

  it("every kind falls back to a real English instruction of its own", () => {
    const kinds: WrongKind[] = ["physics", "unreal", "product", "hands", "text", "colours", "other"];
    const edits = kinds.map((k) => fallbackEdit(k));
    for (const e of edits) {
      expect(e.length).toBeGreaterThan(60);
      expect(e).toMatch(/^[A-Z]/);
      expect(e).toMatch(/\.$/);
    }
    expect(new Set(edits).size).toBe(kinds.length);
    expect(fallbackEdit("physics")).toMatch(/upright/);
    expect(fallbackEdit("product")).toMatch(/real product/);
    expect(fallbackEdit("hands")).toMatch(/five fingers/);
    expect(fallbackEdit("text")).toMatch(/Remove every word/);
    expect(fallbackEdit("colours")).toMatch(/brand's own colours/);
    // The revise route takes at most 3,000 characters.
    for (const e of edits) expect(e.length).toBeLessThan(3000);
  });

  it("a note rides after the instruction; an unknown kind gets the general one", () => {
    expect(fallbackEdit("physics", "The cup is on its side.")).toMatch(/The cup is on its side\.$/);
    expect(fallbackEdit("nonsense" as WrongKind)).toBe(fallbackEdit("other"));
  });
});

/** A sessionStorage stand-in. */
function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

describe("what was typed but not sent", () => {
  it("is kept per client and month", () => {
    const store = memory();
    const keep = draftKeeper(store);
    keep.write("c1", "2026-12", { text: "9 posts: winter", grid: null, edits: {} });
    keep.write("c2", "2026-12", { text: "", grid: { id: "g1", title: "Mint grid", tiles: 9, updated: 5 }, edits: { "3": "bigger cup" } });
    expect(keep.read("c1", "2026-12").text).toBe("9 posts: winter");
    expect(keep.read("c1", "2027-01")).toEqual(NOTHING_UNSENT);
    expect(keep.read("c2", "2026-12")).toEqual({ text: "", grid: { id: "g1", title: "Mint grid", tiles: 9, updated: 5 }, edits: { "3": "bigger cup" } });
    // A second keeper over the same storage (the page after a reload) reads the same.
    expect(draftKeeper(store).read("c1", "2026-12").text).toBe("9 posts: winter");
  });

  it("nothing typed leaves nothing stored, and empty edits are dropped", () => {
    const store = memory();
    const keep = draftKeeper(store);
    keep.write("c1", "2026-12", { text: "hello", grid: null, edits: {} });
    expect(store.data.size).toBe(1);
    keep.write("c1", "2026-12", { text: "  ", grid: null, edits: { "2": " " } });
    expect(store.data.size).toBe(0);
    keep.write("c1", "2026-12", { text: "", grid: null, edits: { "2": "warmer", "4": "" } });
    expect(keep.read("c1", "2026-12").edits).toEqual({ "2": "warmer" });
  });

  it("blocked or broken storage reads as nothing kept and never throws", () => {
    expect(draftKeeper(null).read("c1", "2026-12")).toEqual(NOTHING_UNSENT);
    expect(() => draftKeeper(null).write("c1", "2026-12", { text: "x", grid: null, edits: {} })).not.toThrow();
    const broken = { getItem: () => "{not json", setItem: () => { throw new Error("full"); }, removeItem: () => { throw new Error("no"); } };
    expect(draftKeeper(broken).read("c1", "2026-12")).toEqual(NOTHING_UNSENT);
    expect(() => draftKeeper(broken).write("c1", "2026-12", { text: "x", grid: null, edits: {} })).not.toThrow();
  });

  it("a planning run is kept the same way, and cleared with null", () => {
    const store = memory();
    const runs = runKeeper(store);
    runs.write("c1", "2026-12", { kind: "brief", at: 10, text: "9 posts", grid: null, count: 9, step: "plan" });
    expect(runs.read("c1", "2026-12")?.step).toBe("plan");
    expect(runs.read("c1", "2026-11")).toBeNull();
    runs.write("c1", "2026-12", null);
    expect(runs.read("c1", "2026-12")).toBeNull();
  });
});

describe("a tile dragged onto another", () => {
  // The feed shows the newest post first: posts 1..5 are drawn 5, 4, 3, 2, 1.
  const order = [1, 2, 3, 4, 5];
  /** The month's order after the reorder route did what it was asked (its rule: the post stands before `before`, or last). */
  const after = (t: { index: number; before: number | null }) => {
    const rest = order.filter((i) => i !== t.index);
    const at = t.before === null ? rest.length : rest.indexOf(t.before);
    return [...rest.slice(0, at), t.index, ...rest.slice(at)];
  };
  const feed = (plan: number[]) => [...plan].reverse();

  it("takes the other tile's place in the feed, moving up", () => {
    const t = dropTarget(order, 2, 4)!;
    expect(t).toEqual({ index: 2, before: 5 });
    // Post 2 now stands where post 4 stood (second in the feed).
    expect(feed(after(t))).toEqual([5, 2, 4, 3, 1]);
  });

  it("takes the other tile's place in the feed, moving down", () => {
    const t = dropTarget(order, 4, 2)!;
    expect(t).toEqual({ index: 4, before: 2 });
    expect(feed(after(t))).toEqual([5, 3, 2, 4, 1]);
  });

  it("onto the first tile of the feed goes to the end of the month's order", () => {
    expect(dropTarget(order, 1, 5)).toEqual({ index: 1, before: null });
    expect(feed(after(dropTarget(order, 1, 5)!))[0]).toBe(1);
  });

  it("nothing moves onto itself or onto a post that is not there", () => {
    expect(dropTarget(order, 3, 3)).toBeNull();
    expect(dropTarget(order, 3, 9)).toBeNull();
    expect(dropTarget(order, 9, 3)).toBeNull();
  });
});

describe("the few words on the screen", () => {
  it("the count line", () => {
    expect(countLine(0, 0, 0)).toBe("No posts yet");
    expect(countLine(9, 7, 1)).toBe("9 posts · 7 approved · 1 comment");
    expect(countLine(1, 0, 2)).toBe("1 post · 2 comments");
    expect(countLine(9, 0, 0)).toBe("9 posts");
  });

  it("the status line says what is happening, with the seconds", () => {
    expect(phaseLine("research", 9, 12.4)).toBe("Looking at Pinterest, Behance and Higgsfield for ideas… 12s");
    expect(phaseLine("grid", 9, 12.2)).toBe("Reading the grid… 12s");
    expect(phaseLine("ideas", 9, 41)).toBe("Writing 9 ideas… 41s");
    expect(phaseLine("ideas", null, 3)).toBe("Writing the ideas… 3s");
    expect(phaseLine("last", 9, 2)).toBe("Starting from last month… 2s");
    expect(makingLine(4, 9)).toBe("Making pictures: 4 of 9");
    expect(makingLine(12, 9)).toBe("Making pictures: 9 of 9");
  });

  it("nothing technical is in any of them", () => {
    const words = [phaseLine("grid", 9, 1), phaseLine("ideas", 9, 1), phaseLine("scenes", 9, 1), phaseLine("start", 9, 1), phaseLine("last", 9, 1), makingLine(1, 2), ...WRONG_CHIPS.map((c) => c.label)].join(" ");
    expect(words).not.toMatch(/shot|preflight|engine|prompt|model|\$|credit/i);
  });

  it("what the system already has, and the essentials it lacks", () => {
    const full = knownLine({ logo: true, colors: [1, 2, 3, 4, 5, 6, 7], fonts: { headline: "Tajawal" }, fontFiles: [] }, { products: 12, lastMonth: "2026-11" });
    expect(full.known).toEqual(["logo", "7 brand colours", "fonts", "12 product photos", "November's look"]);
    expect(full.missing).toEqual([]);
    const bare = knownLine({ logo: false, colors: [], fonts: {}, fontFiles: [] }, { products: 0, lastMonth: null });
    expect(bare.known).toEqual([]);
    expect(bare.missing).toEqual(["logo", "brand colours"]);
  });

  it("three suggestions, from last month when there is one", () => {
    expect(suggestions("2026-11").map((s) => s.label)).toEqual(["9 posts like November 2026", "12 posts: products and one offer", "Follow a grid"]);
    expect(suggestions(null)[0].label).toBe("9 posts: our best products");
    expect(suggestions(null)[2]).toEqual({ label: "Follow a grid", opens: "grid" });
  });

  it("months step across a year, and Arabic is known", () => {
    expect(stepMonth("2026-12", 1)).toBe("2027-01");
    expect(stepMonth("2027-01", -1)).toBe("2026-12");
    expect(isRtl("قهوتك علينا")).toBe(true);
    expect(isRtl("Coffee on us")).toBe(false);
    expect(isRtl("")).toBe(false);
  });
});

describe("the Month screen is the studio for everyone; the old screens are an admin's fallback", () => {
  const work = readFileSync("src/studio/Workspace.tsx", "utf8");

  it("the workflow overlay opens only when an admin asked for the advanced workflow", () => {
    expect(work).toContain('const [advanced, setAdvanced] = useState(() => user.role === "admin" && advancedOpen());');
    expect(work).toContain('setAdvanced(on && user.role === "admin");');
    expect(work).toContain("{advanced && journey && stateReady && client && (");
    expect(work.match(/<Flow\n/g)).toHaveLength(1);
    expect(work).toContain("const monthView = !advanced && page === \"studio\" && !!client;");
  });

  it("only an admin is handed the way into it", () => {
    expect(work).toContain("onAdvanced={isAdmin ? () => openAdvanced(true) : undefined}");
    const screen = readFileSync("src/studio/month/MonthScreen.tsx", "utf8");
    expect(screen).toContain('...(p.onAdvanced ? [{ label: "Advanced workflow", onPick: p.onAdvanced }] : [])');
    expect(screen.match(/Advanced workflow/g)).toHaveLength(1);
  });

  it("the screen's words stay away from the technical ones", () => {
    const files = ["MonthScreen.tsx", "TopBar.tsx", "RequestBox.tsx", "GridTiles.tsx", "TilePanel.tsx"].map((f) => readFileSync(`src/studio/month/${f}`, "utf8"));
    // What a person reads: the text between tags and inside quotes of titles, labels and placeholders.
    const shown = files.join("\n").match(/(?:title|placeholder|label|aria-label)=\{?["`][^"`]*["`]|>[^<>{}]*[A-Za-z][^<>{}]*</g) ?? [];
    for (const s of shown) expect(s, s).not.toMatch(/preflight|\bshots?\b|\bprompt\b|nano|gemini|\$\d/i);
  });
});
