import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import { postImages, preflightInputs } from "../server/engine";
import { StudioError } from "../server/errors";
import { WRONG_KINDS, wrongEdit } from "../server/wrong";
import type { Config } from "../shared/config";
import {
  buildPostPrompt,
  isPhysicsFix,
  LYING_POSE,
  lyingPose,
  OVERHEAD_VIEW,
  overheadView,
  physicsTakeBrief,
  planOverhead,
  planPhysicalSense,
  poseConflict,
  poseNotCopied,
  STANDING_FIRST,
  STANDS_SEEN,
  withStandsSeen,
  type PostBrief,
} from "../shared/posts";
import { fixNote, postReviewInstruction, preflightInstruction, STILL_NOT_RIGHT, STILL_NOT_RIGHT_FIX, type FlagKind } from "../shared/qa";
import type { User } from "../shared/types";
import { baseBrief, CLEAN_REVIEW, drive, googleVendor, seedMonth, tasksOf, type RunEnv } from "./support/google-run";

/**
 * A physics fix that succeeds where the camera is straight above (27 Nov 2026, post 2 of a juice
 * shop's grid month). Its tile: three bottles scattered on a court, one lying on a paddle, seen
 * from above. Its idea: "an overhead flat lay". Three fixes in a row (two picture edits, one fresh
 * take) came back with filled open cups lying on their sides: the tile's picture was sent with
 * every take, an edit keeps the wrong picture as its base, and from straight above a standing cup
 * can only be shown as a circle. The engine is a mocked Google; nothing leaves the process.
 */

afterEach(() => vi.unstubAllGlobals());

const TILE = "Tile 2 (row 1, col 2, product): Overhead flat lay on a green court surface with white court lines. Product: Three bottles scattered diagonally, one lying on a pink paddle.";
const IDEA =
  "This is an overhead flat lay on a matte cyan surface crossed by crisp white court lines. A red paddle lies diagonally with two orange balls beside it. Three cups of the product are set level on the surface in a loose diagonal, one resting next to the paddle. The light is hard, direct sunlight.";
const GRID = ["A sunny feed of bottled drinks on sport courts.", "Tile 1 (row 1, col 1, product): a bottle standing on a bench.", TILE, "Tile 9 (row 3, col 3, product): a bottle standing by a net."].join("\n");
const TILE_KEY = "styles/grid-9.jpg.tile-3x3-1-2.jpg";
const WRONG_PICTURE = "u1/b1/output/t1/wrong.jpg";

/** Post 2 as its task holds it: the tile cut from the grid is its look picture. */
const court: PostBrief = { ...baseBrief, title: "T2 · Cups on the court", brief: IDEA, grid: GRID, tile: TILE, tileKey: TILE_KEY, ref: "style:grid-9" };
/** A post the camera sees at eye level, whose tile lays nothing down (post 8 of the same month). */
const plate: PostBrief = { ...baseBrief, title: "T8 · Cup on a plate", brief: "The mango shake stands on a white plate at eye level, a spoon beside it.", grid: GRID, tile: "Tile 8 (row 3, col 2, product): a bottle standing on a white plate at eye level.", tileKey: "styles/grid-9.jpg.tile-3x3-3-2.jpg", ref: "style:grid-9" };

const paragraphs = (prompt: string) => prompt.split("\n\n");
const startsWith = (prompt: string, start: string) => paragraphs(prompt).find((p) => p.startsWith(start)) ?? "";
const text = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const physicsFlag = { kind: "physics" as FlagKind, text: "Does not make physical sense: Two filled open cups lie tilted on their sides on the court with the drink still inside" };

describe("1. the words: the regexes and the new texts", () => {
  it("LYING_POSE reads a container laid down, tilted, poured or scattered; a flat lay is a camera, not a pose", () => {
    for (const t of [
      "Three bottles scattered diagonally, one lying on a pink paddle",
      "a bottle on its side",
      "two cans on their sides",
      "the cup is tilted towards the camera",
      "a glass tipped over",
      "a jug tips over",
      "the drink poured onto a plate",
      "a bottle pouring into a glass",
      "juice spilled across the table",
      "the milk is spilt",
      "one lies on the paddle",
      "a bottle laid on a towel",
      "bottles that lie flat on the sand",
      "a cup knocked over",
      "an overturned glass",
      "a bottle upside down",
      "a can held sideways",
      "a toppled stack",
    ])
      expect(LYING_POSE.test(t), t).toBe(true);
    for (const t of [
      "Overhead flat lay on a green court surface",
      "a flat-lay of three cups",
      "a paddle on the side of the frame",
      "a tip for the weekend",
      "a bottle standing on a bench",
      "the cup stands upright beside the sunglasses",
      "layers of cream",
      "a relaxed mood",
      "outside the shop",
    ])
      expect(LYING_POSE.test(t), t).toBe(false);
  });

  it("OVERHEAD_VIEW reads a camera straight above the scene", () => {
    for (const t of ["Overhead flat lay on a green court", "a flat lay of pastries", "a flat-lay", "a flatlay", "top-down tray on a dark table", "a top down shot", "a top view of the table", "a bird's-eye view", "a bird’s eye view", "seen from above", "shot from directly above", "photographed from straight above", "the camera is directly above the table", "looking straight down at the court", "looking down on the tray"])
      expect(OVERHEAD_VIEW.test(t), t).toBe(true);
    for (const t of ["a calm band of sky above the cup", "eye level, the cup centred", "a three-quarter view", "the shelf above holds jars", "low side light across a marble table", "over the shoulder"]) expect(OVERHEAD_VIEW.test(t), t).toBe(false);
  });

  it("the studio's own sentence is never read as a view or a pose", () => {
    expect(STANDS_SEEN).toBe("The product is seen standing: from straight above its round open top faces the camera, or the camera comes down to a three-quarter view; it never lies on its side.");
    expect(LYING_POSE.test(STANDS_SEEN)).toBe(true);
    expect(lyingPose(STANDS_SEEN)).toBe(false);
    expect(overheadView(STANDS_SEEN)).toBe(false);
    expect(poseConflict({ brief: `The cup stands on a bench at eye level. ${STANDS_SEEN}` })).toBe(false);
    // The idea that failed, its tile, and a post that asks for neither.
    expect(poseConflict({ brief: IDEA })).toBe(true);
    expect(poseConflict({ brief: "The cup stands on a bench.", tile: TILE })).toBe(true);
    expect(poseConflict({ brief: "The cup stands on a bench.", scene: "Seen from directly above, the cup on a towel." })).toBe(true);
    expect(poseConflict({ brief: plate.brief, tile: plate.tile })).toBe(false);
    expect(poseConflict({})).toBe(false);
  });

  it("the sentence is added to an idea once, at its end", () => {
    expect(withStandsSeen("The cups on the court")).toBe(`The cups on the court. ${STANDS_SEEN}`);
    expect(withStandsSeen(" The cups on the court. ")).toBe(`The cups on the court. ${STANDS_SEEN}`);
    expect(withStandsSeen(withStandsSeen(IDEA))).toBe(`${IDEA} ${STANDS_SEEN}`);
    expect(withStandsSeen("")).toBe(STANDS_SEEN);
  });

  it("THE PRODUCT STANDS resolves the camera conflict in words: a circle from above, or a three-quarter view, never on its side", () => {
    expect(STANDING_FIRST).toMatch(/^THE PRODUCT STANDS \(read this first: it wins over the idea, the tile and every reference picture below\): /);
    expect(STANDING_FIRST).toContain("a filled open cup, glass, bowl or dish stands upright on its base and full, exactly as it is served.");
    expect(STANDING_FIRST).toContain("Seen from straight above (an overhead view, a flat lay) it is still standing: the camera looks down into it, so its round open top, its rim and what is inside face the camera as a circle, and its base rests on the surface.");
    expect(STANDING_FIRST).toContain("When the idea needs the side of the product (its printed logo) to be seen, the camera comes down to a three-quarter view and the product stands in it.");
    expect(STANDING_FIRST).toContain("It is never drawn on its side, whatever a sentence or a picture below shows lying down, tilted, poured out or scattered.");
    // One paragraph, short enough to be read first.
    expect(STANDING_FIRST).not.toContain("\n");
    expect(STANDING_FIRST.length).toBeLessThan(760);
  });

  it("a take's note is known as a physics fix from its words: the review's fix note and the team's reason, no other", () => {
    expect(isPhysicsFix(fixNote([physicsFlag]))).toBe(true);
    expect(isPhysicsFix(fixNote([{ kind: "product", text: "the cup lost its lid" }, physicsFlag]))).toBe(true);
    expect(isPhysicsFix(wrongEdit("physics", "Mango-Shake.jpg"))).toBe(true);
    expect(isPhysicsFix(wrongEdit("physics", "IMG_2041.jpg", "the cup is on its side"))).toBe(true);
    for (const kind of WRONG_KINDS.filter((k) => k !== "physics")) expect(isPhysicsFix(wrongEdit(kind, "Mango-Shake.jpg", "make the light warmer")), kind).toBe(false);
    for (const kind of ["product", "size", "invented", "text", "bag", "foreign", "people", "tile", "ailook", "staging", "idea", "client", "brand", "similar"] as FlagKind[]) expect(isPhysicsFix(fixNote([{ kind, text: "x" }])), kind).toBe(false);
    expect(isPhysicsFix("make the light warmer")).toBe(false);
    expect(isPhysicsFix(null)).toBe(false);
  });

  it("the planners are told what an overhead tile of lying bottles becomes, and to say which in the idea", () => {
    for (const [from, what] of [
      ["tile", "tile"],
      ["shot", "reference shot"],
      ["brief", "reference"],
    ] as const) {
      const rule = planPhysicalSense(from);
      expect(rule.endsWith(planOverhead(what)), from).toBe(true);
      expect(rule.split("\n\n"), from).toHaveLength(1);
    }
    const rule = planOverhead("tile");
    expect(rule).toContain("seen from straight above, a filled open cup, glass, bowl or dish is still standing: its round open top, its rim and its contents face the camera (a circle from above) and its base is on the surface");
    expect(rule).toContain("So an overhead or flat-lay tile of bottles lying down becomes one of two pictures, and you choose: the product seen from directly above, standing, or a three-quarter view of it standing in the same layout (the one to choose when its side or its printed logo must be seen).");
    expect(rule).toContain('The idea says which in plain words ("seen from directly above, each cup standing, its open top facing the camera" or "a three-quarter view, each cup standing upright")');
    expect(rule).toContain('never writes "flat lay", "lying", "scattered" or "on its side" of such a product');
  });

  it("the reading before paying asks an overhead scene to say how the product is seen", () => {
    const staging = preflightInstruction({ client: "Juice shop", scene: IDEA, products: ["a filled open cup"], people: [], reference: "tile", lessons: [] })
      .split("\n")
      .find((l) => l.startsWith("- staging:"))!;
    expect(staging).toContain("a scene seen from straight above (an overhead shot, a flat lay) must say how such a product is seen, and is written again when it does not: either from directly above, standing, its round open top, rim and contents facing the camera, or from a three-quarter view the camera comes down to (the one to write when its side or its printed logo must be seen)");
    expect(staging).toContain('it no longer says "flat lay", "lying" or "scattered" of the product');
    // A picked style and a campaign reference keep their own staging rules.
    for (const other of [{ reference: "style" as const }, { reference: "style" as const, campaign: {} }])
      expect(preflightInstruction({ client: "Juice shop", scene: IDEA, products: ["a cup"], people: [], lessons: [], ...other })).not.toContain("seen from straight above");
  });

  it("the review does not call the fixed picture a drift from its tile (that remark would be remembered and bring the lying pose back)", () => {
    const ask = postReviewInstruction({ products: 1, productNotes: ["a filled cup"], type: "product", people: [], tile: TILE })
      .split("\n")
      .find((l) => l.startsWith("tile:"))!;
    expect(ask).toContain("Colours, products and people are the client's own and never count as drift.");
    expect(ask).toContain("Nor does the product's own pose: a filled open cup, glass, bowl or dish standing upright where the tile's container lies down, is tilted, poured out or scattered, and a camera that came down to a three-quarter view to show it standing, are right and never drift.");
  });
});

describe("2. the picture prompt", () => {
  it("a tile whose words lay its container down: one short line beside the tile's picture and beside its words, on the first take already", () => {
    const prompt = buildPostPrompt(court);
    const picture = startsWith(prompt, "Image 2 is the tile of the month's reference grid");
    expect(picture.endsWith(` ${poseNotCopied("picture")}`)).toBe(true);
    expect(poseNotCopied("picture")).toBe(`ITS POSE IS NOT COPIED: this picture gives the layout, the colours and the props ONLY. Its containers lie down, are tilted, poured out or scattered in a way this product cannot be. ${STANDS_SEEN}`);
    const grid = startsWith(prompt, "REFERENCE GRID:");
    expect(grid.split("\n")[0].endsWith(`one lying on a pink paddle. (this post shows nobody) ${poseNotCopied("tile")}`)).toBe(true);
    expect(poseNotCopied("tile")).toBe(`THE TILE'S POSE IS NOT COPIED: where its container lies down, is tilted, poured out or scattered, take the tile's layout, colours and props only. ${STANDS_SEEN}`);
    // It is no physics fix: nothing leads the prompt, and the physics paragraph stays where it was, once.
    expect(paragraphs(prompt)[0]).toBe("Image 1 is the product photo: the product is the source of truth and is reproduced exactly.");
    expect(prompt).not.toContain("THE PRODUCT STANDS");
    expect(prompt.split("PHYSICAL SENSE:")).toHaveLength(2);
  });

  it("a shot written with a lying pose gets the same line after its words", () => {
    const prompt = buildPostPrompt({ ...baseBrief, ref: "ref-1", shot: "Three bottles tipped over on a towel, low sun." });
    expect(startsWith(prompt, "REFERENCE SHOT:").split("\n")[0].endsWith(`Three bottles tipped over on a towel, low sun. ${poseNotCopied("shot")}`)).toBe(true);
    expect(poseNotCopied("shot")).toBe(`THE SHOT'S POSE IS NOT COPIED: where its container lies down, is tilted, poured out or scattered, take the shot's layout, colours and props only. ${STANDS_SEEN}`);
    // A theme reference is a mood, not a tile: its picture line is as it was.
    expect(startsWith(prompt, "Image 2 is a style reference")).not.toContain("POSE IS NOT COPIED");
  });

  it("a tile or a shot that lays nothing down changes nothing, overhead or not", () => {
    for (const b of [plate, { ...baseBrief, ref: "style:grid-9", tileKey: "styles/t.jpg", grid: "A feed.", tile: "Tile 3 (row 1, col 3, food): top-down tray on a dark table.", shot: "Tile 3: top-down tray on a dark table." }] as PostBrief[]) {
      const prompt = buildPostPrompt(b);
      expect(prompt).not.toContain("POSE IS NOT COPIED");
      expect(prompt).not.toContain(STANDS_SEEN);
      expect(prompt).not.toContain("THE PRODUCT STANDS");
    }
  });

  it("what a picked style, a campaign reference or a pinned picture stages is not overruled", () => {
    for (const staged of [{ styleKey: "styles/s-42.jpg", shot: "The cup is tilted and its drink streams out." }, { styleKey: "styles/brief-7.jpg", campaign: { ingredients: "mango" } }, { editRef: { key: "u/b/ref.jpg" } }] as Partial<PostBrief>[]) {
      const prompt = buildPostPrompt({ ...court, ...staged, physicsFix: true }, fixNote([physicsFlag]), { reference: true });
      expect(prompt).not.toContain("THE PRODUCT STANDS");
      expect(prompt).not.toContain("POSE IS NOT COPIED");
      expect(physicsTakeBrief({ ...court, ...staged }).noRefImage).toBeUndefined();
    }
  });

  it("a physics fix leads with THE PRODUCT STANDS and its note, describes the tile without its picture, and says in the idea how the product is seen", async () => {
    const pb = physicsTakeBrief(court);
    expect(pb).toEqual({ ...court, physicsFix: true, noRefImage: true });
    const prompt = buildPostPrompt(pb, fixNote([physicsFlag]));
    const parts = paragraphs(prompt);
    // The overhead sentence is the first thing read, and the take's note is right under it.
    expect(parts[0]).toBe(STANDING_FIRST);
    expect(parts[1]).toBe(
      "NEW TAKE: the earlier picture of this post was rejected by the review for the problems below. Make the picture again from the brief, and make sure none of these problems is in it: Make it physically right, exactly as it is really served: a filled cup, glass, bowl or dish stands upright and full on the surface or in a hand; nothing lies on its side, is tilted, poured out or spilled; liquids stay inside their container; nothing floats or balances where it could not; the product appears once, whole; every hand has five fingers (Does not make physical sense: Two filled open cups lie tilted on their sides on the court with the drink still inside).",
    );
    expect(parts[2]).toBe("Image 1 is the product photo: the product is the source of truth and is reproduced exactly.");
    expect(prompt.split("NEW TAKE:")).toHaveLength(2);
    expect(prompt.split("THE PRODUCT STANDS")).toHaveLength(2);
    // The tile's picture is not sent and not numbered; its words are, with the line beside them.
    expect((await postImages(pb, async () => null)).images).toEqual([]);
    expect(prompt).not.toMatch(/Image 2\b/);
    expect(prompt).not.toContain("the tile of the month's reference grid that this post recreates");
    const grid = startsWith(prompt, "REFERENCE GRID:");
    expect(grid).toMatch(/^REFERENCE GRID: the month follows a feed grid \(its tile for this post is described here; the tile's picture is not attached to this take\)\./);
    expect(grid).toContain(`one lying on a pink paddle. (this post shows nobody) ${poseNotCopied("tile")}`);
    // The idea no longer asks for what cannot be shown.
    expect(startsWith(prompt, "POST (")).toBe(`POST (Product): T2 · Cups on the court\n${IDEA} ${STANDS_SEEN}`);
    // A new version without a note is led the same way.
    const plain = paragraphs(buildPostPrompt(pb));
    expect(plain[0]).toBe(STANDING_FIRST);
    expect(plain[1]).toBe("Image 1 is the product photo: the product is the source of truth and is reproduced exactly.");
    // An idea "what's wrong" already corrected is not given the sentence twice.
    expect(buildPostPrompt({ ...pb, brief: withStandsSeen(IDEA) }).split(STANDS_SEEN)).toHaveLength(3);
  });

  it("which picture a physics fix leaves out: the tile's or the grid's; a mood reference and a tile the designer keeps stay", async () => {
    const resolve = async (id: string) => (id === "style:grid-9" ? "styles/grid-9.jpg" : id === "ref-1" ? "refs/t-1/ref-1.jpg" : null);
    const { tileKey: _tile, ...wholeGrid } = court;
    void _tile;
    expect((await postImages(physicsTakeBrief(wholeGrid), resolve)).images).toEqual([]);
    expect(startsWith(buildPostPrompt(physicsTakeBrief(wholeGrid)), "REFERENCE GRID:")).toMatch(/^REFERENCE GRID: the month follows a feed grid, described here \(its picture is not attached to this take\)\./);
    // A theme's mood reference lends light and place, not an arrangement: it stays.
    const mood = physicsTakeBrief({ ...baseBrief, ref: "ref-1" });
    expect(mood.noRefImage).toBeUndefined();
    expect((await postImages(mood, resolve)).images.map((i) => i.key)).toEqual(["refs/t-1/ref-1.jpg"]);
    // A tile the designer asked to keep stays attached, and is described as layout only right beside it.
    const kept = physicsTakeBrief({ ...plate, keepRef: true });
    expect(kept.noRefImage).toBeUndefined();
    expect((await postImages(kept, resolve)).images.map((i) => i.key)).toEqual([plate.tileKey]);
    const prompt = buildPostPrompt(kept);
    expect(paragraphs(prompt)[0]).toBe(STANDING_FIRST);
    expect(startsWith(prompt, "Image 2 is the tile of the month's reference grid").endsWith(` ${poseNotCopied("picture")}`)).toBe(true);
    // The reading before paying is made again for a physics fix (the tile's picture is no longer read).
    expect(preflightInputs(physicsTakeBrief(court))).not.toBe(preflightInputs(court));
    expect(JSON.parse(preflightInputs(court))).not.toHaveProperty("stands");
  });
});

/* ───────────── The engine, end to end over the fakes ───────────── */

const USER: User = { id: "u1", email: "u@test", name: "U", role: "admin" };
const { studioRoutes } = await import("../server/studio");

function routes(env: RunEnv) {
  const a = new Hono<{ Bindings: RunEnv; Variables: { user: User } }>();
  a.use("*", async (c, next) => {
    c.set("user", USER);
    await next();
  });
  a.route("/api/studio", studioRoutes);
  a.onError((e, c) => (e instanceof StudioError ? c.json({ error: e.message, ...(e.data ?? {}) }, e.status as 400) : c.json({ error: String(e) }, 500)));
  const waiting: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => void waiting.push(p.catch(() => {})), passThroughOnException: () => {} };
  return async (path: string, body: unknown) => {
    const r = await a.request(`/api/studio${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, env, ctx as never);
    await Promise.all(waiting);
    return { status: r.status, body: (await r.json()) as Record<string, unknown> };
  };
}

/** The month's plan post behind a brief, as the Plan holds it. */
const planPost = (b: PostBrief, more: Record<string, unknown> = {}) => ({ index: 1, type: "product", title: b.title, brief: b.brief, tile: b.tile, product: "mango shake", caption: "", hashtags: "", ...more });

/** A month with one post following a tile of the court grid; `made` gives it a picture already held by a physics flag. */
async function seedPost(b: PostBrief, opts: { made?: boolean; plan?: Record<string, unknown> } = {}): Promise<RunEnv> {
  const env = await seedMonth(1, { brief: b, config: { gridRef: "style:grid-9", gridNotes: GRID, plan: [planPost(b, opts.plan)] } });
  await env.DB.prepare("INSERT INTO styles (id, kind, status, title, image_key, created, updated) VALUES ('grid-9', 'product', 'active', 'Court grid', 'styles/grid-9.jpg', 1, 1)").run();
  await env.DB.prepare("UPDATE sources SET note = 'a clear cup filled with a mango drink, open at the top' WHERE id = 's1'").run();
  await env.BUCKET.put("styles/grid-9.jpg", text("the whole grid"), { httpMetadata: { contentType: "image/jpeg" } });
  for (const key of [TILE_KEY, plate.tileKey!]) await env.BUCKET.put(key, text("the tile picture"), { httpMetadata: { contentType: "image/jpeg" } });
  if (opts.made) {
    await env.BUCKET.put(WRONG_PICTURE, text("the wrong picture"), { httpMetadata: { contentType: "image/jpeg" } });
    const qa = { found: false, count: 0, box: [], productConcern: false, notes: "1 thing to check before publishing.", automated: true, flags: [physicsFlag], remarks: [] };
    await env.DB.prepare("UPDATE tasks SET status = 'review', output = ?, qa = ?, auto_retries = 1 WHERE id = 't1'").bind(WRONG_PICTURE, JSON.stringify(qa)).run();
    await env.DB.prepare("UPDATE batches SET state = 'idle' WHERE id = 'b1'").run();
  }
  return env;
}

const briefOf = async (env: RunEnv) => JSON.parse((await env.DB.prepare("SELECT brief FROM tasks WHERE id = 't1'").first<{ brief: string }>())!.brief) as PostBrief;
const monthOf = async (env: RunEnv) => JSON.parse((await env.DB.prepare("SELECT config FROM batches WHERE id = 'b1'").first<{ config: string }>())!.config) as Config;
const takeNotes = async (env: RunEnv) => (await env.DB.prepare("SELECT note FROM post_takes WHERE batch = 'b1' ORDER BY created, rowid").all<{ note: string }>()).results.map((r) => r.note);

describe("3. (a) the automatic retake after a physics flag", () => {
  it("sends the product photo alone: not the tile's picture, not the wrong picture; and leads with THE PRODUCT STANDS", async () => {
    const env = await seedPost(court);
    const vendor = googleVendor({ review: (n) => (n === 1 ? { ...CLEAN_REVIEW, physics: "Two filled open cups lie tilted on their sides on the court with the drink still inside" } : CLEAN_REVIEW) });
    await drive(env);
    expect(vendor.prompts).toHaveLength(2);
    // The first take: the product photo and the tile's picture, as before.
    expect(vendor.attached[0]).toEqual(["the product photo", "the tile picture"]);
    expect(vendor.prompts[0]).toContain("Image 2 is the tile of the month's reference grid that this post recreates");
    // The retake: the product photo only. "picture 1" (the wrong picture) is not its base.
    expect(vendor.attached[1]).toEqual(["the product photo"]);
    const parts = paragraphs(vendor.prompts[1]);
    expect(parts[0]).toBe(STANDING_FIRST);
    expect(parts[1]).toMatch(/^NEW TAKE: the earlier picture of this post was rejected by the review for the problems below\..* Make it physically right, exactly as it is really served: /);
    expect(parts[1]).toContain("(Does not make physical sense: Two filled open cups lie tilted on their sides on the court with the drink still inside).");
    expect(vendor.prompts[1]).not.toMatch(/Image 2\b/);
    expect(vendor.prompts[1]).not.toContain("The last image is the previous result of this post");
    expect(vendor.prompts[1]).toContain("(its tile for this post is described here; the tile's picture is not attached to this take)");
    expect(vendor.prompts[1]).toContain(poseNotCopied("tile"));
    expect(startsWith(vendor.prompts[1], "POST (")).toBe(`POST (Product): T2 · Cups on the court\n${IDEA} ${STANDS_SEEN}`);
    const [t] = await tasksOf(env);
    expect(t.status).toBe("ready");
    expect(t.auto_retries).toBe(1);
    expect(await briefOf(env)).toMatchObject({ retried: true, physicsFix: true, noRefImage: true, tileKey: TILE_KEY, brief: IDEA });
    expect(vendor.other).toEqual([]);
  });

  it("flagged physics again: the picture stays held, the card says plainly what to do, and no further take is paid for", async () => {
    const env = await seedPost(court);
    const vendor = googleVendor({ review: () => ({ ...CLEAN_REVIEW, physics: "Two filled open cups lie tilted on their sides on the court" }) });
    await drive(env);
    expect(vendor.prompts).toHaveLength(2);
    let [t] = await tasksOf(env);
    expect(t.status).toBe("review");
    expect(t.auto_retries).toBe(1);
    expect(t.edit).toBeNull();
    expect(t.qa?.flags).toEqual([{ kind: "physics", text: "Does not make physical sense: Two filled open cups lie tilted on their sides on the court" }]);
    expect(STILL_NOT_RIGHT).toBe("Still not right after one automatic retake: change the idea's camera or pose, or tap What's wrong again.");
    expect(t.qa?.notes).toBe(`1 thing to check before publishing. ${STILL_NOT_RIGHT}`);
    // Driving the month again starts nothing.
    await drive(env);
    await drive(env);
    expect(vendor.prompts).toHaveLength(2);
    expect(vendor.reviews).toHaveLength(2);
    [t] = await tasksOf(env);
    expect(t.status).toBe("review");
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM post_takes WHERE batch = 'b1'").first<{ n: number }>())!.n).toBe(2);
  });

  it("a first picture flagged physics with no retake left says nothing about a retake; another hard fault's retake is as it was", async () => {
    const held = await seedPost(court);
    await held.DB.prepare("UPDATE tasks SET auto_retries = 1 WHERE id = 't1'").run();
    googleVendor({ review: () => ({ ...CLEAN_REVIEW, physics: "the cups lie on their sides" }) });
    await drive(held);
    expect((await tasksOf(held))[0].qa?.notes).toBe("1 thing to check before publishing.");
    vi.unstubAllGlobals();
    const env = await seedPost(court);
    const vendor = googleVendor({ review: (n) => (n === 1 ? { ...CLEAN_REVIEW, productSame: false, productIssue: "the cup lost its lid" } : CLEAN_REVIEW) });
    await drive(env);
    // Not a physics fix: the tile's picture is sent again and nothing leads the prompt.
    expect(vendor.attached[1]).toEqual(["the product photo", "the tile picture"]);
    expect(vendor.prompts[1]).not.toContain("THE PRODUCT STANDS");
    expect(await briefOf(env)).not.toHaveProperty("physicsFix");
  });
});

describe("4. (b) \"what's wrong → physics\", then the screen's revise", () => {
  it("an overhead post: the answer says remake and corrects the idea; the revise that follows is a fresh take without the tile's or the wrong picture", async () => {
    const env = await seedPost(court, { made: true });
    const vendor = googleVendor();
    const send = routes(env);
    const before = await monthOf(env);
    const wrong = await send("/posts/wrong", { batch: "b1", index: 1, kind: "physics" });
    expect(wrong.status).toBe(200);
    const edit = wrongEdit("physics", "mango shake");
    expect(wrong.body).toEqual({
      ok: true,
      edit,
      learned: true,
      rule: "Cups, glasses and dishes always stand upright and full; never lying, tilted, poured out or spilled. Liquids stay inside their container and nothing floats or balances where it could not.",
      remake: true,
      idea: `${IDEA} ${STANDS_SEEN}`,
    });
    // The stored idea is corrected, once, and is not stamped as newer than its picture.
    const after = await monthOf(env);
    expect(after.plan![0].brief).toBe(`${IDEA} ${STANDS_SEEN}`);
    expect(after.plan![0].ideaAt).toBe(before.plan![0].ideaAt);
    expect(after.plan![0].ideaAt).toBeUndefined();
    expect({ ...after.plan![0], brief: IDEA }).toEqual(before.plan![0]);
    // Nothing is made by the route itself.
    expect(vendor.prompts).toEqual([]);
    expect((await tasksOf(env))[0].status).toBe("review");

    // The screen as it is today sends the edit through revise.
    const revise = await send("/revise", { batch: "b1", id: "t1", edit });
    expect(revise.status).toBe(200);
    await drive(env);
    expect(vendor.prompts).toHaveLength(1);
    expect(vendor.attached[0]).toEqual(["the product photo"]);
    const parts = paragraphs(vendor.prompts[0]);
    expect(parts[0]).toBe(STANDING_FIRST);
    expect(parts[1]).toBe(`NEW TAKE: the earlier picture of this post was rejected by the review for the problems below. Make the picture again from the brief, and make sure none of these problems is in it: ${edit}`);
    expect(vendor.prompts[0]).not.toContain("REVISION:");
    expect(vendor.prompts[0]).not.toContain("The last image is the previous result of this post");
    expect(vendor.prompts[0]).not.toMatch(/Image 2\b/);
    // The reading before paying was made again, without the tile's picture.
    expect(vendor.preflights).toHaveLength(1);
    expect(vendor.preflights[0].attached).toEqual([]);
    expect(vendor.preflights[0].instruction).toContain("No style or tile image is attached.");
    expect(await briefOf(env)).toMatchObject({ physicsFix: true, noRefImage: true });
    // What is stored is what was sent: the take is recorded as a fresh take.
    expect(await takeNotes(env)).toEqual([`Edit: FRESH TAKE: ${edit}`]);
    expect((await tasksOf(env))[0].status).toBe("ready");
    expect(vendor.other).toEqual([]);
  });

  it("tapped twice, the idea has the sentence once and the answer is the same", async () => {
    const env = await seedPost(court, { made: true });
    googleVendor();
    const send = routes(env);
    const first = await send("/posts/wrong", { batch: "b1", index: 1, kind: "physics" });
    const second = await send("/posts/wrong", { batch: "b1", index: 1, kind: "physics", note: "still lying" });
    expect(second.body).toMatchObject({ remake: true, idea: first.body.idea });
    expect((await monthOf(env)).plan![0].brief).toBe(`${IDEA} ${STANDS_SEEN}`);
  });

  it("a shot that names the view or the pose is corrected too; another reason, and a post that asks for neither, change nothing", async () => {
    const scene = "Seen from directly above: three cups lying on the court beside a paddle.";
    const env = await seedPost({ ...court, shot: scene }, { made: true, plan: { scene } });
    googleVendor();
    const send = routes(env);
    const product = await send("/posts/wrong", { batch: "b1", index: 1, kind: "product" });
    expect(product.body).not.toHaveProperty("remake");
    expect(product.body).not.toHaveProperty("idea");
    expect((await monthOf(env)).plan![0].brief).toBe(IDEA);
    const physics = await send("/posts/wrong", { batch: "b1", index: 1, kind: "physics" });
    expect(physics.body).toMatchObject({ remake: true, idea: `${IDEA} ${STANDS_SEEN}`, scene: `${scene} ${STANDS_SEEN}` });
    expect((await monthOf(env)).plan![0]).toMatchObject({ brief: `${IDEA} ${STANDS_SEEN}`, scene: `${scene} ${STANDS_SEEN}` });

    const level = await seedPost(plate, { made: true });
    const answer = await routes(level)("/posts/wrong", { batch: "b1", index: 1, kind: "physics" });
    expect(answer.body).toEqual({ ok: true, edit: wrongEdit("physics", "mango shake"), learned: true, rule: answer.body.rule });
    expect((await monthOf(level)).plan![0].brief).toBe(plate.brief);
  });

  it("a post that follows a picked style or a pinned picture is the designer's staging: the edit alone is answered", async () => {
    const pinned = await seedPost(court, { made: true, plan: { reference: { key: "u1/b1/ref.jpg", at: 5 } } });
    googleVendor();
    const a = await routes(pinned)("/posts/wrong", { batch: "b1", index: 1, kind: "physics" });
    expect(a.body).not.toHaveProperty("remake");
    expect((await monthOf(pinned)).plan![0].brief).toBe(IDEA);
    const styled = await seedPost(court, { made: true, plan: { style: "s-42" } });
    await styled.DB.prepare("INSERT INTO styles (id, kind, status, title, image_key, created, updated) VALUES ('s-42', 'product', 'active', 'Pour', 'styles/s-42.jpg', 1, 1)").run();
    const b = await routes(styled)("/posts/wrong", { batch: "b1", index: 1, kind: "physics" });
    expect(b.body).not.toHaveProperty("remake");
    expect((await monthOf(styled)).plan![0].brief).toBe(IDEA);
  });

  it("an eye-level post stays an edit of its picture (the fix that worked on post 8), without the tile's picture", async () => {
    const env = await seedPost(plate, { made: true });
    const vendor = googleVendor();
    const send = routes(env);
    const wrong = await send("/posts/wrong", { batch: "b1", index: 1, kind: "physics" });
    expect(wrong.body).not.toHaveProperty("remake");
    await send("/revise", { batch: "b1", id: "t1", edit: wrong.body.edit });
    await drive(env);
    expect(vendor.attached[0]).toEqual(["the product photo", "the wrong picture"]);
    expect(paragraphs(vendor.prompts[0])[0]).toBe(STANDING_FIRST);
    expect(vendor.prompts[0]).toContain("The last image is the previous result of this post: apply the revision below to it and keep everything else.");
    expect(vendor.prompts[0]).toContain(`REVISION: ${wrong.body.edit as string}`);
    expect(vendor.prompts[0]).not.toContain("NEW TAKE:");
    expect(await takeNotes(env)).toEqual([`Edit: ${wrong.body.edit as string}`]);
  });

  it("a physics fix flagged physics again after the team's own fix says so, and is retaken by itself only if the post's one automatic take is unused", async () => {
    const env = await seedPost(court, { made: true });
    const vendor = googleVendor({ review: () => ({ ...CLEAN_REVIEW, physics: "the cups lie on their sides" }) });
    const send = routes(env);
    const wrong = await send("/posts/wrong", { batch: "b1", index: 1, kind: "physics" });
    await send("/revise", { batch: "b1", id: "t1", edit: wrong.body.edit });
    await drive(env);
    // The post's automatic take was used before (auto_retries = 1): one paid picture, no more.
    expect(vendor.prompts).toHaveLength(1);
    const [t] = await tasksOf(env);
    expect(t.status).toBe("review");
    expect(STILL_NOT_RIGHT_FIX).toBe("Still not right after the fix: change the idea's camera or pose, or tap What's wrong again.");
    expect(t.qa?.notes).toBe(`1 thing to check before publishing. ${STILL_NOT_RIGHT_FIX}`);
  });
});

describe("5. (c) a new version of a post that had a physics flag", () => {
  it("the run rebuilds the brief as a physics fix: no tile picture, no wrong picture, THE PRODUCT STANDS first; with the fix as its note, the note is right under it", async () => {
    const env = await seedPost(court, { made: true });
    const vendor = googleVendor();
    const send = routes(env);
    // "New version": a fresh generation of the post, no note.
    const run = await send("/posts/generate", { batch: "b1", indexes: [1], regenerate: true });
    expect(run.status).toBe(200);
    expect(run.body).toMatchObject({ ok: true, planned: 1, paid: 1 });
    expect(await briefOf(env)).toMatchObject({ physicsFix: true, noRefImage: true, tileKey: TILE_KEY, brief: IDEA });
    await drive(env);
    expect(vendor.prompts).toHaveLength(1);
    expect(vendor.attached[0]).toEqual(["the product photo"]);
    const parts = paragraphs(vendor.prompts[0]);
    expect(parts[0]).toBe(STANDING_FIRST);
    expect(parts[1]).toBe("Image 1 is the product photo: the product is the source of truth and is reproduced exactly.");
    expect(vendor.prompts[0]).not.toMatch(/Image 2\b/);
    // (A run names "orange" as food the product photo does not show, so the idea's sentence with
    // the orange balls is left out of the prompt, as on every take of this post: not this fix's doing.)
    expect((await briefOf(env)).notInPicture).toEqual(["orange"]);
    expect(startsWith(vendor.prompts[0], "POST (")).toBe(`POST (Product): T2 · Cups on the court\n${IDEA.replace(" A red paddle lies diagonally with two orange balls beside it.", "")} ${STANDS_SEEN}`);
    expect(vendor.preflights.map((p) => p.attached)).toEqual([[]]);
    expect((await tasksOf(env))[0].status).toBe("ready");

    // The review found nothing this time, and the post stays a physics fix for its later versions.
    await send("/posts/generate", { batch: "b1", indexes: [1], regenerate: true });
    expect(await briefOf(env)).toMatchObject({ physicsFix: true, noRefImage: true });
    await drive(env);
    expect(vendor.attached[1]).toEqual(["the product photo"]);
    expect(paragraphs(vendor.prompts[1])[0]).toBe(STANDING_FIRST);

    // What the screen runs when "what's wrong" answers remake: the same run with the edit as its note.
    const edit = wrongEdit("physics", "mango shake");
    await send("/posts/generate", { batch: "b1", indexes: [1], regenerate: true, note: edit });
    await drive(env);
    expect(vendor.attached[2]).toEqual(["the product photo"]);
    expect(paragraphs(vendor.prompts[2])[0]).toBe(STANDING_FIRST);
    expect(paragraphs(vendor.prompts[2])[1]).toMatch(/^NEW TAKE: /);
    expect(paragraphs(vendor.prompts[2])[1].endsWith(edit)).toBe(true);
    expect(vendor.prompts[2]).not.toContain("REVISION:");
    expect(vendor.other).toEqual([]);
  });

  it("the plan says what changed for that post, and a post that never had the fault is made as before", async () => {
    const env = await seedPost(court, { made: true });
    const vendor = googleVendor();
    const send = routes(env);
    const preview = await send("/posts/plan-preview", { batch: "b1", indexes: [1], regenerate: true });
    expect(preview.status).toBe(200);
    const post = (preview.body.posts as { changes?: string[]; images: { role: string }[] }[])[0];
    expect(post.changes).toContain("An earlier picture of this post made no physical sense: this take is told first that the product stands. The grid tile is described and its picture is not attached, so its lying containers are not copied.");
    expect(post.images.map((i) => i.role)).toEqual(["product"]);

    // The same post without a physics flag: its tile's picture is attached, as before.
    await env.DB.prepare("UPDATE tasks SET qa = ? WHERE id = 't1'").bind(JSON.stringify({ found: false, count: 0, box: [], productConcern: false, notes: "", automated: true, flags: [], remarks: [] })).run();
    await send("/posts/generate", { batch: "b1", indexes: [1], regenerate: true });
    expect(await briefOf(env)).not.toHaveProperty("physicsFix");
    await drive(env);
    expect(vendor.attached[0]).toEqual(["the product photo", "the tile picture"]);
    expect(vendor.prompts[0]).not.toContain("THE PRODUCT STANDS");
  });

  it("an idea \"what's wrong\" corrected is a physics fix on its next run, whatever happened to the picture's flag since", async () => {
    const env = await seedPost(court, { made: true });
    const vendor = googleVendor();
    const send = routes(env);
    await send("/posts/wrong", { batch: "b1", index: 1, kind: "physics" });
    // The team accepted the picture meanwhile: the flag is gone from the task.
    await env.DB.prepare("UPDATE tasks SET status = 'ready', qa = ? WHERE id = 't1'").bind(JSON.stringify({ found: false, count: 0, box: [], productConcern: false, notes: "Accepted.", automated: true, flags: [] })).run();
    await send("/posts/generate", { batch: "b1", indexes: [1], regenerate: true });
    await drive(env);
    expect(vendor.attached[0]).toEqual(["the product photo"]);
    expect(paragraphs(vendor.prompts[0])[0]).toBe(STANDING_FIRST);
    // The sentence is in the idea once: the stored one, not a second from the prompt.
    expect(vendor.prompts[0].split(STANDS_SEEN)).toHaveLength(3);
  });
});
