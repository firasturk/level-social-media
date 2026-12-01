/**
 * The Month screen: the studio as one screen, which is the month's grid itself. A client and a
 * month at the top, the grid in the middle as the client's feed will look, one request box at the
 * bottom, and a panel beside the grid for the tile that is selected. A request on an empty month
 * plans it and makes its pictures in one go, with no screen in between; on a month that has posts
 * it is a request to the planner. Every call is one the four-stage workflow already made: the data
 * and the handlers come from the workspace (Workspace.tsx), the planning calls from planCalls.ts.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { X } from "lucide-react";
import { get, post } from "@/api";
import { askConfirm } from "@/lib/confirm";
import { canvasBlob, facesOf, renderOverlay } from "@/lib/overlay";
import { fitImage, saveBlob } from "@/lib/zip";
import { Orb } from "@/components/Orb";
import { carouselEntries } from "@shared/carousel";
import { initials } from "@shared/clients";
import type { Config } from "@shared/config";
import { inFlight, monthCounts, taskForPost } from "@shared/counts";
import type { PlanDraft } from "@shared/draft";
import type { OverlaySpec } from "@shared/overlay";
import { monthLabel, postFileName, type Post } from "@shared/posts";
import { costSafe } from "@shared/pricing";
import type { ToolIntent } from "@shared/promptbox";
import type { PostFlag } from "@shared/qa";
import { confirmScope } from "@shared/scope";
import type { StyleItem } from "@shared/styles";
import { feedOrder } from "@shared/testgrid";
import type { Client, Task, User } from "@shared/types";
import IdeasChat from "../IdeasChat";
import type { Card } from "../IntentCard";
import MediaIntake from "../MediaIntake";
import type { IntakeAnswer, MediaRoute } from "../mediaApi";
import { applyPlanDraft, draftCampaign, fillGridProducts, planFromGrid, writePostScenes } from "../planCalls";
import { briefWithIdeas, ideaLine, readLine, SOURCE_LABEL, type IdeaProposal } from "@shared/research";
import type { Page } from "../Sidebar";
import StyleScreen, { styleThumb } from "../StyleGallery";
import GridTiles from "./GridTiles";
import RequestBox from "./RequestBox";
import TilePanel, { type FixState } from "./TilePanel";
import TopBar, { type MenuItem } from "./TopBar";
import {
  buildBrief,
  countLine,
  DEFAULT_POSTS,
  draftKeeper,
  dropTarget,
  fallbackEdit,
  gridPostCount,
  knownLine,
  makingLine,
  phaseLine,
  postsNamed,
  runKeeper,
  RUN_PATIENCE_MS,
  suggestions,
  wantsLastMonth,
  type Phase,
  type PlanningRun,
  type Unsent,
  type WrongKind,
  proposalKeeper,
  type KeptProposal,
} from "./request";
import "./month.css";

export interface MonthScreenProps {
  user: User;
  /** The active clients (the picker) and the one open. */
  clients: Client[];
  client: Client;
  onClient: (id: string) => void;
  month: string;
  onMonth: (m: string) => void;
  /** The month's saved state: null when the client has no month here yet. */
  batchId: string | null;
  config: Config | null;
  plan: Post[];
  tasks: Task[];
  /** Product photos in this month. */
  products: number;
  /** The client's latest month before this one, when this one does not exist yet. */
  previousMonth: string | null;
  /** The month is still opening, or failed to open (with a way to try again). */
  loading: boolean;
  onRetryOpen?: () => void;
  /** Pictures are being made. */
  running: boolean;
  /** Why the month stopped, when it did, and the way to carry on. */
  paused: string | null;
  onResume: () => void;
  engineReady: boolean;
  /** No engine: an admin gets the Connection dialog, a member is told who can connect it. */
  onEngine: () => void;
  overlay: OverlaySpec;
  logoSrc: string | null;
  outputThumb: (t: Task) => string;
  outputUrl: (t: Task) => string;
  /** The review's hard faults on a finished picture. */
  flagsOf: (t: Task) => PostFlag[];
  ensurePlan: () => Promise<string>;
  /** Posts the last Make left out, each with its reason (no photo of its product, an unfilled offer, a conflict). */
  notMade?: { index: number; why: string; kind: "product" | "offer" | "blocked" }[];
  refresh: () => Promise<void>;
  /** This month started from the last one (its look, colours and products). */
  onContinue: () => Promise<void>;
  /** Makes pictures: the posts still to make, or the ones named (`again`: another version; `retake`: of the same idea). */
  onGenerate: (indexes?: number[], again?: boolean, retake?: boolean) => Promise<void>;
  onSavePlan: (next: Post[]) => Promise<boolean>;
  /** Changes one picture as the words ask; false when it could not be started (the reason was shown). */
  onRevise: (taskId: string, edit: string) => Promise<boolean>;
  onRestorePicture: (index: number, key: string) => Promise<void>;
  onShare: () => void;
  onExport: () => void;
  exporting: boolean;
  exportNote: string;
  onFeedPdf: () => void;
  /** The month's standing rules for the words (the planner's "forget the rules"). */
  onNotes: (notes: string) => void;
  /** The full post editor (text, photo and video tools, versions). */
  onOpenEditor: (index: number) => void;
  /** The brand kit, drawn in a drawer. */
  kit: ReactNode;
  onPage: (p: Page) => void;
  /** Admins only: the four-stage workflow and the old board. */
  onAdvanced?: () => void;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onSignOut: () => void;
  teamUnread: number;
  pendingApprovals: number;
  /** A post another screen asked to open (a Team message's card). */
  focus?: { index: number; at: number } | null;
}

interface ChatAnswer {
  kind?: "ideas" | "intent";
  reply: string;
  make: number[];
  intent?: ToolIntent;
  canRun?: boolean;
}

/** Months whose planning this tab is running now: a screen opened again on one waits instead of starting it twice. */
const PLANNING = new Set<string>();
/** The page is being left (a reload, a closed tab): a request cut off by that is no failure, and the month's run stays kept for the page that opens next. */
let leaving = false;
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", () => void (leaving = true));
  window.addEventListener("pagehide", () => void (leaving = true));
  window.addEventListener("pageshow", () => void (leaving = false));
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const store = (): Storage | null => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};
/** A record without one of its entries. */
function without<T>(record: Record<string, T>, key: string | number): Record<string, T> {
  const next = { ...record };
  delete next[String(key)];
  return next;
}
/** A failure as one plain sentence, without amounts a member is not shown. */
const plain = (e: unknown, fallback: string) => {
  const m = costSafe(((e as Error)?.message || "").trim());
  return m ? (/[.!?]$/.test(m) ? m : `${m}.`) : fallback;
};

/** The screen is made again for another client or month: what was typed for one never shows on another. */
export default function MonthScreen(p: MonthScreenProps) {
  return <Month key={`${p.client.id}|${p.month}`} {...p} />;
}

function Month(p: MonthScreenProps) {
  const { client, month, plan, tasks } = p;
  const isAdmin = p.user.role === "admin";
  const key = `${client.id}|${month}`;
  /** The newest props, for work that carries on across renders (planning takes a minute or more). */
  const live = useRef(p);
  live.current = p;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const untilLive = async (test: (now: MonthScreenProps) => boolean, ms = 8000) => {
    const t0 = Date.now();
    while (!test(live.current)) {
      if (Date.now() - t0 > ms || !alive.current) return false;
      await sleep(60);
    }
    return true;
  };

  /* ── What was typed or picked but not sent: kept for this tab, per client and month ── */
  const keep = useMemo(() => draftKeeper(store()), []);
  const runs = useMemo(() => runKeeper(store()), []);
  const [unsent, setUnsent] = useState<Unsent>(() => keep.read(client.id, month));
  useEffect(() => keep.write(client.id, month, unsent), [keep, client.id, month, unsent]);
  /** The idea proposed for this month's request, until it is accepted, changed or put aside. */
  const proposals = useMemo(() => proposalKeeper(store()), []);
  const [proposal, setProposal] = useState<KeptProposal | null>(() => proposals.read(client.id, month));
  useEffect(() => proposals.write(client.id, month, proposal), [proposals, client.id, month, proposal]);

  const [selected, setSelected] = useState<number | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [chatting, setChatting] = useState(false);
  const [fixes, setFixes] = useState<Record<number, FixState>>({});
  const [picking, setPicking] = useState(false);
  const [intake, setIntake] = useState<MediaRoute | null>(null);
  const [kitOpen, setKitOpen] = useState(false);
  const [toolCard, setToolCard] = useState<Card | null>(null);
  const [focusKey, setFocusKey] = useState(0);
  /** Where the planning is, for the status line; null when nothing is being planned. */
  const [phase, setPhase] = useState<{ phase: Phase; at: number; count: number | null } | null>(() => {
    const run = runs.read(client.id, month);
    return run ? { phase: run.step === "make" ? "start" : run.kind === "grid" ? "grid" : "ideas", at: run.at, count: run.count } : null;
  });
  const show = (ph: Phase, at: number, count: number | null) => {
    if (alive.current) setPhase({ phase: ph, at, count });
  };
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!phase) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase]);

  /* ── The month in numbers and tiles ── */
  const approvals = useMemo(() => p.config?.approvals ?? {}, [p.config]);
  const counts = useMemo(() => monthCounts(plan, tasks, p.config, (t) => p.flagsOf(t as Task).length), [plan, tasks, p.config]); // eslint-disable-line react-hooks/exhaustive-deps
  const approved = Object.values(approvals).filter((a) => a.status === "approved").length;
  const changes = Object.values(approvals).filter((a) => a.status === "changes").length;
  const entries = useMemo(
    () =>
      carouselEntries(
        feedOrder(plan)
          .map((i) => plan.find((x) => x.index === i))
          .filter((x): x is Post => !!x),
      ),
    [plan],
  );
  const making = counts.making > 0 || p.running;
  const empty = !plan.length;
  const gridLed = plan.length > 0 && plan.every((x) => /^Tile \d+/.test(x.tile ?? ""));
  const doneTask = (index: number) => tasks.find((t) => t.post === index && t.output) ?? null;
  const selectedPost = selected !== null ? (plan.find((x) => x.index === selected) ?? null) : null;
  const selectedEntry = selectedPost ? entries.find((e) => e.post.index === selectedPost.index) : undefined;
  useEffect(() => {
    if (selected !== null && plan.length && !plan.some((x) => x.index === selected)) setSelected(null);
  }, [plan, selected]);
  useEffect(() => {
    if (p.focus?.index) setSelected(p.focus.index);
  }, [p.focus?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── A request on an empty month: planned and made in one go ── */
  const giveBack = (run: PlanningRun, why: string) => {
    if (leaving) return;
    runs.write(client.id, month, null);
    if (!alive.current) {
      // The screen has moved on: the request waits in this month's box for the next visit.
      const kept = keep.read(client.id, month);
      keep.write(client.id, month, { ...kept, text: run.text, grid: run.grid });
      return;
    }
    // An accepted idea that could not be planned is still on the screen: it is accepted again, not typed again.
    if (proposals.read(client.id, month)) {
      setPhase(null);
      toast.error(`${why} The idea is still here: press “Make this grid” to try again.`, { duration: 12000 });
      return;
    }
    setUnsent((u) => ({ ...u, text: run.text, grid: run.grid }));
    setPhase(null);
    toast.error(`${why} Your request is back in the box: press Enter to try again.`, { duration: 12000 });
  };

  /** The pictures the month still needs, started without asking when it has 12 posts or fewer. */
  const makeAll = async () => {
    runs.write(client.id, month, null);
    const n = live.current.plan.length;
    if (n > 12) {
      const scope = confirmScope({ target: { kind: "month", month, designs: n }, effect: "first-image" });
      if (!(await askConfirm(scope.message, { ok: scope.ok, danger: false, cancel: "Not now" }))) {
        setPhase(null);
        return;
      }
    }
    await live.current.onGenerate();
    if (alive.current) setPhase(null);
  };

  /** The plan exists: its scenes are written, then the pictures are made. */
  const finishPlan = async (id: string, run: PlanningRun) => {
    await live.current.refresh();
    show("scenes", run.at, run.count);
    // Each post's product gets its photo by itself (an earlier month's, or the client's Drive): a post
    // whose product had none was left unmade without a word (27 Nov).
    await fillGridProducts(id).catch(() => undefined);
    await live.current.refresh();
    // A month with no look to write scenes from has none: the idea alone makes the picture.
    await writePostScenes(id).catch(() => undefined);
    await live.current.refresh();
    runs.write(client.id, month, { ...run, step: "make" });
    show("start", run.at, run.count);
    // The person left this month: its pictures start when they come back to it.
    if (!alive.current) return;
    if (!(await untilLive((x) => x.batchId === id && x.plan.length > 0))) return;
    await makeAll();
  };

  /**
   * Ideas first: the request is researched (Pinterest, Behance, Higgsfield) and one concept is
   * proposed, an idea per post. Nothing is planned or made until a person accepts it.
   */
  const research = async (text: string, avoid: string[] = []) => {
    if (PLANNING.has(key)) return;
    const count = postsNamed(text) ?? DEFAULT_POSTS;
    const at = Date.now();
    PLANNING.add(key);
    setAnswer(null);
    show("research", at, count);
    try {
      const id = live.current.batchId ?? (await live.current.ensurePlan());
      const r = await post<{ proposal: IdeaProposal }>("/api/studio/posts/research", { batch: id, brief: buildBrief(text, { client: client.name, month, count }), count, avoid: avoid.length ? avoid.slice(-40) : undefined }, 300_000);
      if (!alive.current) return;
      setProposal({ text, count, proposal: r.proposal, avoid });
      setUnsent((u) => ({ ...u, text: "" }));
    } catch (e) {
      if (!leaving && alive.current) toast.error(`${plain(e, "The ideas could not be written.")} Your request is kept: press Enter to try again.`, { duration: 12000 });
    } finally {
      PLANNING.delete(key);
      if (alive.current) setPhase(null);
    }
  };

  const planMonth = async (text: string, grid: Unsent["grid"], accepted?: IdeaProposal) => {
    if (PLANNING.has(key)) return;
    // A month that follows a grid, or starts from last month, has its ideas already; any other request is researched first.
    if (!grid && !accepted && !wantsLastMonth(text, live.current.previousMonth)) return research(text);
    const count = (grid ? gridPostCount(text, grid.tiles) : accepted ? accepted.ideas.length : postsNamed(text)) ?? (grid?.tiles || DEFAULT_POSTS);
    const run: PlanningRun = { kind: grid ? "grid" : "brief", at: Date.now(), text, grid, count, step: "plan" };
    PLANNING.add(key);
    runs.write(client.id, month, run);
    setUnsent((u) => ({ ...u, text: "", grid: null }));
    setAnswer(null);
    show(grid ? "grid" : "ideas", run.at, count);
    try {
      let id = live.current.batchId;
      if (!id && !grid && wantsLastMonth(text, live.current.previousMonth)) {
        show("last", run.at, count);
        await live.current.onContinue();
        await untilLive((x) => !!x.batchId, 6000);
        id = live.current.batchId;
        show("ideas", run.at, count);
      }
      if (!id) id = await live.current.ensurePlan();
      if (grid) {
        await planFromGrid(id, `style:${grid.id}`, { notes: text, count: gridPostCount(text, grid.tiles), force: true });
        // The grid's posts get their products by themselves; a post left without one says so when it is made.
        await fillGridProducts(id).catch(() => undefined);
      } else {
        const brief = buildBrief(text, { client: client.name, month, count });
        const draft = await draftCampaign(id, accepted ? briefWithIdeas(brief, accepted) : brief, [], true);
        await applyPlanDraft(draft.id);
      }
      await finishPlan(id, run);
    } catch (e) {
      giveBack(run, plain(e, "The month could not be planned."));
    } finally {
      PLANNING.delete(key);
    }
  };

  // A reload in the middle: the month's planning is picked up where it was, or the request is given back.
  const resuming = useRef(false);
  useEffect(() => {
    const step = async () => {
      const run = runs.read(client.id, month);
      const at = live.current;
      if (!run || resuming.current || at.loading) return;
      if (PLANNING.has(key)) return;
      resuming.current = true;
      PLANNING.add(key);
      try {
        if (run.step === "make") {
          if (!at.batchId || !at.plan.length) {
            if (Date.now() - run.at > 2 * RUN_PATIENCE_MS) giveBack(run, "The pictures were not started.");
            return;
          }
          const c = monthCounts(at.plan, at.tasks, at.config);
          if (c.remaining > 0 && c.making === 0 && !at.running) await makeAll();
          else {
            runs.write(client.id, month, null);
            setPhase(null);
          }
          return;
        }
        if (at.batchId && at.plan.length) {
          await finishPlan(at.batchId, run);
          return;
        }
        if (!at.batchId || Date.now() - run.at > RUN_PATIENCE_MS) {
          giveBack(run, at.batchId ? "The plan did not finish." : "The request was not sent.");
          return;
        }
        if (run.kind === "brief") {
          const r = await get<{ draft: PlanDraft | null }>(`/api/studio/posts/drafts?batch=${encodeURIComponent(at.batchId)}`).catch(() => null);
          if (r?.draft && r.draft.created >= run.at - 30_000) {
            await applyPlanDraft(r.draft.id);
            await finishPlan(at.batchId, run);
          }
        } else await at.refresh().catch(() => undefined);
      } catch (e) {
        giveBack(run, plain(e, "The month could not be planned."));
      } finally {
        PLANNING.delete(key);
        resuming.current = false;
      }
    };
    void step();
    const t = setInterval(() => void step(), 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── A request on a month that has posts: the planner's chat ── */
  const chat = async (text: string) => {
    if (!p.batchId || chatting) return;
    setChatting(true);
    setAnswer(null);
    try {
      const r = await post<ChatAnswer>("/api/studio/posts/chat", { batch: p.batchId, message: text, context: { post: selected, slide: null, asset: null } });
      setUnsent((u) => ({ ...u, text: "" }));
      await live.current.refresh();
      if (r.kind === "intent" && r.intent) {
        setAnswer("This needs a tool: confirm it on its card.");
        setToolCard({ id: crypto.randomUUID(), at: Date.now(), intent: r.intent, canRun: !!r.canRun });
        return;
      }
      setAnswer(costSafe(r.reply || "Done."));
      const make = r.make ?? [];
      if (!make.length) return;
      if (live.current.plan.length > 12 && make.length > 1) {
        const scope = confirmScope({ target: { kind: "selection", indexes: make }, effect: "new-version" });
        if (!(await askConfirm(`The changes are saved. ${scope.message}`, { ok: scope.ok, danger: false, cancel: "Keep the changes, make them later" }))) return;
      }
      await live.current.onGenerate(make, true);
    } catch (e) {
      toast.error(`${plain(e, "The request was not read.")} Your words are kept: try again.`, { duration: 10000 });
    } finally {
      setChatting(false);
    }
  };

  /** The proposal is accepted: its posts are planned and their pictures made. */
  const acceptProposal = () => {
    if (!proposal) return;
    void planMonth(proposal.text, null, proposal.proposal);
  };
  // The month has its posts: the proposal has done its work.
  useEffect(() => {
    if (!empty && proposal) setProposal(null);
  }, [empty, proposal]);
  /** Another concept for the same request; none of the ideas shown so far comes back. */
  const otherIdeas = (change = "") => {
    if (!proposal) return;
    const avoid = [...proposal.avoid, ...proposal.proposal.ideas.map(ideaLine)];
    const text = change ? `${proposal.text}\n\nAfter the first proposal the team asked: ${change}` : proposal.text;
    void research(text, avoid);
  };

  const send = async () => {
    const text = unsent.text.trim();
    const grid = unsent.grid;
    if (!text && !grid) return;
    // Words typed under a proposal change it: the ideas are written again with them.
    if (empty && proposal && text && !grid) return otherIdeas(text);
    if (empty && proposal) setProposal(null);
    if (empty) return planMonth(text, grid);
    if (grid) {
      const ok = await askConfirm(`Plan ${monthLabel(month)} again from this grid? The ${plan.length} post${plan.length === 1 ? "" : "s"} it has now are kept under Versions, and pictures already made stay until they are made again.`, { ok: "Plan it from the grid", danger: false, cancel: "Keep the month as it is" });
      if (ok) await planMonth(text, grid);
      return;
    }
    await chat(text);
  };

  /* ── A selected tile ── */
  // A fix is over when its picture is no longer being made: a new picture, or the same one when it could not be changed.
  useEffect(() => {
    setFixes((f) => {
      let next = f;
      for (const [k, v] of Object.entries(f)) {
        if (v.phase !== "making") continue;
        const any = taskForPost(tasks, Number(k));
        if (!any || inFlight(any)) continue;
        next = { ...next, [k]: any.output && any.output !== v.prev ? { ...v, phase: "done" } : { ...v, phase: "done", prev: null, same: true } };
      }
      return next;
    });
  }, [tasks, fixes]);

  const wrong = async (index: number, kind: WrongKind) => {
    const t = doneTask(index);
    if (!t || !p.batchId) return;
    setFixes((f) => ({ ...f, [index]: { prev: t.output, phase: "asking" } }));
    let edit = fallbackEdit(kind);
    let rule: string | undefined;
    try {
      const r = await post<{ edit?: string; learned?: boolean; rule?: string }>("/api/studio/posts/wrong", { batch: p.batchId, index, kind }, 60_000);
      if (r.edit?.trim()) edit = r.edit.trim();
      if (r.learned && r.rule?.trim()) rule = r.rule.trim();
    } catch {
      /* The route is not there, or did not answer: the instruction written here is used. */
    }
    const ok = await live.current.onRevise(t.id, edit);
    setFixes((f) => (ok ? { ...f, [index]: { prev: t.output, phase: "making", rule } } : without(f, index)));
  };

  const change = async (index: number, words: string): Promise<boolean> => {
    const t = doneTask(index);
    if (!t) return false;
    const ok = await live.current.onRevise(t.id, words);
    if (ok) {
      setFixes((f) => ({ ...f, [index]: { prev: t.output, phase: "making" } }));
      setUnsent((u) => ({ ...u, edits: without(u.edits, String(index)) }));
    }
    return ok;
  };

  const undo = async (index: number) => {
    const prev = fixes[index]?.prev;
    if (!prev) return;
    await live.current.onRestorePicture(index, prev);
    setFixes((f) => without(f, index));
  };

  /** One picture with its words, as a JPG: the same drawing and the same file name as the month's export. */
  const download = async (index: number) => {
    const post = plan.find((x) => x.index === index);
    const t = doneTask(index);
    if (!post || !t) return;
    try {
      const withText = p.overlay.template !== "none" && post.overlay !== false && !!(post.headline || post.subline || p.logoSrc);
      let blob: Blob;
      if (withText) blob = await canvasBlob(await renderOverlay(p.outputUrl(t), p.overlay, { headline: post.headline, subline: post.subline }, p.logoSrc, undefined, { patch: post.ov, faces: facesOf(t.qa) }), 0.92);
      else {
        const r = await fetch(p.outputUrl(t), { credentials: "same-origin" });
        if (!r.ok) throw new Error("the picture did not download");
        blob = await r.blob();
      }
      saveBlob(await fitImage(blob, "jpg", 90), postFileName(client.slug, month, index, "jpg"));
      toast.success(`Post ${index} saved to your Downloads folder.`);
    } catch (e) {
      toast.error(`Post ${index} was not saved: ${plain(e, "something went wrong.")} Press Download again.`);
    }
  };

  /** A tile dropped onto another: the dragged post takes its place in the feed. */
  const move = async (from: number, onto: number) => {
    const target = dropTarget(plan.map((x) => x.index), from, onto);
    if (!target || !p.batchId) return;
    try {
      const r = await post<{ index: number }>("/api/studio/posts/reorder", { batch: p.batchId, ...target });
      await live.current.refresh();
      setFixes({});
      setSelected((s) => (s === from ? r.index : null));
      toast.success(`Post ${from} is now post ${r.index}.`);
    } catch (e) {
      toast.error(plain(e, "The tile was not moved. Try again."));
    }
  };

  /* ── Pictures and clips of the client's own ── */
  const intakeDone = async (a: IntakeAnswer, dest: { client: string; month: string }) => {
    const made = a.created.map((x) => x.index);
    const all = [...new Set([...made, ...a.existing.map((x) => x.index)])];
    if (made.length) toast.success(`${made.length} added to the month.${a.existing.length ? ` ${a.existing.length} were already in it.` : ""}`);
    else if (a.existing.length) toast.message("Already in this month: nothing was added twice.");
    setIntake(null);
    if (dest.client !== client.id) p.onClient(dest.client);
    if (dest.month !== month) p.onMonth(dest.month);
    await live.current.refresh();
    if (dest.client === client.id && dest.month === month && all[0]) setSelected(all[0]);
  };

  // Esc closes what is open, one thing at a time; a dialog of the full editor keeps its own Esc.
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"]:not(.m-drawer), .style-screen')) return;
      if (toolCard) setToolCard(null);
      else if (kitOpen) setKitOpen(false);
      else if (selected !== null) setSelected(null);
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [toolCard, kitOpen, selected]);

  /* ── The words on the screen ── */
  const monthName = monthLabel(month).split(" ")[0];
  const headline = `What does ${client.name} need in ${monthName}?`;
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => requestAnimationFrame(() => setRevealed(true)));
    return () => cancelAnimationFrame(t);
  }, []);
  const known = knownLine(client, { products: p.products, lastMonth: p.previousMonth });
  /** The posts the last Make left out that still have no picture, with why. */
  const leftOut = (p.notMade ?? []).filter((x) => counts.remainingPosts.includes(x.index));
  const planning = !!phase;
  /** The one line under the top bar: what is happening, or the one thing to do about the month. */
  const status: { text: string; busy?: boolean; action?: { label: string; run: () => void } } | null = p.onRetryOpen
    ? { text: "This month could not be opened.", action: { label: "Try again", run: p.onRetryOpen } }
    : phase && !(phase.phase === "start" && making)
      ? { text: phaseLine(phase.phase, phase.count, (now - phase.at) / 1000), busy: true }
      : making
        ? { text: makingLine(counts.existing, counts.pictures), busy: true }
        : p.paused
          ? { text: `The pictures stopped. ${costSafe(p.paused)}`, action: { label: "Carry on", run: p.onResume } }
          : !p.engineReady
            ? isAdmin
              ? { text: "Pictures cannot be made yet: nothing is connected to make them.", action: { label: "Connect", run: p.onEngine } }
              : { text: "Pictures cannot be made yet. Ask an admin to connect the studio." }
            : !empty && counts.remaining > 0 && !planning
              ? leftOut.length
                ? { text: `Post ${leftOut[0].index} was not made: ${leftOut[0].why}.${leftOut.length > 1 ? ` ${leftOut.length - 1} more like it.` : ""}`, action: { label: `Open post ${leftOut[0].index}`, run: () => setSelected(leftOut[0].index) } }
                : { text: `${counts.remaining} picture${counts.remaining === 1 ? " is" : "s are"} still to make.`, action: { label: counts.remaining === 1 ? "Make it" : "Make them", run: () => void makeAll() } }
              : null;

  // The proposal is read until it is accepted; while its month is written the feed takes its place.
  const showProposal = empty && !!proposal && !p.loading && (!planning || phase?.phase === "research");
  const placeholder = planning
    ? phase?.phase === "research"
      ? "Looking for ideas…"
      : "The month is being written…"
    : empty && proposal
      ? "Want it different? Write how, then press Enter"
      : empty
    ? unsent.grid
      ? "Add a line if you like, then press Enter"
      : `9 posts for ${monthName}: what should they show?`
    : making
      ? "You can already open a finished tile and change it"
      : selected !== null
        ? `Ask about post ${selected}, or the whole month`
        : "Ask for anything: “make post 5 warmer”, “add an offer post”";

  const menu: MenuItem[] = [
    { label: "Client link", onPick: p.onShare, closed: counts.existing ? undefined : "Nothing to send yet: this month has no pictures", phone: true },
    { label: "Export", onPick: p.onExport, closed: counts.existing ? (p.exporting ? "The export is running" : undefined) : "Nothing to export yet: this month has no pictures", phone: true },
    { label: "Feed PDF", onPick: p.onFeedPdf, closed: counts.existing ? (p.exporting ? "Wait: an export is running" : undefined) : "Nothing to export yet: this month has no pictures" },
    { label: "Brand kit", onPick: () => setKitOpen(true) },
    { label: "Months", onPick: () => p.onPage("batches"), rule: true },
    { label: "Styles", onPick: () => p.onPage("styles") },
    { label: "Team", onPick: () => p.onPage("team"), count: p.teamUnread },
    { label: "Video editor", onPick: () => p.onPage("video-editor") },
    { label: "Ask AI", onPick: () => window.dispatchEvent(new Event("lsm-help-open")) },
    ...(isAdmin
      ? [
          { label: "Approvals", onPick: () => p.onPage("approvals"), count: p.pendingApprovals, rule: true },
          { label: "Admin", onPick: () => p.onPage("admin") },
          { label: "Connection", onPick: p.onEngine },
          ...(p.onAdvanced ? [{ label: "Advanced workflow", onPick: p.onAdvanced }] : []),
        ]
      : []),
    { label: p.theme === "dark" ? "Light mode" : "Dark mode", onPick: p.onToggleTheme, rule: true },
    { label: "Sign out", onPick: p.onSignOut },
  ];

  return (
    <>
    <div className={`month-screen ${selectedPost ? "with-panel" : ""} ${empty ? "is-empty" : ""}`} data-month={month} data-client={client.id}>
      <TopBar
        clients={p.clients}
        client={client}
        onClient={p.onClient}
        month={month}
        onMonth={p.onMonth}
        count={countLine(counts.posts, approved, changes)}
        countBusy={p.loading}
        canShare={counts.existing > 0}
        onShare={p.onShare}
        canExport={counts.existing > 0}
        exportWhy="Nothing to export yet: this month has no pictures"
        onExport={p.onExport}
        exporting={p.exporting}
        exportNote={p.exportNote}
        menu={menu}
        attention={p.teamUnread > 0 || (isAdmin && p.pendingApprovals > 0)}
      />
      <div className="m-main">
        <div
          className="m-stage"
          onMouseDown={(e) => {
            // A click on the empty area around the grid closes the panel.
            if (selected !== null && !(e.target as HTMLElement).closest(".m-tile, .m-ask-wrap, .m-status, button, a, input, textarea")) setSelected(null);
          }}
        >
          <p className={`m-status ${status ? "on" : ""}`} role="status" title={status?.text}>
            {status?.busy && <Orb size={13} status={null} />}
            {status && <span className="m-status-text">{status.text}</span>}
            {status?.action && (
              <button type="button" className="m-link" onClick={status.action.run}>
                {status.action.label}
              </button>
            )}
          </p>
          <div className="m-compose">
            {proposal && showProposal && (
              <section className={`m-proposal ${planning ? "is-busy" : ""}`} aria-label="The proposed idea">
                <p className="m-eyebrow">The idea · {readLine(proposal.proposal)}</p>
                <h2 dir="auto">{proposal.proposal.concept}</h2>
                {proposal.proposal.line && (
                  <p className="m-proposal-line" dir="auto">
                    {proposal.proposal.line}
                  </p>
                )}
                {proposal.proposal.look && (
                  <p className="m-proposal-look" dir="auto">
                    {proposal.proposal.look}
                  </p>
                )}
                <div className="m-proposal-actions">
                  <button type="button" className="m-btn solid" data-action="accept-idea" onClick={acceptProposal} disabled={planning} title="Plan these posts and make their pictures">
                    Make this grid
                  </button>
                  <button type="button" className="m-btn" data-action="other-ideas" onClick={() => otherIdeas()} disabled={planning} title="Another concept for the same request">
                    Other ideas
                  </button>
                  <button
                    type="button"
                    className="m-link"
                    disabled={planning}
                    onClick={() => {
                      setUnsent((u) => ({ ...u, text: u.text || proposal.text }));
                      setProposal(null);
                    }}
                  >
                    Not now
                  </button>
                </div>
                <ol className="m-ideas">
                  {proposal.proposal.ideas.map((i) => {
                    const ref = proposal.proposal.refs.find((r) => r.n === i.ref);
                    return (
                      <li key={i.n} title={i.idea}>
                        <span className="m-idea-n">{i.n}</span>
                        <div className="m-idea-body">
                          <b dir="auto">{i.product || "Post"}</b>
                          <span className="m-tag">{i.mechanic}</span>
                          <p dir="auto">{i.say}</p>
                          <small dir="auto">
                            {i.headline ? `“${i.headline}”` : ""}
                            {i.headline && i.background ? " · " : ""}
                            {i.background}
                          </small>
                        </div>
                        {ref && (
                          <a className="m-idea-ref" href={ref.link} target="_blank" rel="noreferrer" title={`From ${SOURCE_LABEL[ref.source]}${ref.title ? `: ${ref.title}` : ""}. The idea borrows its mechanic, not the picture.`}>
                            <img src={ref.image} alt="" loading="lazy" referrerPolicy="no-referrer" />
                            <span>{SOURCE_LABEL[ref.source]}</span>
                          </a>
                        )}
                      </li>
                    );
                  })}
                </ol>
                {proposal.proposal.refs.length > 0 && (
                  <div className="m-refs" aria-label="What was looked at">
                    {proposal.proposal.refs.map((r) => (
                      <a key={r.n} href={r.link} target="_blank" rel="noreferrer" title={`${SOURCE_LABEL[r.source]}${r.title ? `: ${r.title}` : ""}`}>
                        <img src={r.image} alt="" loading="lazy" referrerPolicy="no-referrer" />
                      </a>
                    ))}
                  </div>
                )}
                {proposal.proposal.notes.length > 0 && <p className="m-known">{proposal.proposal.notes.join(" ")}</p>}
              </section>
            )}
            {empty && !proposal && !planning && !p.loading && (
              <section className="m-hello">
                <h1 className={revealed ? "on" : ""} aria-label={headline}>
                  {headline.split(" ").map((w, i) => (
                    <span key={i} style={{ transitionDelay: `${i * 70}ms` }} dir="auto">
                      {w}{" "}
                    </span>
                  ))}
                </h1>
                <div className="m-suggest">
                  {suggestions(p.previousMonth).map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      className="m-chip big"
                      title={s.opens ? "Pick a grid for the month to follow" : "Put this in the box; Enter sends it"}
                      onClick={() => {
                        if (s.opens) setPicking(true);
                        else {
                          setUnsent((u) => ({ ...u, text: s.text ?? "" }));
                          setFocusKey((k) => k + 1);
                        }
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <p className="m-known">
                  {known.known.length ? <>Already here: {known.known.join(", ")}.</> : null}
                  {known.missing.length ? (
                    <>
                      {" "}
                      Missing: {known.missing.join(" and ")}.{" "}
                      <button type="button" className="m-link" onClick={() => setKitOpen(true)}>
                        Open the brand kit
                      </button>
                    </>
                  ) : null}
                </p>
              </section>
            )}
            <section className="m-feed" hidden={showProposal}>
              <div className="m-feed-head">
                <span className="m-avatar" aria-hidden>
                  {p.logoSrc ? <img src={p.logoSrc} alt="" /> : initials(client.name)}
                </span>
                <b dir="auto">{client.name}</b>
                <span>· as the feed will look</span>
              </div>
              <div className="m-grid-scroll">
                <GridTiles
                  entries={entries}
                  tasks={tasks}
                  approvals={approvals}
                  faults={(t) => p.flagsOf(t).length}
                  overlay={p.overlay}
                  logoSrc={p.logoSrc}
                  outputThumb={p.outputThumb}
                  selected={selected}
                  onSelect={(i) => setSelected((s) => (s === i ? null : i))}
                  planning={planning}
                  dragBlocked={gridLed ? "This month follows a grid: the feed keeps the grid's order." : making ? "Wait for the pictures being made, then move tiles." : entries.length < 2 ? "" : null}
                  onDrop={(from, onto) => void move(from, onto)}
                />
              </div>
            </section>
          </div>
          <RequestBox
            text={unsent.text}
            onText={(t) => setUnsent((u) => ({ ...u, text: t }))}
            placeholder={placeholder}
            grid={unsent.grid}
            gridThumb={unsent.grid ? styleThumb(unsent.grid) : null}
            onPickGrid={() => setPicking(true)}
            onDropGrid={() => setUnsent((u) => ({ ...u, grid: null }))}
            onPictures={() => setIntake("images")}
            onVideo={() => setIntake("video")}
            onSend={() => void send()}
            busy={planning || chatting}
            closed={p.loading ? "Wait: the month is still opening" : p.onRetryOpen ? "This month could not be opened: try again above" : null}
            answer={answer}
            onDismissAnswer={() => setAnswer(null)}
            focusKey={focusKey}
          />
        </div>
        {selectedPost && (
          <TilePanel
            key={selectedPost.index}
            post={selectedPost}
            slides={selectedEntry?.slides?.length}
            task={doneTask(selectedPost.index)}
            making={(() => {
              const any = taskForPost(tasks, selectedPost.index);
              return !!any && inFlight(any);
            })()}
            failed={(() => {
              const any = taskForPost(tasks, selectedPost.index);
              return any && !any.output && !inFlight(any) ? any.error || "failed" : null;
            })()}
            approval={approvals[String(selectedPost.index)]}
            flags={(() => {
              const t = doneTask(selectedPost.index);
              return t ? p.flagsOf(t) : [];
            })()}
            clientName={client.name}
            fix={fixes[selectedPost.index]}
            editText={unsent.edits[String(selectedPost.index)] ?? ""}
            onEditText={(t) => setUnsent((u) => ({ ...u, edits: { ...u.edits, [String(selectedPost.index)]: t } }))}
            onWrong={(kind) => void wrong(selectedPost.index, kind)}
            onChange={(words) => change(selectedPost.index, words)}
            onUndo={() => void undo(selectedPost.index)}
            onSave={(patch) => live.current.onSavePlan(live.current.plan.map((x) => (x.index === selectedPost.index ? { ...x, ...patch } : x)))}
            onNewVersion={() => void p.onGenerate([selectedPost.index], !!doneTask(selectedPost.index), !!doneTask(selectedPost.index))}
            onDownload={() => download(selectedPost.index)}
            onMore={() => p.onOpenEditor(selectedPost.index)}
            onClose={() => setSelected(null)}
          />
        )}
      </div>
    </div>

      {/* Outside the screen's own styles: what is drawn here keeps the look it has everywhere else. */}
      {kitOpen && (
        <Drawer title={`${client.name} · brand kit`} onClose={() => setKitOpen(false)}>
          {p.kit}
        </Drawer>
      )}
      {toolCard && (
        <Drawer title="Confirm the tool" onClose={() => setToolCard(null)}>
          <IdeasChat title="Planner" batchId={p.batchId} config={p.config} busy={p.running} engineReady={p.engineReady} refresh={p.refresh} onNotes={p.onNotes} onMake={(indexes) => p.onGenerate(indexes, true)} admin={isAdmin} openPost={selected} initialCards={[toolCard]} />
        </Drawer>
      )}
      {intake && (
        <MediaIntake
          open
          route={intake}
          startTab="drive"
          clients={p.clients.map((c) => ({ id: c.id, name: c.name }))}
          clientId={client.id}
          month={month}
          batchId={p.batchId}
          posts={plan.length}
          admin={isAdmin}
          ensurePlan={p.ensurePlan}
          onClose={() => setIntake(null)}
          onDone={intakeDone}
        />
      )}
      {picking && (
        <StyleScreen
          open
          onClose={() => setPicking(false)}
          admin={isAdmin}
          forClient={{ id: client.id, name: client.name }}
          pick={{
            mode: "feed",
            tab: "grid",
            client: client.id,
            onPick: (_ids: string[], items: StyleItem[]) => {
              const g = items[0];
              if (g) setUnsent((u) => ({ ...u, grid: { id: g.id, title: g.title, tiles: g.tiles, updated: g.updated } }));
              setPicking(false);
              setFocusKey((k) => k + 1);
            },
          }}
        />
      )}
    </>
  );
}

/** A drawer at the right edge, over the screen: the brand kit, or a tool to confirm. */
function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="m-layer m-drawer-wrap">
      <button type="button" className="m-scrim" aria-label="Close" onClick={onClose} />
      <aside className="m-drawer" role="dialog" aria-label={title}>
        <header>
          <b>{title}</b>
          <button type="button" className="m-x" onClick={onClose} aria-label="Close" title="Close (Esc)">
            <X size={16} />
          </button>
        </header>
        <div className="m-drawer-body">{children}</div>
      </aside>
    </div>
  );
}
