import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeEnv } from "./support/fakes";
import { guardFetch, type Reached } from "./support/paid-guard";
import { postConfig } from "../shared/config";
import { buildPostPrompt, type PostBrief } from "../shared/posts";
import type { User } from "../shared/types";
import { StudioError } from "../server/errors";
import { lessonsFor, PROMPT_LESSONS, rememberLesson } from "../server/lessons";
import { productWord, WRONG_KINDS, WRONG_LABEL, WRONG_SCOPE, wrongEdit, wrongRule, type WrongKind } from "../server/wrong";

/**
 * POST /api/studio/posts/wrong: "if something stupid comes out, what do I do and how do I fix it?"
 * (27 Nov 2026). One tap on a reason answers the precise edit for the picture engine and remembers
 * one reusable rule for the client. Nothing is generated and nothing leaves the process here: the
 * fetch guard fails the test on any network call.
 */
const { studioRoutes } = await import("../server/studio");
type FakeEnv = ReturnType<typeof fakeEnv>;

const ADMIN: User = { id: "u1", email: "u@test", name: "Firas", role: "admin" };
const MEMBER: User = { id: "u2", email: "m@test", name: "Mona", role: "member" };
const OTHER: User = { id: "u3", email: "o@test", name: "Omar", role: "member" };

function app(user: User) {
  const a = new Hono<{ Bindings: FakeEnv; Variables: { user: User } }>();
  a.use("*", async (c, next) => {
    c.set("user", user);
    await next();
  });
  a.route("/api/studio", studioRoutes);
  a.onError((e, c) => (e instanceof StudioError ? c.json({ error: e.message, ...(e.data ?? {}) }, e.status as 400) : c.json({ error: String(e) }, 500)));
  return a;
}

/** Mona's November (b1) and December (b2) for the juice shop; a month without a client (b3). */
async function seed() {
  const env = fakeEnv({ PREVIEW_NO_IMAGES: "1" } as never);
  const t = Date.now();
  for (const u of [ADMIN, MEMBER, OTHER]) await env.DB.prepare("INSERT INTO users (id, email, name, password_hash, created) VALUES (?, ?, ?, 'x', ?)").bind(u.id, u.email, u.name, t).run();
  await env.DB.prepare("INSERT INTO clients (id, name, slug, status, created, updated) VALUES ('c1', 'Juice shop', 'juice-shop', 'active', ?, ?)").bind(t, t).run();
  const plan = [
    { index: 1, type: "product", title: "Mango on the paddle", brief: "The mango shake on a wooden paddle.", caption: "", hashtags: "", product: "Mango-Shake.jpg" },
    { index: 2, type: "product", title: "Camera file", brief: "A cup on a table.", caption: "", hashtags: "", product: "IMG_2041.jpg" },
    { index: 3, type: "tip", title: "A tip", brief: "A calm table.", caption: "", hashtags: "" },
    { index: 4, type: "offer", title: "Two for one", brief: "Two drinks side by side.", caption: "", hashtags: "", offer: { products: ["Avocado Juice", "Mango-Shake.jpg"], price: "3 JD", details: "two drinks" } },
  ] as never[];
  for (const [id, month, client] of [
    ["b1", "2026-11", "c1"],
    ["b2", "2026-12", "c1"],
    ["b3", "2026-11", null],
  ] as const)
    await env.DB.prepare("INSERT INTO batches (id, owner, name, config, state, created, updated, client, month) VALUES (?, 'u2', ?, ?, 'idle', ?, ?, ?, ?)")
      .bind(id, `Month ${month}`, JSON.stringify(postConfig(client ?? "", month, { model: "nano-banana-pro", plan })), t, t, client, month)
      .run();
  return env;
}

type Answer = { ok: boolean; edit: string; learned: boolean; rule: string; error?: string };
const send = async (env: FakeEnv, body: unknown, user: User = MEMBER) => {
  const r = await app(user).request("/api/studio/posts/wrong", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, env);
  return { status: r.status, body: (await r.json()) as Answer };
};
const rows = async (env: FakeEnv) =>
  (await env.DB.prepare("SELECT client, kind, text, seen, batch, status, source, category, scope FROM lessons ORDER BY first, text").all<{ client: string; kind: string; text: string; seen: number; batch: string | null; status: string; source: string; category: string; scope: string }>()).results;

let reached: Reached[];
beforeEach(() => {
  reached = guardFetch().reached;
});
afterEach(() => {
  expect(reached.map((r) => r.url)).toEqual([]);
});

/** The exact answer for each reason on post 1 (the mango shake), without a note. */
const EXPECTED: Record<Exclude<WrongKind, "other">, { edit: string; rule: string }> = {
  physics: {
    edit: "Every mango shake stands upright on its base and full, exactly as it is served: none lies on its side, is tilted, poured out or spilled. Where the picture is taken from straight above, lower the camera to a three-quarter view so each one is clearly seen standing. Keep the background, the colours and the props; the framing changes only as far as this needs.",
    rule: "Cups, glasses and dishes always stand upright and full; never lying, tilted, poured out or spilled. Liquids stay inside their container and nothing floats or balances where it could not.",
  },
  unreal: {
    edit: "Make this a real photograph: true materials and textures, natural light from one source with matching shadows, and no 3D-render, plastic or airbrushed look anywhere. Keep the composition, the mango shake, the colours, the props and the framing as they are.",
    rule: "Every picture looks like a real photograph: true materials, textures, light and shadows; never a 3D render, a plastic or an airbrushed look.",
  },
  product: {
    edit: "Make the mango shake exactly as in its product photo: the same shape, proportions, colours, packaging, lid and print, with nothing added to it and nothing removed. Keep the background, the props, the light and the framing as they are.",
    rule: "The product is exactly as in its photo: the same shape, proportions, colours, packaging, lid and print; nothing added to it, nothing removed, nothing redesigned.",
  },
  hands: {
    edit: "Fix the hands: each hand has five natural fingers with real proportions and holds the mango shake the way a person really would. Keep the people, the mango shake, the background and the framing as they are.",
    rule: "Hands are natural: five fingers each, real proportions, holding things the way a person really would; no extra, missing or fused fingers.",
  },
  text: {
    edit: "Remove every letter, word, number, logo and sign that is not printed on the mango shake's own packaging, and fill those places with the plain surface around them. Keep everything else exactly as it is.",
    rule: "No writing anywhere in the picture: no letters, words, numbers, logos or signs except what is printed on the product's own packaging.",
  },
  colours: {
    edit: "Correct the colours: the mango shake keeps the exact colours of its product photo and the scene returns to the month's colours, with natural contrast and no colour cast. Keep the composition, the props and the framing as they are.",
    rule: "Colours stay true: the product keeps the exact colours of its photo and the scene stays in the month's colours, with no colour cast.",
  },
};

describe("the words for each reason", () => {
  it("every reason has a label, a scope, an edit that ends by keeping the rest, and a reusable rule", () => {
    expect([...WRONG_KINDS]).toEqual(["physics", "unreal", "product", "hands", "text", "colours", "other"]);
    expect(WRONG_LABEL.physics).toBe("Does not make physical sense");
    expect(WRONG_SCOPE).toEqual({ physics: "brand", unreal: "brand", product: "brand", hands: "brand", text: "month", colours: "month", other: "month" });
    for (const kind of WRONG_KINDS) {
      const edit = wrongEdit(kind, "Mango-Shake.jpg", "the straw is bent");
      // Every fix ends by saying what stays; a lying product may move the camera as far as standing it up needs.
      expect(edit, kind).toMatch(/Keep [^.]*(as they are|exactly as it is|only as far as this needs)\.$/);
      expect(edit, kind).toContain("the straw is bent.");
      expect(wrongRule(kind, "the straw is bent"), kind).toMatch(/the straw is bent\.$/);
      // The rule is the same text every time for a kind and a note, however the note was spaced.
      expect(wrongRule(kind, "  the straw   is bent ")).toBe(wrongRule(kind, "the straw is bent"));
    }
    for (const [kind, x] of Object.entries(EXPECTED)) {
      expect(wrongEdit(kind as WrongKind, "Mango-Shake.jpg")).toBe(x.edit);
      expect(wrongRule(kind as WrongKind)).toBe(x.rule);
    }
  });

  it("other is the note alone", () => {
    expect(wrongEdit("other", "Mango-Shake.jpg", "Move the cup to the left third")).toBe("Move the cup to the left third. Keep everything else exactly as it is.");
    expect(wrongRule("other", "Move the cup to the left third")).toBe("Move the cup to the left third.");
    expect(wrongRule("other")).toBe("");
  });

  it("names the product as the team reads it, never a file name or a number", () => {
    expect(productWord("Mango-Shake.jpg")).toBe("mango shake");
    expect(productWord("products/12 Avocado_Juice.png")).toBe("avocado juice");
    expect(productWord("Burma &#038; Ush")).toBe("burma & ush");
    expect(productWord("كنافة-ناعمة-سوبر")).toBe("كنافة ناعمة سوبر");
    for (const name of ["IMG_2041.jpg", "WhatsApp Image 2026-11-27 at 10.jpeg", "DSC 0042", "0042", "", null, undefined]) expect(productWord(name), String(name)).toBe("product");
  });
});

describe("what the memory answers when it is told a rule", () => {
  it("says whether the rule is new, known, waiting or rejected, and keeps a review's finding to its month", async () => {
    const env = await seed();
    expect(await rememberLesson(env, null, "b1", "rule", "A rule", "team")).toBe("none");
    expect(await rememberLesson(env, "c1", "b1", "rule", "  ", "team")).toBe("none");
    expect(await rememberLesson(env, "c1", "b1", "rule", "A rule", "team", { scope: "month" })).toBe("new");
    expect(await rememberLesson(env, "c1", "b1", "rule", "A  rule ", "team", { scope: "month" })).toBe("known");
    expect((await rows(env))[0]).toMatchObject({ text: "A rule", seen: 2, scope: '{"batch":"b1"}' });
    // Asked for brand-wide later, the month's rule becomes the brand's.
    expect(await rememberLesson(env, "c1", "b1", "rule", "A rule", "team", { scope: "brand" })).toBe("known");
    expect((await rows(env))[0]).toMatchObject({ seen: 3, scope: "" });
    await env.DB.prepare("UPDATE lessons SET status = 'pending'").run();
    expect(await rememberLesson(env, "c1", "b1", "rule", "A rule", "team")).toBe("pending");
    await env.DB.prepare("UPDATE lessons SET status = 'rejected'").run();
    expect(await rememberLesson(env, "c1", "b1", "rule", "A rule", "team")).toBe("rejected");
    // Without a scope the source decides, as before: the review's finding is its month's, the team's is the brand's.
    expect(await rememberLesson(env, "c1", "b1", "tile", "Not like its grid tile: no sunglasses", "review")).toBe("new");
    expect(await rememberLesson(env, "c1", "b1", "rule", "Another rule", "team")).toBe("new");
    const stored = await rows(env);
    expect(stored.find((x) => x.kind === "tile")?.scope).toBe('{"batch":"b1"}');
    expect(stored.find((x) => x.text === "Another rule")?.scope).toBe("");
    // The stored text is cut at 300 characters unless a longer rule is asked for.
    await rememberLesson(env, "c1", "b1", "rule", `Long ${"y".repeat(400)}`, "team");
    await rememberLesson(env, "c1", "b1", "rule", `Longer ${"z".repeat(400)}`, "team", { max: 500 });
    const lengths = (await rows(env)).filter((x) => x.text.startsWith("Long")).map((x) => x.text.length).sort((a, b) => a - b);
    expect(lengths).toEqual([300, 407]);
  });
});

describe("POST /api/studio/posts/wrong", () => {
  it("answers the edit and the rule for each reason, and starts no picture", async () => {
    for (const [kind, x] of Object.entries(EXPECTED)) {
      const env = await seed();
      const r = await send(env, { batch: "b1", index: 1, kind });
      expect(r.status, kind).toBe(200);
      expect(r.body, kind).toEqual({ ok: true, edit: x.edit, learned: true, rule: x.rule });
      const stored = await rows(env);
      expect(stored, kind).toEqual([
        { client: "c1", kind: "rule", text: x.rule, seen: 1, batch: "b1", status: "approved", source: "team", category: "lesson", scope: WRONG_SCOPE[kind as WrongKind] === "brand" ? "" : '{"batch":"b1"}' },
      ]);
      // No picture is queued or made by this route: the screen sends the edit through revise.
      expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM tasks").first<{ n: number }>())!.n).toBe(0);
    }
  });

  it("other needs the team's words, and uses them alone", async () => {
    const env = await seed();
    const empty = await send(env, { batch: "b1", index: 1, kind: "other" });
    expect(empty.status).toBe(400);
    expect(empty.body.error).toBe("Say what is wrong in a few words.");
    expect(await rows(env)).toEqual([]);
    const r = await send(env, { batch: "b1", index: 1, kind: "other", note: "The paddle should be darker wood" });
    expect(r.body).toEqual({ ok: true, edit: "The paddle should be darker wood. Keep everything else exactly as it is.", learned: true, rule: "The paddle should be darker wood." });
    expect((await rows(env))[0]).toMatchObject({ kind: "rule", text: "The paddle should be darker wood.", scope: '{"batch":"b1"}', source: "team", status: "approved" });
  });

  it("adds the team's note to the edit and to the rule", async () => {
    const env = await seed();
    const r = await send(env, { batch: "b1", index: 1, kind: "physics", note: "  the cup is on its side  " });
    expect(r.body.edit).toBe(
      "Every mango shake stands upright on its base and full, exactly as it is served: none lies on its side, is tilted, poured out or spilled. Where the picture is taken from straight above, lower the camera to a three-quarter view so each one is clearly seen standing. the cup is on its side. Keep the background, the colours and the props; the framing changes only as far as this needs.",
    );
    expect(r.body.rule).toBe(`${EXPECTED.physics.rule} The team adds: the cup is on its side.`);
    // A note of the full 300 characters is stored whole with its rule.
    const long = "x".repeat(299);
    const big = await send(env, { batch: "b1", index: 1, kind: "physics", note: long });
    expect(big.body.rule.endsWith(`${long}.`)).toBe(true);
    expect((await rows(env)).some((x) => x.text === big.body.rule)).toBe(true);
    expect((await send(env, { batch: "b1", index: 1, kind: "physics", note: "x".repeat(301) })).status).toBe(400);
  });

  it("uses the post's own product: an offer's first product, 'product' for a camera file or a post without one", async () => {
    const env = await seed();
    expect((await send(env, { batch: "b1", index: 4, kind: "physics" })).body.edit).toMatch(/^Every avocado juice stands upright on its base and full/);
    expect((await send(env, { batch: "b1", index: 2, kind: "physics" })).body.edit).toMatch(/^Every product stands upright on its base and full/);
    expect((await send(env, { batch: "b1", index: 3, kind: "product" })).body.edit).toMatch(/^Make the product exactly as in its product photo/);
  });

  it("stores the same rule once and counts the repeat", async () => {
    const env = await seed();
    for (let i = 0; i < 3; i++) expect((await send(env, { batch: "b1", index: 1 + (i % 2), kind: "physics" })).body.learned).toBe(true);
    // The same reason on another of the client's months is the same rule.
    await send(env, { batch: "b2", index: 1, kind: "physics" });
    const stored = await rows(env);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ text: EXPECTED.physics.rule, seen: 4, scope: "", batch: "b2" });
    // A different note is a different rule.
    await send(env, { batch: "b1", index: 1, kind: "physics", note: "even on the paddle" });
    expect(await rows(env)).toHaveLength(2);
  });

  it("brand-wide reasons reach every month of the client; month reasons stay in their month", async () => {
    const env = await seed();
    for (const kind of ["physics", "unreal", "product", "hands", "text", "colours"]) await send(env, { batch: "b1", index: 1, kind });
    await send(env, { batch: "b1", index: 1, kind: "other", note: "Darker wood" });
    const line = (rule: string) => `The team's rule: ${rule}`;
    const november = await lessonsFor(env, "c1", { batch: "b1", post: 1 });
    const december = await lessonsFor(env, "c1", { batch: "b2", post: 5 });
    const anywhere = await lessonsFor(env, "c1");
    for (const kind of ["physics", "unreal", "product", "hands"] as const) {
      expect(november, kind).toContain(line(EXPECTED[kind].rule));
      expect(december, kind).toContain(line(EXPECTED[kind].rule));
      expect(anywhere, kind).toContain(line(EXPECTED[kind].rule));
    }
    for (const rule of [EXPECTED.text.rule, EXPECTED.colours.rule, "Darker wood."]) {
      expect(november).toContain(line(rule));
      expect(december).not.toContain(line(rule));
      expect(anywhere).not.toContain(line(rule));
    }
    expect(november).toHaveLength(7);
    expect(december).toHaveLength(4);
    // The same month reason in a second month is no longer one month's accident: it is the brand's.
    await send(env, { batch: "b2", index: 1, kind: "text" });
    expect(await lessonsFor(env, "c1", { batch: "b9" })).toContain(line(EXPECTED.text.rule));
  });

  it("the rule is in the next picture's prompt for a later month, and the review's findings never crowd it out", async () => {
    const env = await seed();
    await send(env, { batch: "b1", index: 1, kind: "physics" });
    // The review finds a dozen brand-wide things afterwards, each seen more often than the team's rule.
    for (let i = 0; i < PROMPT_LESSONS + 2; i++) {
      await rememberLesson(env, "c1", null, "text", `Writing in the picture: sign ${i}`, "client");
      await rememberLesson(env, "c1", null, "text", `Writing in the picture: sign ${i}`, "client");
    }
    const lines = await lessonsFor(env, "c1", { batch: "b2", post: 1 });
    expect(lines[0]).toBe(`The team's rule: ${EXPECTED.physics.rule}`);
    // The team's rule and the ten most repeated of the others.
    expect(lines).toHaveLength(1 + PROMPT_LESSONS);
    const brief: PostBrief = { post: true, index: 1, type: "product", title: "December", brief: "The mango shake on ice.", palette: [], style: "", theme: "", format: "4:5", ref: "", refIsSource: false, hasProduct: true, product: "a filled cup", lessons: lines };
    expect(buildPostPrompt(brief)).toContain(`- The team's rule: ${EXPECTED.physics.rule}`);
  });

  it("refuses someone else's month, a missing post and an unknown reason; learns nothing then", async () => {
    const env = await seed();
    const stranger = await send(env, { batch: "b1", index: 1, kind: "physics" }, OTHER);
    expect(stranger.status).toBe(404);
    expect(stranger.body.error).toBe("Plan not found.");
    expect((await send(env, { batch: "b1", index: 99, kind: "physics" })).status).toBe(404);
    expect((await send(env, { batch: "b1", index: 1, kind: "silly" })).status).toBe(400);
    expect((await send(env, { batch: "nope", index: 1, kind: "physics" })).status).toBe(404);
    expect(await rows(env)).toEqual([]);
    // The owner, a member of the month and an admin may.
    await env.DB.prepare("INSERT INTO batch_members (batch, user, assigned_by, created) VALUES ('b1', 'u3', 'u1', 1)").run();
    expect((await send(env, { batch: "b1", index: 1, kind: "physics" }, OTHER)).status).toBe(200);
    expect((await send(env, { batch: "b1", index: 1, kind: "physics" }, ADMIN)).status).toBe(200);
    expect(await rows(env)).toHaveLength(1);
  });

  it("answers the edit even when nothing can be learned: a month without a client, a rule an admin rejected", async () => {
    const env = await seed();
    const none = await send(env, { batch: "b3", index: 1, kind: "physics" });
    expect(none.body).toEqual({ ok: true, edit: EXPECTED.physics.edit, learned: false, rule: EXPECTED.physics.rule });
    expect(await rows(env)).toEqual([]);
    await send(env, { batch: "b1", index: 1, kind: "hands" });
    await env.DB.prepare("UPDATE lessons SET status = 'rejected' WHERE client = 'c1'").run();
    const again = await send(env, { batch: "b1", index: 1, kind: "hands" });
    expect(again.body).toMatchObject({ ok: true, edit: EXPECTED.hands.edit, learned: false });
    // It stays rejected and reaches no prompt.
    expect((await rows(env)).map((x) => x.status)).toEqual(["rejected"]);
    expect(await lessonsFor(env, "c1", { batch: "b1" })).toEqual([]);
  });
});
