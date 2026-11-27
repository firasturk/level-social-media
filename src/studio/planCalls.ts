/**
 * The planning calls of a month, in one place: the brief read into a draft, the draft applied,
 * each post's scene written, a month planned from a library grid and its products matched. The
 * four-stage workflow (Flow.tsx), the workspace (Workspace.tsx) and the Month screen
 * (month/MonthScreen.tsx) all send the same requests through here; what each shows around a call
 * (its messages, its waiting state) stays with the caller.
 */
import { post, postForm } from "@/api";
import { rasterize } from "@/lib/image";
import type { PlanDraft } from "@shared/draft";
import type { Post } from "@shared/posts";

/** A request read into a draft of posts (a text call); the month does not change until the draft is applied. `only`: the month becomes the draft's posts alone. */
export async function draftCampaign(batch: string, brief: string, files: File[] = [], only = false): Promise<PlanDraft> {
  const form = new FormData();
  form.set("batch", batch);
  form.set("brief", brief);
  for (const f of files.slice(0, 12)) {
    const ready = await rasterize(f);
    form.append("file", ready, ready.name);
  }
  if (only) form.set("only", "1");
  return (await postForm<{ draft: PlanDraft }>("/api/studio/posts/campaign/draft", form)).draft;
}

/** The draft written into the month; answers how many posts it added. */
export async function applyPlanDraft(id: string): Promise<number> {
  return (await post<{ added: number }>(`/api/studio/posts/drafts/${encodeURIComponent(id)}/apply`, {})).added;
}

/** Each post's scene written for its product (all posts, or the ones named). A month with no look to write from answers 409. */
export function writePostScenes(batch: string, sig?: string, indexes?: number[]): Promise<unknown> {
  return post("/api/studio/posts/shots", { batch, sig, indexes });
}

/** The month planned from a library grid ("style:<id>"), tile by tile. */
export async function planFromGrid(batch: string, ref: string, opts: { notes?: string; count?: number; force?: boolean } = {}): Promise<Post[]> {
  const r = await post<{ plan: Post[] }>("/api/studio/posts/grid-ideas", {
    batch,
    ref,
    notes: opts.notes || undefined,
    count: opts.count,
    force: opts.force || undefined,
  });
  return r.plan;
}

/** A grid's posts get their products by themselves: earlier months' or the client's Drive photos. */
export async function fillGridProducts(batch: string): Promise<{ index: number; product: string; source: string }[]> {
  return (await post<{ filled: { index: number; product: string; source: string }[] }>("/api/studio/posts/products/fill", { batch })).filled;
}
