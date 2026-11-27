import { afterEach, describe, expect, it, vi } from "vitest";
import { lessonsFor } from "../server/lessons";
import { reviewNotes, selfFixable } from "../server/engine";
import { HARD_KINDS, splitFindings, type FlagKind, type PostFlag } from "../shared/qa";
import type { QA } from "../shared/types";
import { CLEAN_REVIEW, drive, googleVendor, seedMonth, stateOf, tasksOf } from "./support/google-run";

/**
 * What holds a picture for a person (27 Nov 2026: seven of nine good pictures were left "to check"
 * by judgment notes such as "Not like its grid tile: the orange sunglasses from the tile are
 * missing"). Only HARD findings stay in `flags` and make a picture "review"; judgment notes go to
 * `remarks` and the picture is "ready". A picture that makes no physical sense is made again once
 * by itself. The engine runs end to end over the fakes with a mocked vendor.
 */

afterEach(() => vi.unstubAllGlobals());

const flag = (kind: FlagKind, text = kind): PostFlag => ({ kind, text });
const lessonRows = async (env: Awaited<ReturnType<typeof seedMonth>>) =>
  (await env.DB.prepare("SELECT kind, text, scope, source, status FROM lessons ORDER BY first, kind").all<{ kind: string; text: string; scope: string; source: string; status: string }>()).results;

describe("hard findings and judgment notes", () => {
  it("names the hard kinds; every other kind is a remark", () => {
    expect([...HARD_KINDS].sort()).toEqual(["bag", "foreign", "invented", "people", "physics", "product", "text"]);
    const all: FlagKind[] = ["product", "size", "invented", "text", "bag", "foreign", "people", "physics", "tile", "ailook", "staging", "idea", "client", "brand", "similar"];
    const { flags, remarks } = splitFindings(all.map((k) => flag(k)));
    expect(flags.map((f) => f.kind)).toEqual(["product", "invented", "text", "bag", "foreign", "people", "physics"]);
    expect(remarks.map((f) => f.kind)).toEqual(["size", "tile", "ailook", "staging", "idea", "client", "brand", "similar"]);
    expect(splitFindings(undefined)).toEqual({ flags: [], remarks: [] });
  });

  it("says on the card what holds the picture, or that nothing does", () => {
    expect(reviewNotes([flag("physics")], [flag("tile")])).toBe("1 thing to check before publishing.");
    expect(reviewNotes([flag("physics"), flag("text")], [])).toBe("2 things to check before publishing.");
    expect(reviewNotes([], [flag("tile"), flag("idea")])).toBe("Checked: nothing to fix. 2 notes to read if you wish.");
    expect(reviewNotes([], [flag("tile")])).toBe("Checked: nothing to fix. 1 note to read if you wish.");
    expect(reviewNotes([], [])).toMatch(/^Checked: the product matches its photo/);
  });

  it("retakes by itself for a wrong product and for physics, never for people or for a remark", () => {
    const qa = (flags: PostFlag[], remarks: PostFlag[] = []): QA => ({ found: false, count: 0, box: [], productConcern: false, notes: "", automated: true, flags, remarks });
    expect(selfFixable(qa([flag("physics"), flag("product"), flag("people")])).map((f) => f.kind)).toEqual(["physics", "product"]);
    expect(selfFixable(qa([], [flag("tile"), flag("staging"), flag("size"), flag("idea"), flag("brand"), flag("ailook"), flag("similar")]))).toEqual([]);
    expect(selfFixable({ ...qa([flag("physics")]), automated: false })).toEqual([]);
  });
});

describe("the review of a made picture", () => {
  it("a picture with judgment notes only is ready: the notes are remarks, and the month remembers them", async () => {
    const env = await seedMonth(1, { brief: { grid: "A sunny feed of drinks on wooden paddles.", tile: "Tile 1 (row 1, col 1): a bottle on a paddle beside orange sunglasses. Product: a capped bottle lying on the paddle." } });
    const vendor = googleVendor({
      review: () => ({ ...CLEAN_REVIEW, tile: "the orange sunglasses from the tile are missing", idea: "the paddle is a tray", staging: "the cup sits on a book", aiLook: "none" }),
    });
    await drive(env);
    expect(vendor.prompts).toHaveLength(1);
    const [t] = await tasksOf(env);
    expect(t.status).toBe("ready");
    expect(t.qa?.automated).toBe(true);
    expect(t.qa?.flags).toEqual([]);
    expect(t.qa?.remarks).toEqual([
      { kind: "tile", text: "Not like its grid tile: the orange sunglasses from the tile are missing" },
      { kind: "staging", text: "Not how it is served: the cup sits on a book" },
      { kind: "idea", text: "Not like its idea: the paddle is a tray" },
    ]);
    expect(t.qa?.notes).toBe("Checked: nothing to fix. 3 notes to read if you wish.");
    expect(t.auto_retries).toBe(0);
    // Remarks are remembered for their own month, as the review's findings always were.
    const rows = await lessonRows(env);
    expect(rows.map((r) => r.kind).sort()).toEqual(["idea", "staging", "tile"]);
    expect(rows.every((r) => r.source === "review" && r.status === "approved" && r.scope === '{"batch":"b1"}')).toBe(true);
    expect(await lessonsFor(env, "c1", { batch: "b1" })).toHaveLength(3);
    expect(await lessonsFor(env, "c1", { batch: "another-month" })).toEqual([]);
    expect(await stateOf(env)).toBe("idle");
    expect(vendor.other).toEqual([]);
  });

  it("a picture that makes no physical sense is made again once by itself, with the finding as the note", async () => {
    const env = await seedMonth(1);
    const vendor = googleVendor({
      review: (n) => (n === 1 ? { ...CLEAN_REVIEW, physics: "the filled cup lies on its side on the paddle", tile: "ignored without a tile" } : CLEAN_REVIEW),
    });
    await drive(env);
    // Two pictures were paid for: the first take and its one automatic retake.
    expect(vendor.prompts).toHaveLength(2);
    expect(vendor.reviews).toHaveLength(2);
    expect(vendor.prompts[0]).not.toContain("NEW TAKE");
    expect(vendor.prompts[1]).toContain("NEW TAKE: the earlier picture of this post was rejected by the review");
    expect(vendor.prompts[1]).toContain("Make it physically right, exactly as it is really served: a filled cup, glass, bowl or dish stands upright and full");
    expect(vendor.prompts[1]).toContain("(Does not make physical sense: the filled cup lies on its side on the paddle).");
    const [t] = await tasksOf(env);
    expect(t.status).toBe("ready");
    expect(t.auto_retries).toBe(1);
    expect(t.qa?.flags).toEqual([]);
    const takes = (await env.DB.prepare("SELECT status FROM post_takes WHERE batch = 'b1'").all<{ status: string }>()).results;
    expect(takes.map((x) => x.status)).toEqual(["made", "made"]);
    // The finding is remembered for its month, worded as a rule that does not describe the wrong picture.
    const line = (await lessonsFor(env, "c1", { batch: "b1" })).find((l) => l.startsWith("Physical sense:"));
    expect(line).toContain("Filled cups, glasses, bowls and dishes stand upright and full");
    expect(line).not.toContain("paddle");
    expect(await stateOf(env)).toBe("idle");
  });

  it("the retake is the only one: a second physics finding holds the picture for a person", async () => {
    const env = await seedMonth(1);
    const vendor = googleVendor({ review: () => ({ ...CLEAN_REVIEW, physics: "the drink is poured out into a plate" }) });
    await drive(env);
    expect(vendor.prompts).toHaveLength(2);
    const [t] = await tasksOf(env);
    expect(t.status).toBe("review");
    expect(t.auto_retries).toBe(1);
    expect(t.qa?.flags).toEqual([{ kind: "physics", text: "Does not make physical sense: the drink is poured out into a plate" }]);
    // The card says plainly what to do next: the same wrong picture is not left there without a word.
    expect(t.qa?.notes).toBe("1 thing to check before publishing. Still not right after one automatic retake: change the idea's camera or pose, or tap What's wrong again.");
  });

  it("a queued retake brings a month that had settled back to running", async () => {
    const env = await seedMonth(1);
    let settledEarly = false;
    const vendor = googleVendor({
      review: async (n) => {
        if (n > 1) return CLEAN_REVIEW;
        // Another driver settles the month while this review is still being read.
        await env.DB.prepare("UPDATE batches SET state = 'idle' WHERE id = 'b1'").run();
        settledEarly = true;
        return { ...CLEAN_REVIEW, physics: "the cup floats above the table" };
      },
    });
    await drive(env);
    expect(settledEarly).toBe(true);
    const [t] = await tasksOf(env);
    // The retake did not wait in an idle month: it was made and reviewed.
    expect(vendor.prompts).toHaveLength(2);
    expect(t.status).toBe("ready");
  });

  it("a problem with the people holds the picture and is not retaken by itself; its remark stays apart", async () => {
    const env = await seedMonth(1);
    const vendor = googleVendor({ review: () => ({ ...CLEAN_REVIEW, people: "A second person stands behind the counter.", sizeRight: false }) });
    await drive(env);
    expect(vendor.prompts).toHaveLength(1);
    const [t] = await tasksOf(env);
    expect(t.status).toBe("review");
    expect(t.auto_retries).toBe(0);
    expect(t.qa?.flags).toEqual([{ kind: "people", text: "A second person stands behind the counter." }]);
    expect(t.qa?.remarks).toEqual([{ kind: "size", text: "The product's size or the way it is held is not real." }]);
    expect(t.qa?.productConcern).toBe(false);
  });

  it("a hard finding is not retaken when the month's automatic retakes are off: it holds the picture and says why", async () => {
    const env = await seedMonth(1, { config: { autoRetakes: false } });
    const vendor = googleVendor({ review: () => ({ ...CLEAN_REVIEW, productSame: false, productIssue: "the cup lost its lid", brand: "ignored without a brand" }) });
    await drive(env);
    expect(vendor.prompts).toHaveLength(1);
    const [t] = await tasksOf(env);
    expect(t.status).toBe("review");
    expect(t.qa?.flags).toEqual([{ kind: "product", text: "the cup lost its lid" }]);
    expect(t.qa?.notes).toContain("Not made again by itself: automatic retakes are off for this month.");
    expect(t.edit).toBeNull();
  });

  it("a review that could not run still holds the picture for a manual check", async () => {
    const env = await seedMonth(1);
    googleVendor({
      review: () => {
        throw new Error("the vision model is down");
      },
    });
    await drive(env);
    const [t] = await tasksOf(env);
    expect(t.status).toBe("review");
    expect(t.qa?.automated).toBe(false);
    expect(t.qa?.notes).toMatch(/^Automatic review unavailable/);
    expect(t.output).toMatch(/^u1\/b1\/output\/t1\//);
  });
});
