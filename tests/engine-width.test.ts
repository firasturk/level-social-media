import { afterEach, describe, expect, it, vi } from "vitest";
import { advanceBatch, GOOGLE_SYNC_PARALLEL } from "../server/engine";
import { concurrency } from "../server/env";
import { ENGINE_KEY_SETTING, setSetting } from "../server/settings";
import { CLEAN_REVIEW, countOf, drive, gate, googleVendor, pass, seedMonth, stateOf, tasksOf } from "./support/google-run";

/**
 * How many pictures start in one pass (27 Nov 2026: only two of nine were ever "processing"
 * although MAX_CONCURRENT_GENERATIONS is "6"; the nine took 201 s).
 *
 * The cause is GOOGLE_SYNC_PARALLEL in server/engine.ts: synchronous Google and Vertex pictures
 * are held to two at once, because each holds its reference pictures and its 2K result in the
 * Worker's memory, and six, then four, took the isolate past its 128 MB on 27 Oct. That limit is
 * deliberate and stays. What changed: a slot is handed to the next picture as soon as its picture
 * is saved, not when its review ends, so two pictures are always being made.
 */

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("how many pictures start in one pass", () => {
  it("the setting allows six", () => {
    expect(concurrency({ MAX_CONCURRENT_GENERATIONS: "6" } as never)).toBe(6);
    expect(concurrency({ MAX_CONCURRENT_GENERATIONS: "12" } as never)).toBe(6);
    expect(GOOGLE_SYNC_PARALLEL).toBe(2);
  });

  it("Google, synchronous: two of nine start, the other seven wait; never more than two are being made", async () => {
    const env = await seedMonth(9);
    const hold = gate();
    const vendor = googleVendor({ picture: () => hold.wait });
    const first = await pass(env);
    expect(await countOf(env, "processing")).toBe(2);
    expect(await countOf(env, "queued")).toBe(7);
    expect(vendor.prompts).toHaveLength(2);
    // A second driver at the same moment (the cron beside the client's tick) starts nothing more.
    const second = await pass(env);
    expect(await countOf(env, "processing")).toBe(2);
    expect(vendor.prompts).toHaveLength(2);
    hold.open();
    await first.settled();
    await second.settled();
    // The pass refills its slots as pictures finish: all nine are made, two at a time.
    expect(vendor.prompts).toHaveLength(9);
    expect(vendor.widest).toBe(2);
    expect((await tasksOf(env)).map((t) => t.status)).toEqual(Array(9).fill("ready"));
    expect(await stateOf(env)).toBe("idle");
  });

  it("an engine that makes the picture on its own side (Higgsfield): six of nine start in one pass", async () => {
    const env = await seedMonth(9, { model: "nano-banana-pro" });
    await setSetting(env, ENGINE_KEY_SETTING, "id:secret");
    let submitted = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input instanceof Request ? input.url : input);
        if (url.endsWith("/files/generate-upload-url")) return json({ upload_url: "https://up.test/put", public_url: "https://cdn.test/product.jpg" });
        if (url.startsWith("https://up.test/")) return new Response("", { status: 200 });
        if (/\/requests\/[^/]+\/status/.test(url)) return json({ status: "in_progress" });
        if (url.startsWith("https://higgsfield.test/")) return json({ request_id: `hf-${++submitted}`, status: "queued" });
        throw new Error(`A call the test did not expect: ${url}`);
      }),
    );
    await advanceBatch(env, "b1", {});
    expect(submitted).toBe(6);
    expect(await countOf(env, "processing")).toBe(6);
    expect(await countOf(env, "queued")).toBe(3);
  });
});

describe("a slot does not wait for its picture's review", () => {
  // The early hand-over is switched off (REVIEWS_ALONGSIDE = 0, 1 Dec 2026); this describes it for when it is measured and switched on again.
  it.skip("the third picture starts while the first two are still being reviewed, and the month is not settled early", async () => {
    const env = await seedMonth(3);
    const reviews = gate();
    const vendor = googleVendor({
      review: async () => {
        await reviews.wait;
        return CLEAN_REVIEW;
      },
    });
    const run = await pass(env);
    // Pictures 1 and 2 are saved; their reviews are held back. Picture 3 is made meanwhile.
    await vi.waitFor(() => expect(vendor.prompts).toHaveLength(3));
    await vi.waitFor(async () => expect((await tasksOf(env)).filter((t) => t.output).length).toBe(3));
    const during = await tasksOf(env);
    expect(during.every((t) => t.status === "review" && /still running/.test(t.qa?.notes ?? ""))).toBe(true);
    // Nothing is queued or in flight, but the reviews may still ask for a retake: the month stays running.
    expect(await stateOf(env)).toBe("running");
    reviews.open();
    await run.settled();
    expect((await tasksOf(env)).map((t) => t.status)).toEqual(["ready", "ready", "ready"]);
    expect(await stateOf(env)).toBe("idle");
    expect(vendor.widest).toBeLessThanOrEqual(2);
  });

  // Depends on the early hand-over too (see above).
  it.skip("two slots handed over at the same moment still start two pictures, not four; and at most two reviews run beside the pictures", async () => {
    const env = await seedMonth(6);
    const reviews = gate();
    const later = gate();
    const vendor = googleVendor({
      // Pictures 1 and 2 come back at once; the ones after them are held back.
      picture: (n) => (n > 2 ? later.wait : undefined),
      review: async () => {
        await reviews.wait;
        return CLEAN_REVIEW;
      },
    });
    const run = await pass(env);
    const settle = () => new Promise((r) => setTimeout(r, 40));
    // 1 and 2 are saved together and both hand their slot over: two passes read the free slots at
    // the same moment. Together they start pictures 3 and 4, never 3 to 6 (the width is a memory limit).
    await vi.waitFor(() => expect(vendor.prompts).toHaveLength(4));
    await settle();
    expect(vendor.prompts).toHaveLength(4);
    expect(vendor.open).toBe(2);
    expect(await countOf(env, "processing")).toBe(2);
    expect(await countOf(env, "queued")).toBe(2);
    // 3 and 4 are saved while two reviews are already running: they keep their slots until their
    // own reviews end, as before, so pictures 5 and 6 wait.
    later.open();
    await vi.waitFor(async () => expect((await tasksOf(env)).filter((t) => t.output).length).toBe(4));
    await settle();
    expect(vendor.prompts).toHaveLength(4);
    expect(await countOf(env, "queued")).toBe(2);
    reviews.open();
    await run.settled();
    expect(vendor.prompts).toHaveLength(6);
    expect((await tasksOf(env)).every((t) => t.status === "ready")).toBe(true);
    expect(vendor.widest).toBe(2);
    expect(await stateOf(env)).toBe("idle");
  });

  it("a whole month through one held pass: nine pictures, two at a time, all reviewed", async () => {
    const env = await seedMonth(9);
    const vendor = googleVendor();
    await drive(env);
    expect(vendor.prompts).toHaveLength(9);
    expect(vendor.reviews).toHaveLength(9);
    expect(vendor.widest).toBeLessThanOrEqual(2);
    expect((await tasksOf(env)).every((t) => t.status === "ready" && t.qa?.automated === true)).toBe(true);
    expect(await stateOf(env)).toBe("idle");
  });
});
