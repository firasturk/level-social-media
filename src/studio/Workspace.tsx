import { lazyScreen } from "@/lib/lazy";
import MonthVersions from "./MonthVersions";
import VideoVersions from "./VideoVersions";
import MonthPanel from "./MonthPanel";
import MonthOccasions from "./MonthOccasions";
import { ProfileBar } from "./ClientProfile";
import type { TypoStyle } from "@shared/typography";
import { askConfirm } from "@/lib/confirm";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ApiError, del, get, post, postForm, postPaid, put } from "@/api";
import { useTheme } from "@/theme";
import { makeReference } from "@/lib/image";
import { buildZips, saveBlob, saveZips, type ZipEntry } from "@/lib/zip";
import { canvasBlob, loadFont, loadImage, renderOverlay, facesOf } from "@/lib/overlay";
import { buildFeedPdf, type FeedPost } from "@/lib/feedPdf";
import { HEADLINE_FONTS, resolveOverlay } from "@shared/overlay";
import { postConfig, type Config, type Size } from "@shared/config";
import { campaignSizeOf, type CampaignSize } from "@shared/campaign-size";
import { inFlight } from "@shared/inflight";
import { currentMonth, isMediaPost, lineageUnknown, monthLabel, olderIdea, postFileName, type Format, type Post } from "@shared/posts";
import { monthCounts } from "@shared/counts";
import { confirmScope } from "@shared/scope";
import { SAVE_IDLE, saveReducer, type SaveStatus as SaveState } from "@shared/save-status";
import { rateFor, setPricesHidden } from "@shared/pricing";
import { FEATURES } from "@shared/features";
import type {
  Ambassador,
  Batch,
  Client,
  EngineModel,
  StateResponse,
  PersonSpend,
  QA,
  Take,
  Task,
  Theme,
  User,
} from "@shared/types";
import Sidebar, { type Page } from "./Sidebar";
import BootScreen from "./BootScreen";
import BrandPanel, { type OutputSettings } from "./BrandPanel";
import PlanView, { displayName } from "./PlanView";
import Flow, { forgetFlowWay } from "./Flow";
import StudioBoard, { ApprovalView, WordsView, type StudioTab } from "./StudioBoard";
import FeedView from "./FeedView";
import AssignDialog from "./AssignDialog";
import RemovedDialog from "./RemovedDialog";
import { NotifyBadge } from "./Notify";
import IdeasChat from "./IdeasChat";
import OcrPanel from "./OcrPanel";
import { DriveReferencePicker } from "./DrivePicker";
import PhotoLabPanel, { PhotoLabDialog } from "./PhotoLabPanel";
import FreepikPanel from "./FreepikPanel";
import FeedbackPanel from "./FeedbackPanel";
import { ScheduleApprovedDialog } from "./PublishDialog";
import BrandChip from "./BrandChip";
import StyleScreen from "./StyleGallery";
import { askNotifications, chime, notify } from "@/lib/celebrate";
import { PanelLeft } from "lucide-react";
import { useBatch } from "./useBatch";
import { fillGridProducts, planFromGrid } from "./planCalls";
import MonthScreen from "./month/MonthScreen";
import { ACCEPTED_TYPES, MAX_UPLOAD_BYTES } from "./constants";
import type { EngineInfo } from "./ConnectionDialog";
const AdminView = lazyScreen(() => import("./AdminView"));
const BatchesView = lazyScreen(() => import("./BatchesView"));
const ReviewDialog = lazyScreen(() => import("./ReviewDialog"));
import type { PostEditorTools, Group as EditorGroup } from "./ReviewDialog";
const ConnectionDialog = lazyScreen(() => import("./ConnectionDialog"));
const DeliverDialog = lazyScreen(() => import("./DeliverDialog"));
const VideoEditor = lazyScreen(() => import("@/video-editor/ui/VideoEditor"));
const PhotoStudio = lazyScreen(() => import("./photo/PhotoStudio"));
import type { PhotoPanel } from "./photo/types";
import { clientHold, holdSubject } from "@shared/client-hold";
import ClientChangesDialog, { type ClientChangePreview } from "./ClientChangesDialog";
import { TeamProvider, useTeam } from "@/team/useTeam";
import { TeamDock, TeamFab, TeamSurface } from "@/team/TeamSurface";

const CLIENT_KEY = "lsm-client";
/** The workflow's Start (the "journey" overlay, Flow.tsx) shows once per browser session (a new tab or a new sign-in starts one). */
const JOURNEY_KEY = "lsm-journey-done";

function journeyDone(): boolean {
  try {
    return sessionStorage.getItem(JOURNEY_KEY) === "1";
  } catch {
    return true;
  }
}
/** The workflow was open when the page was left: a refresh brings the team back into it. */
const JOURNEY_OPEN_KEY = "lsm-journey-open";
function journeyOpen(): boolean {
  try {
    return sessionStorage.getItem(JOURNEY_OPEN_KEY) === "1";
  } catch {
    return false;
  }
}
/** An admin chose "Advanced workflow" (the four-stage workflow and the old board) in this tab; a refresh keeps them there. */
const ADVANCED_KEY = "lsm-advanced";
function advancedOpen(): boolean {
  try {
    return sessionStorage.getItem(ADVANCED_KEY) === "1";
  } catch {
    return false;
  }
}
const MONTH_KEY = "lsm-month";
/** The style library has its own address: the team opens it straight from a link or a bookmark. */
const STYLES_PATH = "/styles";
const atStyles = () => window.location.pathname.replace(/\/$/, "") === STYLES_PATH;
/** The admin's Approvals page has its own address too. */
const APPROVALS_PATH = "/approvals";
const atApprovals = () => window.location.pathname.replace(/\/$/, "") === APPROVALS_PATH;
/** The standalone video editor (footage from this computer, the export saved as a file) has its own address too. */
const VIDEO_EDITOR_PATH = "/video-editor";
const atVideoEditor = () => window.location.pathname.replace(/\/$/, "") === VIDEO_EDITOR_PATH;
/** Team (messages, tasks, internal approvals) has its own address too, so a message link opens there. */
const TEAM_PATH = "/team";
const atTeam = () => window.location.pathname.replace(/\/$/, "") === TEAM_PATH;
const pathOf = (p: Page) => (p === "styles" ? STYLES_PATH : p === "approvals" ? APPROVALS_PATH : p === "video-editor" ? VIDEO_EDITOR_PATH : p === "team" ? TEAM_PATH : "/");
const pageAt = (): Page | null => (atStyles() ? "styles" : atApprovals() ? "approvals" : atVideoEditor() ? "video-editor" : atTeam() ? "team" : null);

/** Which grid of a client's month was open last ("client|month" → batch id). */
const GRID_PICK_KEY = "lsm-grid-pick";

function remembered(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
/** `?client=<id>&month=YYYY-MM` on the address (the links in the notification e-mails) opens that month. */
function urlParam(name: string, pattern: RegExp): string {
  try {
    const v = new URLSearchParams(window.location.search).get(name) ?? "";
    return pattern.test(v) ? v : "";
  } catch {
    return "";
  }
}
function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
}

/** The studio inside the Team provider: Team's state (messages, unread, layout) lives around the studio, so opening it never unmounts a month. */
export default function Workspace(props: { user: User; onSignedOut: () => void }) {
  return (
    <TeamProvider user={props.user}>
      <StudioWorkspace {...props} />
    </TeamProvider>
  );
}

/** The studio: a client, a month, its plan of posts. */
function StudioWorkspace({
  user,
  onSignedOut,
}: {
  user: User;
  onSignedOut: () => void;
}) {
  const [page, setPage] = useState<Page>(() => pageAt() ?? "studio");
  const team = useTeam();
  // Team's layout and the page agree: the full workspace is the "team" page; the panel and the split pane sit over or beside whatever page is open.
  const pageBeforeTeam = useRef<Page>("studio");
  useEffect(() => {
    if (team.layout === "full") {
      if (team.open && page !== "team") {
        pageBeforeTeam.current = page;
        setPage("team");
      } else if (!team.open && page === "team") setPage(pageBeforeTeam.current === "team" ? "studio" : pageBeforeTeam.current);
    } else if (page === "team") setPage(pageBeforeTeam.current === "team" ? "studio" : pageBeforeTeam.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team.layout, team.open]);
  useEffect(() => {
    if (page === "team") {
      if (team.layout !== "full") team.setLayout("full");
      if (!team.open) team.setOpen(true);
    } else {
      if (team.layout === "full" && team.open) team.setOpen(false);
      pageBeforeTeam.current = page;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);
  // The address follows the page (and Back returns from the styles), so /styles can be bookmarked.
  useEffect(() => {
    const want = pathOf(page);
    if (want !== (pageAt() ? pathOf(pageAt()!) : "/")) window.history.pushState(null, "", want);
  }, [page]);
  useEffect(() => {
    const onPop = () => setPage((p) => pageAt() ?? (p === "styles" || p === "approvals" || p === "video-editor" || p === "team" ? "studio" : p));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [spend, setSpend] = useState<PersonSpend[]>([]);
  /** Deleted months waiting in the bin, restorable. */
  const [trash, setTrash] = useState<Batch[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [themes, setThemes] = useState<Theme[]>([]);
  const [models, setModels] = useState<EngineModel[]>([]);
  const [engine, setEngine] = useState<EngineInfo>({
    model: "",
    configured: false,
    source: "none",
    openai: "none",
    anthropic: "none",
    google: "none",
    fal: "none",
    review: false,
  });
  const [connection, setConnection] = useState(false);
  /** Technical settings and spending controls are the admins': a member never sees them. */
  const isAdmin = user.role === "admin";
  /** No engine is connected: an admin gets the Connection dialog; a member is told who can connect it. */
  const askForEngine = () => {
    if (isAdmin) setConnection(true);
    else toast.error("The image engine is not connected. Ask an admin to connect it.");
  };
  /** "Assign": the month given to team members (admins only). */
  const [assignOpen, setAssignOpen] = useState(false);
  const [removedOpen, setRemovedOpen] = useState(false);
  // Back from the Higgsfield, Magnific or Pinterest sign-in (`?higgsfield=connected|error`, `?magnific=…`, `?pinterest=…`): say so, open Connection, clean the address.
  useEffect(() => {
    const returns = [
      { param: "higgsfield", done: "Signed in to Higgsfield: videos can use the subscription credits. Check the billing choice under Connection → Higgsfield.", failed: "The Higgsfield sign-in did not finish" },
      { param: "magnific", done: "Signed in to Magnific: the MCP tools under Connection → Freepik run on that account.", failed: "The Magnific sign-in did not finish" },
      { param: "pinterest", done: "Signed in with Pinterest: pin links in \"Edit like this video\" are read through Pinterest's API.", failed: "The Pinterest sign-in did not finish" },
    ];
    const back = returns.find((r) => urlParam(r.param, /^(connected|error)$/));
    if (!back) return;
    const outcome = urlParam(back.param, /^(connected|error)$/);
    const reason = urlParam("reason", /^[\s\S]{1,300}$/);
    if (outcome === "connected") toast.success(back.done);
    else toast.error(`${back.failed}: ${reason || "unknown reason"}`);
    if (back.param === "pinterest") {
      try {
        localStorage.setItem("connection-tab", "pinterest");
      } catch {
        /* private mode */
      }
    }
    if (user.role === "admin") setConnection(true);
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete(back.param);
      u.searchParams.delete("reason");
      window.history.replaceState(null, "", u.toString());
    } catch {
      /* the address stays */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [deliverOpen, setDeliverOpen] = useState(false);
  /* The workflow is drawn light, as designed: the first time this browser opens it, it goes light; the toggle then decides. */
  const [theme, toggleTheme] = useTheme(true);
  const [stateReady, setStateReady] = useState(false);
  const [bootTimedOut, setBootTimedOut] = useState(false);
  const [clientId, setClientId] = useState<string>(() => urlParam("client", /^[\w-]{1,80}$/) || remembered(CLIENT_KEY));
  // The studio makes grids for the month we are in: it opens on the current calendar month, never on a later one.
  const [month, setMonth] = useState<string>(() => urlParam("month", /^\d{4}-\d{2}$/) || currentMonth());
  /** Which grid of a client's month is open, when the month holds several ("client|month" → batch id). */
  const [gridPick, setGridPickState] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(remembered(GRID_PICK_KEY) || "{}") as Record<string, string>;
    } catch {
      return {};
    }
  });
  // The grid open for each client's month is kept in this browser, so a refresh reopens the same posts (25 Oct).
  const setGridPick = useCallback((f: (g: Record<string, string>) => Record<string, string>) => {
    setGridPickState((g) => {
      const next = f(g);
      remember(GRID_PICK_KEY, JSON.stringify(next));
      return next;
    });
  }, []);
  /** The art director's proposal for the client's comments, shown before anything is saved. */
  const [clientPreview, setClientPreview] = useState<ClientChangePreview[] | null>(null);
  const [busy, setBusy] = useState("");
  /** Posts the last Make left out, each with its reason. */
  const [notMade, setNotMade] = useState<{ index: number; why: string; kind: "product" | "offer" | "blocked" }[]>([]);
  const [exporting, setExporting] = useState(false);
  /** Where the running export is ("3 of 6", "Packing 40%"), shown on the Export button. */
  const [exportNote, setExportNote] = useState("");
  const [acting, setActing] = useState(false);
  const [selected, setSelected] = useState<Task | null>(null);
  /** The review dialog asks for the Text studio on a post: the plan view opens it. */
  const [wordsRequest, setWordsRequest] = useState<{ index: number; at: number } | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [showOverlay, setShowOverlay] = useState(true);
  const [themeRefs, setThemeRefs] = useState<{ id: string; name: string | null }[]>([]);
  const { batch, sources, tasks, active, open, close, refresh, action, remove } = useBatch();
  const [journey, setJourney] = useState(() => (!journeyDone() || journeyOpen()) && !pageAt());
  /**
   * The studio is the Month screen for everyone. The four-stage workflow and the old board open
   * only for an admin who asked for them ("Advanced workflow" in the Month screen's menu).
   */
  const [advanced, setAdvanced] = useState(() => user.role === "admin" && advancedOpen());
  const openAdvanced = (on: boolean) => {
    try {
      if (on) sessionStorage.setItem(ADVANCED_KEY, "1");
      else sessionStorage.removeItem(ADVANCED_KEY);
    } catch {
      /* private mode */
    }
    setAdvanced(on && user.role === "admin");
    if (on) setFlowStage(0);
    setJourney(on);
  };
  /** A post another screen asked the Month screen to open (a Team message's card). */
  const [monthFocus, setMonthFocus] = useState<{ index: number; at: number } | null>(null);
  /** A preview deployment: a strip says that no picture is made here. */
  const [previewMode, setPreviewMode] = useState(false);
  /** The brand kit panel beside the posts: folded away once a month has pictures, unless the team opened it. */
  const [kitOpen, setKitOpen] = useState<boolean | null>(null);
  /** Notes for the ideas writer, kept with the month's things in the side panel. */
  const [monthNotes, setMonthNotes] = useState("");
  // Only "Skip to the Studio" or Generate leaves the workflow's screens: a refresh keeps the team in them.
  useEffect(() => {
    try {
      if (journey) sessionStorage.setItem(JOURNEY_OPEN_KEY, "1");
      else sessionStorage.removeItem(JOURNEY_OPEN_KEY);
    } catch {
      /* private mode */
    }
  }, [journey]);
  /** Leaves the workflow's screens for the Studio, scrolled to the month's posts (or to one post). */
  const finishJourney = useCallback((focus?: number) => {
    try {
      sessionStorage.setItem(JOURNEY_KEY, "1");
    } catch {
      /* private mode */
    }
    setJourney(false);
    setPage("studio");
    // The posts sit under the brand kit and the products: the studio opens on them.
    let tries = 0;
    const go = () => {
      const el = document.getElementById(focus ? `post-card-${focus}` : "month-posts");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        if (focus) {
          el.classList.add("post-card-focus");
          setTimeout(() => el.classList.remove("post-card-focus"), 2400);
        }
      } else if (tries++ < 20) setTimeout(go, 150);
    };
    setTimeout(go, 200);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setBootTimedOut(true), 7000);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => remember(CLIENT_KEY, clientId), [clientId]);
  useEffect(() => {
    document.body.classList.toggle("preview-on", previewMode);
  }, [previewMode]);
  useEffect(() => setKitOpen(null), [clientId, month]);
  useEffect(() => remember(MONTH_KEY, month), [month]);

  const loadState = useCallback(async () => {
    try {
      const d = await get<StateResponse>("/api/studio/state");
      setBatches(d.batches);
      setTrash(d.trash ?? []);
      setSpend(d.spend ?? []);
      setEngine(d.engine);
      setPricesHidden(!!d.pricesHidden);
      setPreviewMode(!!d.preview);
      const list = d.clients ?? [];
      setClients(list);
      setClientId((id) => {
        const active = list.filter((c) => c.status === "active");
        return active.some((c) => c.id === id) ? id : (active[0]?.id ?? "");
      });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, []);
  const loadModels = useCallback(async () => {
    try {
      setModels((await get<{ models: EngineModel[] }>("/api/studio/engine/models")).models);
    } catch {
      setModels([]);
    }
  }, []);
  const loadThemes = useCallback(async (client: string) => {
    if (!client) return setThemes([]);
    try {
      setThemes(
        (await get<{ themes: Theme[] }>(`/api/studio/posts/themes?client=${encodeURIComponent(client)}`))
          .themes,
      );
    } catch {
      setThemes([]);
    }
  }, []);

  useEffect(() => {
    void loadState()
      .finally(() => setStateReady(true))
      .then(loadModels);
  }, [loadState, loadModels]);
  useEffect(() => {
    void loadThemes(clientId);
  }, [clientId, loadThemes]);
  const [ambassadors, setAmbassadors] = useState<Ambassador[]>([]);
  useEffect(() => {
    if (!clientId) return setAmbassadors([]);
    let live = true;
    get<{ ambassadors: Ambassador[] }>(`/api/studio/ambassadors?client=${encodeURIComponent(clientId)}`)
      .then((r) => live && setAmbassadors(r.ambassadors))
      .catch(() => live && setAmbassadors([]));
    return () => {
      live = false;
    };
  }, [clientId]);
  // The batches page keeps fresh counts while months generate in the background.
  useEffect(() => {
    if (page !== "batches") return;
    void loadState();
    const timer = setInterval(() => {
      if (!document.hidden) void loadState();
    }, 8000);
    return () => clearInterval(timer);
  }, [page, loadState]);

  const client = clients.find((c) => c.id === clientId) ?? null;
  const monthFonts = batch?.config ? (JSON.parse(batch.config) as Config).monthFonts : undefined;
  const gridMonth = !!(batch?.config && (JSON.parse(batch.config) as Config).gridRef);
  const overlaySpec = useMemo(() => {
    const spec = resolveOverlay(client?.overlay);
    const src = client?.badge ? `/api/studio/clients/${client.id}/badge?v=${client.updated}` : null;
    // A month that follows a grid may use the grid's fonts instead of the brand's.
    const headline = monthFonts
      ? { ...spec.headline, font: monthFonts.headline, weight: HEADLINE_FONTS.find((f) => f.family === monthFonts.headline)?.weight ?? spec.headline.weight }
      : spec.headline;
    const subline = monthFonts ? { ...spec.subline, font: monthFonts.body } : spec.subline;
    // A grid month's words sit on the picture like the grid's own, without a dark fade behind them
    // (the overlay switches their colour when it would not read).
    return { ...spec, headline, subline, badge: { ...spec.badge, src }, ...(gridMonth ? { scrim: 0 } : {}) };
  }, [client, monthFonts?.headline, monthFonts?.body, gridMonth]); // eslint-disable-line react-hooks/exhaustive-deps
  const logoSrc = client?.logo ? `/api/studio/clients/${client.id}/logo?v=${client.updated}` : null;
  // Brand font files are registered with the browser once per client so the canvas can use them.
  useEffect(() => {
    for (const f of client?.fontFiles ?? [])
      void loadFont(f.name, `/api/studio/clients/${client!.id}/fonts/${f.id}/file`);
  }, [client]);
  /** Every grid of a client's month, newest first. */
  const gridsOf = useCallback((c: string, m: string) => batches.filter((b) => b.client === c && b.month === m), [batches]);
  const planOf = useCallback(
    (c: string, m: string) => {
      const list = gridsOf(c, m);
      if (!list.length) return null;
      const picked = gridPick[`${c}|${m}`];
      // Nothing picked in this browser yet: the grid worked on last, not the one made last.
      return list.find((b) => b.id === picked) ?? list.reduce((a, b) => (b.updated > a.updated ? b : a));
    },
    [gridsOf, gridPick],
  );
  /** Opens one grid of the current client's month. */
  const pickGrid = useCallback((id: string) => {
    const b = batches.find((x) => x.id === id);
    if (!b?.client || !b.month) return;
    setGridPick((g) => ({ ...g, [`${b.client}|${b.month}`]: id }));
  }, [batches, setGridPick]);
  /** The month that failed to open: the board says so with a way to try again, instead of counting for ever. */
  const [openFailed, setOpenFailed] = useState<string | null>(null);
  const wantedPlan = useRef<string | null>(null);
  const openMonth = useCallback(
    (id: string) => {
      // Asked for a month the screen has left since (a late "Try again"): nothing to open.
      if (wantedPlan.current !== id) return;
      setOpenFailed(null);
      open(id).then(
        () => toast.dismiss("month-open"),
        () => {
          // An older month's failure must not close the month opened since.
          if (wantedPlan.current !== id) return;
          close();
          setOpenFailed(id);
          toast.error("This month could not be opened. Check the connection and try again.", { id: "month-open", action: { label: "Try again", onClick: () => openMonth(id) } });
        },
      );
    },
    [open, close],
  );
  // The open plan follows the client and the month.
  useEffect(() => {
    const plan = planOf(clientId, month);
    wantedPlan.current = plan?.id ?? null;
    if (plan && batch?.id !== plan.id) openMonth(plan.id);
    else if (!plan && batch) close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, month, planOf]);
  // Keep the review dialog on the latest copy of its task.
  useEffect(() => {
    if (selected) {
      const fresh = tasks.find((t) => t.id === selected.id);
      if (fresh && fresh !== selected) setSelected(fresh);
    }
  }, [tasks, selected]);

  const config: Config | null = useMemo(
    () => (batch ? (JSON.parse(batch.config) as Config) : null),
    [batch],
  );
  const plan: Post[] = config?.plan ?? [];
  const settings: OutputSettings = {
    model: config?.model || engine.model,
    format: (config?.format ?? "4:5") as Format,
    size: (config?.size ?? "2K") as Size,
    postCount: config?.postCount ?? 12,
    exact: !!config?.exact,
  };
  const [draftSettings, setDraftSettings] = useState<Partial<OutputSettings>>({});
  useEffect(() => setDraftSettings({}), [batch?.id]);
  const shownSettings = { ...settings, ...draftSettings };
  /** Which stage the workflow opens on when a rail button asked for one; otherwise where the month is. */
  const [flowStage, setFlowStage] = useState<0 | 1 | 2 | null>(null);
  /** The Studio board's tab and whether the old month toolbar is unfolded under More. */
  const [studioTab, setStudioTab] = useState<StudioTab>("posts");
  const [toolsOpen, setToolsOpen] = useState(false);
  /** The "Schedule the approved posts" dialog (Instagram publishing) is open. */
  const [scheduleApproved, setScheduleApproved] = useState(false);
  /** The Prompt Box under the Studio board: the planner chat with its tool cards, outside the Plan. */
  const [promptOpen, setPromptOpen] = useState(false);
  const themeId = config?.theme ?? (draftSettings as { theme?: string }).theme ?? themes[0]?.id ?? "";
  // The month's cast: ambassadors that still exist, in the order picked.
  const castIds = (
    config?.ambassadors ?? (draftSettings as { ambassadors?: string[] }).ambassadors ?? []
  ).filter((id) => ambassadors.some((a) => a.id === id));
  const loadThemeRefs = useCallback(async (id: string) => {
    if (!id) return setThemeRefs([]);
    try {
      const d = await get<{ references: { id: string; name: string | null }[] }>(
        `/api/studio/references?skill=${encodeURIComponent(id)}`,
      );
      setThemeRefs(d.references);
    } catch {
      setThemeRefs([]);
    }
  }, []);
  useEffect(() => {
    void loadThemeRefs(themeId);
  }, [themeId, themes, loadThemeRefs]);

  const googleReady = !!engine.vertex || engine.google !== "none";
  const engineConnected =
    engine.configured || googleReady || engine.openai !== "none" || engine.fal !== "none";

  const sourceUrl = (id: string, kind = "reference") =>
    `/api/studio/file?batch=${batch?.id}&id=${id}&kind=${kind}`;
  const outputUrl = (t: Task) =>
    `/api/studio/file?batch=${batch?.id}&id=${t.id}&kind=result&v=${t.output?.split("/").at(-1)}`;
  /** The same picture at card size: a smaller JPEG the server keeps, so the grid opens fast. */
  const outputThumb = (t: Task) => `${outputUrl(t)}&w=1080`;

  /**
   * One month created at a time: while a create request runs, every further call (a second click,
   * an effect that ran again, two screens asking at once) gets the same promise and the same id.
   */
  const createMonth = useRef(
    inFlight(async (cfg: Config, name?: string): Promise<string> => {
      const { id } = await post<{ id: string }>("/api/studio/batch", name ? { config: cfg, name } : { config: cfg });
      return id;
    }),
  ).current;
  /** The campaign's shape set on the Start board before the month exists, carried into the new month. */
  const draftSize = (draftSettings as { campaignSize?: CampaignSize }).campaignSize;

  /** The month's plan, created on first use. */
  /**
   * `plain`: the month starts from the brand kit alone. The Month screen asks for this: a new month
   * used to take the client's last theme, so a September request came out with the winter
   * campaign's pine branches and lights (27 Nov). "Like last month" continues a look on purpose.
   */
  async function ensurePlan(plain = false): Promise<string> {
    if (batch) return batch.id;
    if (!client) throw new Error("Pick a client first.");
    const existing = planOf(client.id, month);
    if (existing) {
      await open(existing.id);
      return existing.id;
    }
    const cfg = postConfig(client.id, month, {
      theme: plain ? undefined : themeId || undefined,
      model: shownSettings.model || undefined,
      format: shownSettings.format,
      ratio: shownSettings.format,
      size: shownSettings.size,
      postCount: shownSettings.postCount,
      campaignSize: draftSize ? { ...draftSize, posts: shownSettings.postCount } : undefined,
      ambassadors: castIds.length ? castIds : undefined,
    });
    const id = await createMonth(cfg);
    await loadState();
    await open(id);
    return id;
  }

  /** A fresh grid in the same month: the grids already made stay, each with its own posts, pictures and client link. */
  async function newGrid(): Promise<string> {
    if (!client) throw new Error("Pick a client first.");
    const n = gridsOf(client.id, month).length + 1;
    const cfg = postConfig(client.id, month, {
      theme: themeId || undefined,
      model: shownSettings.model || undefined,
      format: shownSettings.format,
      ratio: shownSettings.format,
      size: shownSettings.size,
      postCount: shownSettings.postCount,
      campaignSize: draftSize ? { ...draftSize, posts: shownSettings.postCount } : undefined,
      ambassadors: castIds.length ? castIds : undefined,
    });
    const id = await createMonth(cfg, `${client.name} · ${month} · grid ${n}`);
    setGridPick((g) => ({ ...g, [`${client.id}|${month}`]: id }));
    await loadState();
    await open(id);
    return id;
  }

  /** The client's latest month before this one, when this month has no plan yet. */
  const previousMonth = useMemo(() => {
    if (!clientId || planOf(clientId, month)) return null;
    const earlier = batches
      .filter((b) => b.client === clientId && b.month && b.month < month)
      .map((b) => b.month!)
      .sort();
    return earlier.at(-1) ?? null;
  }, [batches, clientId, month, planOf]);

  /** "Continue with the same direction": the new month starts from the last one. */
  async function continueMonth() {
    if (!clientId) return;
    setBusy("continue");
    try {
      const r = await post<{ id: string; from: string; products: number }>("/api/studio/posts/continue", {
        client: clientId,
        month,
      });
      await loadState();
      await open(r.id);
      toast.success(
        `${monthLabel(month)} continues ${monthLabel(r.from)}: same theme, colours, props and ambassadors${r.products ? `, ${r.products} products` : ""}.`,
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function updateSettings(
    patch: Partial<OutputSettings> & {
      theme?: string;
      ambassadors?: string[];
      exact?: boolean;
      shots?: string[];
      occasions?: { picked: string[]; custom: { id: string; date: string; name: string; elements?: string }[] };
      /** A grid from the style library ("style:<id>"), or null to stop following one. */
      gridRef?: string | null;
      monthFonts?: { headline: string; body: string } | null;
      /** The month's standing rules for the words. */
      notes?: string;
      /** The campaign's shape from the Start board. */
      campaignSize?: CampaignSize;
    },
  ) {
    setDraftSettings((d) => ({ ...d, ...patch }));
    if (!batch) return;
    try {
      await put("/api/studio/posts/settings", { batch: batch.id, ...patch });
      await refresh();
      setDraftSettings({});
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  /** Any image the browser can decode is accepted: other formats and big files become JPGs first. */
  async function normalizeUpload(f: File): Promise<File> {
    if (ACCEPTED_TYPES.includes(f.type) && f.size <= MAX_UPLOAD_BYTES) return f;
    try {
      const jpeg = await makeReference(f, 4096, 0.92);
      return new File([jpeg], f.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
    } catch {
      throw new Error(
        `${f.name}: this browser cannot read the file (HEIC and RAW need exporting as JPG or PNG first).`,
      );
    }
  }

  async function uploadProducts(files: File[]) {
    if (!files.length) return;
    setBusy("upload");
    try {
      const id = await ensurePlan();
      let uploaded = 0;
      for (const raw of files) {
        let f: File;
        try {
          f = await normalizeUpload(raw);
        } catch (e) {
          toast.error((e as Error).message);
          continue;
        }
        const form = new FormData();
        form.append("file", f);
        form.append("name", f.name);
        form.append("role", "lead");
        try {
          form.append("reference", await makeReference(f), "reference.jpg");
          await postForm(`/api/studio/upload?batch=${id}`, form);
          uploaded++;
        } catch (e) {
          toast.error(`${f.name}: ${(e as Error).message}`);
        }
      }
      await refresh();
      if (uploaded) toast.success(`${uploaded} product photo${uploaded > 1 ? "s" : ""} added.`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function removeProduct(id: string) {
    if (!batch || !(await askConfirm("Remove this product photo and the posts generated from it?")))
      return;
    try {
      await del(`/api/studio/posts/product?batch=${encodeURIComponent(batch.id)}&id=${encodeURIComponent(id)}`);
      await refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  /** A different idea for one post (same type and product), then that post is generated again. */
  async function newIdea(index: number) {
    if (!batch) return;
    if (!googleReady && engine.openai === "none") {
      askForEngine();
      return;
    }
    setBusy("reidea");
    try {
      const r = await post<{ post: Post }>("/api/studio/posts/reidea", { batch: batch.id, index });
      // Its shot is written again for the new idea (when the theme has pins to borrow from: the
      // server's 409 says it has none, which is no failure). A real failure is said, not hidden:
      // the idea is saved and the picture is still made from it.
      const shotError = await post("/api/studio/posts/shots", { batch: batch.id, indexes: [index] }).then(
        () => "",
        (e) => ((e as ApiError).status === 409 ? "" : (e as Error).message || "no answer"),
      );
      await refresh();
      toast.success(`New idea for post ${index}: "${r.post.title}".`);
      if (shotError) toast.warning(`Post ${index}: its scene could not be written again (${shotError.replace(/\.$/, "")}). The picture is made from the new idea as written.`, { duration: 12000 });
      // Generate says itself what happened: the picture is being made, or why it is not (a product photo missing, a conflict).
      if (engineConnected) await generatePosts([index], true, false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  /** A post whose type changed (or whose offer was filled) is written again for it; no image yet. */
  /** The card's product or people changed: the post's words and idea follow what is on the card now. */
  const [rewriting, setRewriting] = useState<number[]>([]);
  async function refitPosts(indexes: number[]) {
    if (!batch || !indexes.length) return;
    setRewriting((r) => [...new Set([...r, ...indexes])]);
    try {
      for (const index of indexes) {
        try {
          const r = await post<{ post: Post }>("/api/studio/posts/refit", { batch: batch.id, index });
          toast.success(`Post ${index} rewritten for ${[r.post.product, ...(r.post.products ?? [])].filter(Boolean).join(" + ") || "no product"}: "${r.post.title}".`);
        } catch (e) {
          toast.error(`Post ${index}: ${(e as Error).message}`);
        }
      }
      await refresh();
    } finally {
      setRewriting((r) => r.filter((i) => !indexes.includes(i)));
    }
  }
  // A picture made or remade in the studio gets its caption written from it, unless the caption is the designer's.
  const captionsAsked = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!batch) return;
    const due = plan.filter((p) => {
      const t = tasks.find((x) => x.post === p.index);
      // The client's own pictures and clips are not captioned by themselves (a paid text call nobody asked for): the post editor has a button.
      if (!t?.output || isMediaPost(p) || ["queued", "processing", "finalizing"].includes(t.status) || p.captionHand || p.captionFrom === t.output) return false;
      const key = `${t.id}:${t.output}`;
      if (captionsAsked.current.has(key)) return false;
      captionsAsked.current.add(key);
      return true;
    });
    if (!due.length) return;
    void post("/api/studio/posts/captions", { batch: batch.id, indexes: due.map((p) => p.index) })
      .then(() => refresh())
      .catch((e) => console.error("[captions]", (e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batch?.id, tasks, plan]);
  // Pictures reviewed before the review learned to see faces get them once, so the words keep off faces.
  const facesAsked = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!batch) return;
    const missing = tasks.some((t) => {
      if (!t.output || !t.qa || ["queued", "processing", "finalizing"].includes(t.status)) return false;
      try {
        return !Array.isArray((JSON.parse(t.qa) as { faces?: unknown }).faces);
      } catch {
        return false;
      }
    });
    if (!missing || facesAsked.current.has(batch.id)) return;
    facesAsked.current.add(batch.id);
    void post<{ filled: number }>("/api/studio/posts/faces", { batch: batch.id })
      .then((r) => (r.filled ? refresh() : undefined))
      .catch((e) => console.error("[faces]", (e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batch?.id, tasks]);
  async function generateIdeas(notes: string, force = false, append = false): Promise<boolean> {
    if (!googleReady && engine.openai === "none") {
      askForEngine();
      return false;
    }
    setBusy("ideas");
    try {
      const id = await ensurePlan();
      // A month that follows a grid is planned from the grid, tile by tile.
      // Added posts are written as ideas in the month's world, whatever planned the month (a grid or a brief).
      const r = await post<{ plan: Post[] }>(config?.gridRef && !append ? "/api/studio/posts/grid-ideas" : "/api/studio/posts/ideas", {
        batch: id,
        ref: config?.gridRef,
        notes: notes || undefined,
        count: shownSettings.postCount,
        force: force || undefined,
        append: append || undefined,
      });
      await refresh();
      // A month written again is not asked about first: the message says where the earlier plan is kept.
      const again = force && !append && plan.length > 0;
      toast.success(
        append
          ? `${r.plan.length} posts now: the new ones are written, the rest stay as they are. Generate makes the new pictures.`
          : again
            ? `${r.plan.length} ideas written again. The earlier plan, its words and its pictures are under Versions; pictures already made are not remade until you ask.`
            : `${r.plan.length} ideas ready. Edit anything, then generate the posts.`,
        again ? { duration: 10000 } : undefined,
      );
      if (config?.gridRef && !append) await fillProducts(id);
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setBusy("");
    }
  }

  /** A grid's posts get their products by themselves: earlier months' or the client's Drive photos. */
  async function fillProducts(id: string) {
    try {
      const r = { filled: await fillGridProducts(id) };
      if (r.filled.length) {
        await refresh();
        toast.success(
          `${r.filled.length} post${r.filled.length > 1 ? "s" : ""} got ${r.filled.length > 1 ? "their" : "its"} product by itself (${r.filled.map((f) => `${f.index}: ${f.product}`).join(", ")}). Replace any from its shot.`,
        );
      }
    } catch (e) {
      toast.error(`Products: ${(e as Error).message}`);
    }
  }

  /**
   * force: a month planned from a request is planned again over the grid (the workflow confirms this first).
   * count: the posts to plan (the grid's own tile count or the month's, as chosen on Start); else the month's setting.
   */
  async function gridIdeas(refId: string, notes: string, force = false, count?: number) {
    if (!googleReady && engine.openai === "none") {
      askForEngine();
      return;
    }
    setBusy("grid");
    try {
      const id = await ensurePlan();
      const r = { plan: await planFromGrid(id, refId, { notes, count: count ?? shownSettings.postCount, force }) };
      await refresh();
      // Posts planned again over the grid are not asked about first: the message says where the earlier plan is kept.
      const again = force && plan.length > 0;
      toast.success(`${r.plan.length} posts planned from the reference grid.${again ? " The earlier plan is under Versions; pictures already made stay until they are made again." : ""}`, again ? { duration: 10000 } : undefined);
      await fillProducts(id);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function clearGrid() {
    if (!batch) return;
    try {
      await put("/api/studio/posts/settings", { batch: batch.id, gridRef: null });
      await refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  /** New styles waiting for the admin's approval (the daily update and New ideas). */
  const [pendingStyles, setPendingStyles] = useState(0);
  const loadPending = useCallback(async () => {
    if (user.role !== "admin") return;
    try {
      const [styles, lessons] = await Promise.all([get<{ n: number }>("/api/studio/styles/pending"), get<{ n: number }>("/api/studio/lessons/pending").catch(() => ({ n: 0 }))]);
      setPendingStyles(styles.n + lessons.n);
    } catch {
      /* the badge waits for the next check */
    }
  }, [user.role]);
  useEffect(() => {
    void loadPending();
    const t = setInterval(() => void loadPending(), 10 * 60_000);
    return () => clearInterval(t);
  }, [loadPending]);

  /** Gallery styles for posts: each is written for its post's product (null takes the style off). */
  /** ask: offer to make the pictures right away; the workflow's Plan stage does that itself, so it passes false. */
  async function assignStyles(assign: { index: number; style: string | null }[], ask = true) {
    if (!batch || !assign.length) return;
    const t = toast.loading(
      assign.length > 1 ? `Writing ${assign.length} styles for your products…` : "Writing the style for this product…",
    );
    try {
      await post("/api/studio/posts/style", { batch: batch.id, assign });
      await refresh();
      const styled = assign.filter((a) => a.style).map((a) => a.index);
      if (!styled.length) {
        toast.success("Style taken off.", { id: t });
        return;
      }
      // The style is saved already (idea and shot written); making the picture is a separate step.
      toast.success("Style saved on the post.", { id: t });
      if (!ask) return;
      const ok = await askConfirm(
        `The style is saved. Make ${styled.length === 1 ? "the picture" : `${styled.length} pictures`} in it now, or keep the style and make ${styled.length === 1 ? "it" : "them"} with the next Generate?`,
        { ok: "Generate now", cancel: "Keep the style, generate later", danger: false },
      );
      if (ok) await generatePosts(styled, true, false);
    } catch (e) {
      toast.error((e as Error).message, { id: t });
    }
  }

  /** The plan's autosave, as every board shows it: saving, saved, or failed with the edit kept for a retry. */
  const [saveStatus, setSaveStatus] = useState<SaveState>(SAVE_IDLE);
  const lastSave = useRef<Post[] | null>(null);
  /** True when the server has the plan; false when it does not (the reason was shown), so a caller keeps what was typed. */
  async function savePlan(next: Post[]): Promise<boolean> {
    if (!batch) return false;
    lastSave.current = next;
    // Only the posts that differ from the server's copy travel (28 Oct): the rest of the month is
    // never overwritten by this tab's older view of it.
    const server = new Map(plan.map((p) => [p.index, JSON.stringify(p)]));
    const only = next.filter((p) => !p.index || server.get(p.index) !== JSON.stringify(p)).map((p) => p.index).filter((i) => i > 0);
    const fresh = next.filter((p) => !p.index).length;
    if (!only.length && !fresh) {
      setSaveStatus((s) => saveReducer(s, { type: "done", at: Date.now() }));
      return true;
    }
    const base: Record<string, string> = {};
    for (const i of only) if (server.has(i)) base[String(i)] = server.get(i)!;
    setSaveStatus((s) => saveReducer(s, { type: "start", at: Date.now() }));
    try {
      await put("/api/studio/posts/plan", { batch: batch.id, plan: next, only, base });
      await refresh();
      setSaveStatus((s) => saveReducer(s, { type: "done", at: Date.now() }));
      return true;
    } catch (e) {
      // This tab's copy of the post is older than the server's: the page is brought up to date and
      // the edit is not kept (it would land on the wrong post).
      if ((e as { data?: { stale?: boolean } }).data?.stale) {
        lastSave.current = null;
        setSaveStatus((s) => saveReducer(s, { type: "done", at: Date.now() }));
        toast.error((e as Error).message);
        await refresh();
        return false;
      }
      setSaveStatus((s) => saveReducer(s, { type: "fail", at: Date.now(), error: (e as Error).message }));
      toast.error(`Save failed: ${(e as Error).message}`, { action: { label: "Retry", onClick: () => void retrySave() } });
      return false;
    }
  }
  /** Sends the last edit again after a failed save. */
  async function retrySave() {
    if (lastSave.current) await savePlan(lastSave.current);
  }

  async function generatePosts(indexes?: number[], regenerate?: boolean, askFirst = true, test = false, retake = false, retakes?: boolean, run = crypto.randomUUID()): Promise<void> {
    if (!batch) return;
    // One post alone is not asked about first: the message says what is being made and where the current picture stays.
    const one = indexes?.length === 1 ? indexes[0] : null;
    const kept = one !== null && tasks.some((t) => t.post === one && !!t.output);
    if (!engineConnected) {
      askForEngine();
      return;
    }
    if (regenerate && !indexes && askFirst) {
      const scope = confirmScope({ target: { kind: "month", month, designs: plan.length }, effect: "new-version", cost: plan.length * (rateFor(shownSettings.model)?.[shownSettings.size] ?? 0) });
      const ok = await askConfirm(scope.message, { ok: scope.ok, danger: false, cancel: "Keep the current pictures" });
      if (!ok) return;
    }
    askNotifications();
    setBusy("generate");
    try {
      const r = await post<{ planned: number; paid?: number; skipped?: number[]; missingProduct?: { index: number; product: string }[]; blocked?: { index: number; why: string }[]; draft?: boolean }>("/api/studio/posts/generate", {
        batch: batch.id,
        indexes,
        regenerate,
        test: test || undefined,
        retake: retake || undefined,
        retakes,
        run,
      });
      await refresh();
      if (test && r.planned)
        toast.success(`Test post ${indexes![0]} generating${r.draft ? " at 1K" : ""}. It is checked automatically when it arrives.`);
      else if (r.planned && one !== null && r.paid !== 0) toast.success(`Post ${one}: one paid picture is being made.${kept ? " The current picture stays under Versions." : ""}`);
      else if (r.planned) toast.success(`${r.planned} post${r.planned > 1 ? "s" : ""} generating.`);
      // The reasons stay with the month after the toasts have gone: the Month screen says them beside "still to make".
      setNotMade([
        ...(r.missingProduct ?? []).map((m) => ({ index: m.index, why: `there is no photo of "${displayName(m.product)}"`, kind: "product" as const })),
        ...(r.skipped ?? []).map((index) => ({ index, why: "the offer's products and price are not filled in", kind: "offer" as const })),
        ...(r.blocked ?? []).map((x) => ({ index: x.index, why: x.why, kind: "blocked" as const })),
      ]);
      if (r.missingProduct?.length)
        toast.warning(
          `Not generated, the product photo is missing: ${r.missingProduct.map((m) => `post ${m.index} (${m.product})`).join(", ")}. Upload it, or pick another product on the post.`,
          { duration: 12000 },
        );
      if (r.skipped?.length)
        toast.warning(`Offer post${r.skipped.length > 1 ? "s" : ""} ${r.skipped.join(", ")} not generated: fill the offer's products, price and contents first.`);
      // A post held back by a conflict says so here, with its reason, instead of staying quietly unmade.
      if (r.blocked?.length)
        toast.warning(`Not generated: ${r.blocked.map((x) => `post ${x.index} (${x.why})`).join(" · ")}`, { duration: 15000 });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function testOnePost(index: number) {
    const has = tasks.some((t) => t.post === index && t.output);
    await generatePosts([index], has, false, true);
  }

  // When the month's posts finish while the team works elsewhere: a chime and a notification.
  const wasRunning = useRef<{ id: string; running: boolean } | null>(null);
  useEffect(() => {
    const running = batch?.state === "running" || active;
    if (batch && wasRunning.current?.id === batch.id && wasRunning.current.running && !running) {
      const ready = tasks.filter((t) => t.post && t.output).length;
      if (ready) {
        chime();
        notify(`${client?.name ?? "Posts"} · ${month}`, `${ready} posts are ready to review.`);
        toast.success(`${ready} posts are ready to review.`);
      }
    }
    wasRunning.current = batch ? { id: batch.id, running } : null;
  }, [batch, active, tasks, client?.name, month]);

  /** Restart a paused month: queued posts carry on, failed ones get a fresh prompt. */
  /** The month stopped because its approved budget ran out: a plain resume would stop again at once. */
  const budgetPaused = !!batch && batch.state === "paused" && /approved budget/i.test(batch.last_error ?? "");

  async function resumeMonth() {
    if (!batch) return;
    // Out of budget: the posts still waiting go through Generate, whose approval adds to the month's budget.
    if (budgetPaused) return generatePosts(undefined, false, false);
    setBusy("resume");
    try {
      await action("retry");
      toast.success("Generation resumed.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  /** True when the edit was queued; false when it was not (the reason was shown), so the dialog keeps the instruction. */
  async function revise(edit: string): Promise<boolean> {
    if (!selected) return false;
    setActing(true);
    try {
      await action("revise", { id: selected.id, edit });
      // Not asked about first: one post, and the picture it replaces is kept.
      toast.info(`${selected.post ? `Post ${selected.post}: one` : "One"} paid picture is being made from your edit. The current picture stays under Versions.`);
      return true;
    } catch (e) {
      toast.error(`The edit was not started: ${(e as Error).message}`);
      return false;
    } finally {
      setActing(false);
    }
  }

  async function exportMonth() {
    if (exporting) return;
    if (!batch || !client) {
      toast.error("Open a client's month first, then export.");
      return;
    }
    // Only posts of the current plan: a plan cut from 12 to 6 leaves the old images behind.
    const ready = tasks
      .filter((t) => !!t.output && t.post && plan.some((p) => p.index === t.post))
      .sort((a, b) => a.post! - b.post!);
    if (!ready.length) {
      toast.error("No generated posts yet.");
      return;
    }
    setExporting(true);
    setExportNote(`0 of ${ready.length}`);
    try {
      const entries: ZipEntry[] = [];
      for (const t of ready) {
        setExportNote(`${ready.indexOf(t) + 1} of ${ready.length}`);
        const p = plan.find((x) => x.index === t.post);
        const withText =
          overlaySpec.template !== "none" && p?.overlay !== false && !!(p?.headline || p?.subline || logoSrc);
        if (withText) {
          const canvas = await renderOverlay(
            outputUrl(t),
            overlaySpec,
            { headline: p?.headline, subline: p?.subline },
            logoSrc,
            undefined,
            { patch: p?.ov, faces: facesOf(t.qa) },
          );
          entries.push({
            name: postFileName(client.slug, month, t.post!, "jpg"),
            blob: await canvasBlob(canvas, 0.92),
            convert: { format: "jpg", quality: 90, fit: true },
          });
          entries.push({
            name: `clean/${postFileName(client.slug, month, t.post!, "jpg")}`,
            url: outputUrl(t),
            convert: { format: "jpg", quality: 90, fit: true },
          });
        } else
          entries.push({
            name: postFileName(client.slug, month, t.post!, "jpg"),
            url: outputUrl(t),
            convert: { format: "jpg", quality: 90, fit: true },
          });
      }
      entries.push({
        name: `${client.slug}_${month}_captions.csv`,
        url: `/api/studio/posts/captions.csv?batch=${encodeURIComponent(batch.id)}`,
      });
      const zips = await buildZips(entries, undefined, (done, total) => setExportNote(`Packing ${Math.round((done / total) * 100)}%`));
      await saveZips(zips, `${client.slug}_${month}`);
      toast.success(`${ready.length} posts exported with captions.csv. The ZIP is in your Downloads folder.`);
    } catch (e) {
      toast.error(`Export stopped: ${(e as Error).message || "something went wrong"}. Nothing was changed; press Export again.`, { duration: 15000 });
    } finally {
      setExporting(false);
      setExportNote("");
    }
  }

  /** One long PDF page: cover, Instagram-style feed of the month, a note per post, thank-you. */
  async function exportFeedPdf() {
    if (exporting) return;
    if (!batch || !client) {
      toast.error("Open a client's month first, then export.");
      return;
    }
    // Only posts of the current plan: a plan cut from 12 to 6 leaves the old images behind.
    const ready = tasks
      .filter((t) => !!t.output && t.post && plan.some((p) => p.index === t.post))
      .sort((a, b) => a.post! - b.post!);
    if (!ready.length) {
      toast.error("No generated posts yet.");
      return;
    }
    setExporting(true);
    setExportNote(`PDF 0 of ${ready.length}`);
    try {
      const posts: FeedPost[] = [];
      for (const t of ready) {
        setExportNote(`PDF ${ready.indexOf(t) + 1} of ${ready.length}`);
        const p = plan.find((x) => x.index === t.post);
        if (!p) continue;
        const withText =
          showOverlay &&
          overlaySpec.template !== "none" &&
          p.overlay !== false &&
          !!(p.headline || p.subline || logoSrc);
        const image = withText
          ? await renderOverlay(
              outputUrl(t),
              overlaySpec,
              { headline: p.headline, subline: p.subline },
              logoSrc,
              1080,
              { patch: p.ov, faces: facesOf(t.qa) },
            )
          : await loadImage(outputUrl(t));
        posts.push({ post: p, image });
      }
      setExportNote("Building the PDF…");
      const theme = themes.find((t) => t.id === themeId);
      // The client's real Instagram account, when its profile was analysed: the feed page shows that handle, not a made-up one.
      const instagram = await get<{ profile?: { sources?: { instagram?: { username: string; followers: number } | null } | null } }>(`/api/studio/profile/${client.id}`)
        .then((r) => r.profile?.sources?.instagram ?? null)
        .catch(() => null);
      const blob = await buildFeedPdf({
        client,
        month,
        instagram,
        logo: logoSrc ? await loadImage(logoSrc).catch(() => null) : null,
        direction: config?.notes || theme?.direction || theme?.description || "",
        posts,
      });
      saveBlob(blob, `${client.slug}_${month}_feed.pdf`);
      toast.success("Feed PDF downloaded.");
    } catch (e) {
      toast.error(`The PDF stopped: ${((e as Error).message || "something went wrong").replace(/\.$/, "")}. Nothing was changed; press Feed PDF again.`, { duration: 15000 });
    } finally {
      setExporting(false);
      setExportNote("");
    }
  }

  /** The client's approval link: copied to the clipboard. */
  /** Each finished post's words set as typography by the AI (behind or across the product, repeated, outlined). */
  async function typographyMonth(style?: TypoStyle, indexes?: number[]) {
    if (!batch) return;
    const t = toast.loading("Setting the typography: reading each picture and its product's outline…");
    try {
      const r = await postPaid<{ set: { index: number; style: string; word: string; font: string }[]; plain: number[]; failed: number[] }>("/api/studio/posts/typography", {
        batch: batch.id,
        indexes,
        force: !!indexes || undefined,
        style,
      }, "Typography: reading each product's outline");
      if (!r) {
        toast.dismiss(t);
        return;
      }
      await refresh();
      toast.success(
        r.set.length
          ? `Typography on ${r.set.length} post${r.set.length > 1 ? "s" : ""}${r.plain.length ? `; ${r.plain.length} keep the plain headline` : ""}. Change any in "Text on image".`
          : "Every post keeps its plain headline: nothing new to set.",
        { id: t },
      );
      if (r.failed.length) toast.error(`Typography failed on post${r.failed.length > 1 ? "s" : ""} ${r.failed.join(", ")}: try again.`);
    } catch (e) {
      toast.error((e as Error).message, { id: t });
    }
  }

  /** The month's typography on or off: off shows every post's plain headline again. */
  async function switchTypography(on: boolean) {
    if (!batch) return;
    try {
      await post("/api/studio/posts/typography/switch", { batch: batch.id, on });
      await refresh();
      toast.success(on ? "Typography on." : "Typography off: every post shows its plain headline.");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  /** The review's flags on a task, or none. */
  const flagsOf = (t: Task) => {
    try {
      const qa = t.qa ? (JSON.parse(t.qa) as QA) : null;
      return qa?.automated ? (qa.flags ?? []) : [];
    } catch {
      return [];
    }
  };
  /** One post's picture changed as the review asks. */
  const fixPost = async (index: number, edit: string) => {
    if (!batch) return;
    if (!engineConnected) {
      askForEngine();
      return;
    }
    // The brief is built again from the plan as it is now (its people, products, idea and lessons),
    // and the review's findings ride along as the fresh take's note.
    try {
      await post("/api/studio/posts/generate", { batch: batch.id, indexes: [index], regenerate: true, note: edit });
      await refresh();
      toast.success(`Making post ${index} again.`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  /** The team accepts a flagged post as it is. */
  const acceptPost = async (index: number) => {
    if (!batch) return;
    try {
      await post("/api/studio/posts/accept", { batch: batch.id, index });
      await refresh();
      toast.success(`Post ${index} accepted.`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  /** An earlier picture back on its post (asked first when the client holds the current one: it is then sent for review). */
  const restorePicture = async (index: number, key: string) => {
    if (!batch) return;
    const hold = clientHold(config, index);
    if (hold) {
      const ok = await askConfirm(`${holdSubject(hold, "picture")} of this post. Using this picture replaces what the client sees, and the client is asked to review the post again. The current picture stays under Versions.`, { ok: "Use it and send for review", danger: false, cancel: "Keep the client's" });
      if (!ok) return;
    }
    try {
      await post("/api/studio/posts/versions/restore", { batch: batch.id, index, key });
      if (hold) await post("/api/studio/posts/versions/send-for-review", { batch: batch.id, index });
      await refresh();
      toast.success(hold ? `Post ${index}: the picture is back and sent to the client for review.` : `Post ${index}: the previous picture is back.`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  // The brand kit folds away once the month has pictures, unless the team opened it.
  const kitShown = kitOpen ?? !tasks.some((t) => t.post && t.output);

  const typography = {
    on: !config?.typographyOff,
    set: plan.some((p) => p.ov?.typo || p.ov?.typoOff),
    onSet: (style?: TypoStyle) => typographyMonth(style),
    onSwitch: switchTypography,
  };

  /** The client's link, straight into WhatsApp. */
  /** The client's change requests are read and shown first ("What the client's comments will change"); nothing is saved yet. */
  async function doClientChanges() {
    if (!batch) return;
    setBusy("client");
    try {
      const r = await post<{ preview: ClientChangePreview[] }>("/api/studio/posts/client-changes", { batch: batch.id, preview: true });
      setClientPreview(r.preview);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  /** The proposal the team saw is written into the posts as shown; the pictures are made again only on a yes. */
  async function applyClientChanges() {
    if (!batch || !clientPreview) return;
    setBusy("client");
    try {
      const r = await post<{ indexes: number[]; remake: number[]; changes: { index: number; summary: string }[] }>("/api/studio/posts/client-changes", { batch: batch.id, changes: clientPreview.map((x) => x.change) });
      setClientPreview(null);
      await refresh();
      toast.success(`The client's comments are written into post${r.indexes.length > 1 ? "s" : ""} ${r.indexes.join(", ")}. The comments and the steps still to do stay on the cards.`, { duration: 10000 });
      // Only the posts whose plan makes the picture again are offered a new picture.
      const remake = r.remake ?? r.indexes;
      if (engineConnected && remake.length) {
        const ok = await askConfirm(
          `The plan makes ${remake.length === 1 ? `post ${remake[0]}'s picture` : `the pictures of posts ${remake.join(", ")}`} again. Make ${remake.length === 1 ? "it" : `these ${remake.length}`} now?`,
          { ok: "Generate now", cancel: "Keep the changes, generate later", danger: false },
        );
        if (ok) await generatePosts(remake, true, false);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function whatsAppMonth() {
    if (!batch) return;
    try {
      const r = await post<{ url: string }>("/api/studio/posts/share", { batch: batch.id });
      const text = `${client?.name ?? ""} · ${monthLabel(month)}: the month's posts are ready for your approval. Open the link, approve each post or ask for a change: ${r.url}`;
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function shareMonth() {
    if (!batch) return;
    try {
      const r = await post<{ url: string }>("/api/studio/posts/share", { batch: batch.id });
      try {
        await navigator.clipboard.writeText(r.url);
        toast.success("Approval link copied. Send it to the client.", { description: r.url });
      } catch {
        toast.info("Approval link", { description: r.url, duration: 20000 });
      }
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  /** The open month to the bin, not asked about first: it waits there for 30 days and the message brings it back. */
  async function deletePlan() {
    if (!batch || active) return;
    const b = batch;
    try {
      await remove();
      await loadState();
      toast.success(`${b.name} moved to the bin. It stays there for 30 days: restore it here or from the Months page.`, { duration: 12000, action: { label: "Undo", onClick: () => void restorePlan(b) } });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  /** A month back from the bin. */
  async function restorePlan(b: Batch) {
    try {
      await post(`/api/studio/batch/restore`, { batch: b.id });
      await loadState();
      toast.success(`${b.name} is back.`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  /** A month purged from the bin for good: its pictures and rows are gone. */
  async function purgePlan(b: Batch) {
    if (!(await askConfirm(`Delete "${b.name}" for good? Its pictures, products and posts cannot be brought back after this.`, { ok: "Delete for good" }))) return;
    try {
      await del(`/api/studio/batch?batch=${encodeURIComponent(b.id)}&forever=1`);
      await loadState();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function openPlan(id: string) {
    const b = batches.find((x) => x.id === id);
    if (!b) return;
    setOpeningId(id);
    try {
      if (b.client) setClientId(b.client);
      if (b.month) setMonth(b.month);
      if (b.client && b.month) setGridPick((g) => ({ ...g, [`${b.client}|${b.month}`]: id }));
      await open(id);
      setPage("studio");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setOpeningId(null);
    }
  }

  /** Team asked for a creative: the month opens in the Studio, scrolled to the card, lit for a moment. */
  const openCreative = useCallback(
    (batchId: string, post: number) => {
      const go = async () => {
        if (batch?.id !== batchId) {
          const b = batches.find((x) => x.id === batchId);
          if (!b) {
            toast.error("That month is not in your list.");
            return;
          }
          setOpeningId(batchId);
          try {
            if (b.client) setClientId(b.client);
            if (b.month) setMonth(b.month);
            if (b.client && b.month) setGridPick((g) => ({ ...g, [`${b.client}|${b.month}`]: batchId }));
            await open(batchId);
          } catch (e) {
            toast.error((e as Error).message);
            return;
          } finally {
            setOpeningId(null);
          }
        }
        setPage("studio");
        if (post) setMonthFocus({ index: post, at: Date.now() });
        if (team.layout === "full") team.setLayout("panel");
        let tries = 0;
        const scroll = () => {
          const el = document.getElementById(post ? `post-card-${post}` : "month-posts");
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "start" });
            if (post) {
              el.classList.add("post-card-focus");
              setTimeout(() => el.classList.remove("post-card-focus"), 2400);
            }
          } else if (tries++ < 30) setTimeout(scroll, 150);
        };
        setTimeout(scroll, 250);
      };
      void go();
    },
    [batch?.id, batches, open, setGridPick, team],
  );
  useEffect(() => {
    team.registerOpenCreative(openCreative);
    return () => team.registerOpenCreative(null);
  }, [team, openCreative]);

  /** "Discuss" on a card: the card's thread in Team, with the creative on top; the current picture is the version an approval is about. */
  const discussPost = useCallback(
    (index: number) => {
      if (!batch) return;
      const t = tasks.find((x) => x.post === index && x.output);
      if (team.layout === "full") team.setLayout("panel");
      void team.discuss(batch.id, index, { version: t?.output ?? null });
    },
    [batch, tasks, team],
  );
  /** "Discuss this month": the client's channel in Team. */
  const discussMonth = useCallback(() => {
    const channel = team.channels.find((c) => c.kind === "client" && c.client === clientId) ?? team.channels.find((c) => c.kind === "general");
    if (!channel) {
      toast.message("Team is still loading.");
      return;
    }
    if (team.layout === "full") team.setLayout("panel");
    team.openChannel(channel.id);
    team.setOpen(true);
  }, [clientId, team]);

  /** A month to the bin from the Months page, not asked about first: it waits in the Bin on that page for 30 days. */
  async function deletePlanById(b: Batch) {
    try {
      if (batch?.id === b.id) await remove();
      else await del(`/api/studio/batch?batch=${encodeURIComponent(b.id)}`);
      await loadState();
      toast.success(`${b.name} moved to the bin. It stays there for 30 days: restore it from the Bin on this page.`, { duration: 12000, action: { label: "Undo", onClick: () => void restorePlan(b) } });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function signOut() {
    await post("/api/auth/logout").catch(() => {});
    onSignedOut();
  }

  const selectedSource = selected ? (sources.find((s) => s.id === selected.source) ?? null) : null;
  const reviewable = tasks.filter((t) => !!t.output);
  const selectedIndex = selected ? reviewable.findIndex((t) => t.id === selected.id) : -1;
  /** A tool of the card asked for from the editor: the Text studio, Animate or Video open on that post. */
  const [requested, setRequested] = useState<{ kind: "text" | "animate" | "video" | "edit-video" | "video-studio"; index: number; at: number; videoId?: string } | null>(null);
  const prevOutputKey = (t: Task) => `lsm-prev-output:${t.id}`;
  const prevOutputOf = (t: Task): string | null => {
    try {
      const k = localStorage.getItem(prevOutputKey(t));
      return k && k !== t.output ? k : null;
    } catch {
      return null;
    }
  };
  const [selectedPost, setSelectedPost] = useState<number | null>(null);
  /** The open post's takes, from the server (the editor's Versions list, Previous picture and Compare). */
  const [takes, setTakes] = useState<{ index: number; list: Take[] } | null>(null);
  const openPostIndex = selected?.post ?? selectedPost ?? null;
  const openOutput = selected?.output ?? null;
  useEffect(() => {
    if (!batch || openPostIndex === null) {
      setTakes(null);
      return;
    }
    let live = true;
    void get<{ takes: Take[] }>(`/api/studio/posts/takes?batch=${encodeURIComponent(batch.id)}&index=${openPostIndex}`)
      .then((r) => live && setTakes({ index: openPostIndex, list: r.takes }))
      .catch(() => live && setTakes(null));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batch?.id, openPostIndex, openOutput]);
  /** A post opened in the editor without a picture (no task yet), and the group the editor opens on. */
  const [editorGroup, setEditorGroup] = useState<EditorGroup | undefined>(undefined);
  const openEditor = (index: number, group?: EditorGroup) => {
    const t = tasks.find((x) => x.post === index && x.output);
    setEditorGroup(group);
    if (t) {
      setSelectedPost(null);
      setSelected(t);
    } else {
      setSelected(null);
      setSelectedPost(index);
    }
  };
  /** The Photo studio open on the selected task's post, and the panel it opened on. */
  const [photoStudio, setPhotoStudio] = useState<{ panel: PhotoPanel } | null>(null);
  const closeEditor = () => {
    setSelected(null);
    setSelectedPost(null);
    setEditorGroup(undefined);
    setPhotoStudio(null);
  };
  /** The full-screen picture workspace on a post with a picture (a post without one opens the editor on its idea). */
  const openPhotoStudio = (index: number, panel: PhotoPanel = "edit") => {
    const t = tasks.find((x) => x.post === index && x.output);
    if (!t) return openEditor(index);
    setEditorGroup(undefined);
    setSelectedPost(null);
    setSelected(t);
    setPhotoStudio({ panel });
  };
  /** The post editor's four groups: the open task's post with every tool the card offers. */
  const editorPost = selected?.post ? plan.find((p) => p.index === selected.post) : selectedPost !== null ? plan.find((p) => p.index === selectedPost) : undefined;
  const editor: PostEditorTools | undefined =
    editorPost && batch
      ? (() => {
          const index = editorPost.index;
          const t: Task | null = selected;
          const ask = (kind: "text" | "animate" | "video") => () => {
            setSelected(null);
            setRequested({ kind, index, at: Date.now() });
          };
          let acceptedBy = "";
          try {
            const qa = t?.qa ? (JSON.parse(t.qa) as { acceptedBy?: string; notes?: string }) : null;
            acceptedBy = qa?.acceptedBy ?? (qa?.notes?.startsWith("Accepted by ") ? qa.notes.slice(12).replace(/\.$/, "") : "");
          } catch {
            /* unreadable review */
          }
          // The take before the current picture, from the server; the browser's memory is only a fallback for older months.
          const postTakes = takes?.index === index ? takes.list : [];
          const prevTake = t?.output ? postTakes.find((x) => x.status === "made" && x.key && x.key !== t.output)?.key ?? null : null;
          const prev = prevTake ?? (t ? prevOutputOf(t) : null);
          return {
            post: editorPost,
            initialGroup: editorGroup,
            onMake: !t?.output
              ? () => {
                  closeEditor();
                  void generatePosts([index], false, false);
                }
              : undefined,
            products: sources.filter((s) => (s.kind ?? "product") === "product").map((s) => ({ id: s.id, name: displayName(s.name) })),
            cast: ambassadors.filter((a) => castIds.includes(a.id)).map((a) => a.name),
            perPicture: rateFor(shownSettings.model)?.[shownSettings.size] ?? 0,
            brandLanguage: client?.language,
            monthLanguage: config?.language,
            onSavePost: (patch) => savePlan(plan.map((p) => (p.index === index ? { ...p, ...patch } : p))),
            onEdit: (note) => fixPost(index, note),
            onAccept: t && flagsOf(t).length && !acceptedBy ? () => acceptPost(index) : undefined,
            onNewIdea: () => {
              setSelected(null);
              void newIdea(index);
            },
            onPrevious: prev && t
              ? async () => {
                  const was = t.output;
                  await restorePicture(index, prev);
                  try {
                    if (was) localStorage.setItem(prevOutputKey(t), was);
                  } catch {
                    /* private mode */
                  }
                }
              : undefined,
            onOpenText: ask("text"),
            onAnimate: ask("animate"),
            onVideo: ask("video"),
            versions: <MonthVersions batchId={batch.id} plannedAt={config?.plannedAt} overlay={overlaySpec} logoSrc={logoSrc} onRestored={refresh} />,
            videoVersions: t?.output ? (
              <VideoVersions
                batchId={batch.id}
                index={index}
                onOpenVideo={ask("video")}
                onEditVideo={(videoId) => {
                  setSelected(null);
                  setRequested({ kind: "edit-video", index, at: Date.now(), videoId });
                }}
              />
            ) : undefined,
            acceptedBy: acceptedBy || undefined,
            takes: postTakes,
            onUseTake: (key) => restorePicture(index, key),
            ocrPanel:
              t?.output && config?.client ? (
                <OcrPanel
                  batchId={batch.id}
                  post={index}
                  task={t.id}
                  imageUrl={outputUrl(t)}
                  expected={{ headline: editorPost.headline, subline: editorPost.subline, price: editorPost.offer?.price }}
                  composeArtwork={async () => {
                    const canvas = await renderOverlay(outputUrl(t), overlaySpec, { headline: editorPost.headline, subline: editorPost.subline }, editorPost.overlay === false ? null : logoSrc, 1080, { patch: editorPost.ov, faces: facesOf(t.qa) });
                    return new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("The artwork could not be drawn."))), "image/png"));
                  }}
                />
              ) : undefined,
            batchId: batch.id,
            onMonthChanged: refresh,
            drivePicker: config?.client ? <DriveReferencePicker clientId={config.client} batchId={batch.id} postIndex={index} onPinned={() => void refresh()} /> : undefined,
            photoLab: config?.client ? <PhotoLabPanel clientId={config.client} batchId={batch.id} post={index} task={t?.output ? { id: t.id, imageUrl: outputUrl(t) } : null} onChanged={refresh} /> : undefined,
            // Stock assets as this post's reference; "Add to design" lives in the Text Studio's Add menu, where the layer is made.
            freepik: config?.client ? <FreepikPanel clientId={config.client} batchId={batch.id} post={index} mode="reference" onReference={() => void refresh()} /> : undefined,
            feedbackPanel: (
              <FeedbackPanel
                batchId={batch.id}
                post={index}
                posts={plan.map((p) => ({ index: p.index, title: p.title, headline: p.headline, caption: p.caption, hasPicture: tasks.some((x) => x.post === p.index && !!x.output), slides: p.group?.kind === "carousel" ? p.group.of : undefined }))}
                onApplied={refresh}
                model={shownSettings.model}
                size={shownSettings.size}
              />
            ),
            onCheckWords: t?.output
              ? async (propose) => {
                  // The post as it will be published, words and logo drawn by the browser, is what the art director sees.
                  const canvas = await renderOverlay(outputUrl(t), overlaySpec, { headline: editorPost.headline, subline: editorPost.subline }, editorPost.overlay === false ? null : logoSrc, 900, { patch: editorPost.ov, faces: facesOf(t.qa) });
                  const r = await post<{ check: { ok: boolean }; post: Post; proposal: { ov?: Post["ov"]; changes: string[] } | null; applied?: string[] }>("/api/studio/posts/text-check", { batch: batch.id, index, image: canvas.toDataURL("image/jpeg", 0.82), propose });
                  await refresh();
                  return { note: r.post.textCheck?.note ?? "", ok: r.check.ok, proposal: r.proposal, applied: r.applied };
                }
              : undefined,
            onWriteCaption: t?.output
              ? async () => {
                  const r = await post<{ plan: Post[]; failed: number[] }>("/api/studio/posts/captions", { batch: batch.id, indexes: [index], force: true });
                  await refresh();
                  if (r.failed?.includes(index)) throw new Error("The caption could not be written; try again.");
                  return r.plan.find((x) => x.index === index)?.caption ?? null;
                }
              : undefined,
            lineage: !t?.output ? "none" : lineageUnknown(t) ? "unknown" : olderIdea(t, editorPost, config ?? null) ? "older" : "current",
          };
        })()
      : undefined;
  const running = batch?.state === "running" || active;
  /** The Month screen is the studio: one screen for every user, without the left rail. */
  const monthView = !advanced && page === "studio" && !!client;
  /** The side panel's content (products, occasions, the Analysis, the brand kit): beside the old board, and in the Month screen's drawer. */
  const kitColumn = client ? (
              <div className="kit-column">
              <MonthPanel
                products={sources.filter((s) => (s.kind ?? "product") === "product")}
                sourceUrl={(id) => sourceUrl(id)}
                onUpload={() => document.getElementById("plan-upload-products")?.click()}
                onRemoveProduct={(id) => void removeProduct(id)}
                busy={busy === "upload"}
                notes={monthNotes}
                onNotes={setMonthNotes}
                gridRef={config?.gridRef ?? null}
                onClearGrid={() => void clearGrid()}
                versions={batch ? <MonthVersions batchId={batch.id} plannedAt={config?.plannedAt} overlay={overlaySpec} logoSrc={logoSrc} onRestored={refresh} /> : null}
              />
              {/* Two inputs of the plan whose only editors were on the retired journey: the month's occasions and the client's Analysis. */}
              {batch && <MonthOccasions month={month} plan={plan} count={shownSettings.postCount} config={config} batchId={batch.id} onOccasions={(occasions) => void updateSettings({ occasions })} refresh={refresh} />}
              <ProfileBar key={client.id} client={client} onClientsChanged={setClients} />
              <BrandPanel
                client={client}
                onClientsChanged={setClients}
                themes={themes}
                theme={themeId}
                onTheme={(id) => void updateSettings({ theme: id })}
                onThemesChanged={setThemes}
                settings={shownSettings}
                models={models}
                onSettings={(patch) => void updateSettings(patch)}
                locked={running}
                ambassadors={ambassadors}
                onAmbassadorsChanged={setAmbassadors}
                cast={castIds}
                onCast={(ids) => void updateSettings({ ambassadors: ids })}
                isAdmin={isAdmin}
              />
              </div>
  ) : null;
  /** The cards of the old board. On the Month screen it stays mounted out of sight: the Text studio, Animate and Video open from it. */
  const planView = client ? (
                <PlanView
                toolbar={toolsOpen}
                notes={monthNotes}
                monthLanguage={config?.language}
                wordsRequest={wordsRequest}
                batchId={batch?.id ?? null}
                onRefresh={refresh}
                onDiscuss={batch ? discussPost : undefined}
                outputThumb={outputThumb}
                onStyles={assignStyles}
                client={client}
                month={month}
                onMonth={setMonth}
                grids={gridsOf(clientId, month).map((b) => ({ id: b.id, name: b.name }))}
                gridId={batch?.id ?? null}
                onGrid={pickGrid}
                onNewGrid={() => newGrid().then(() => undefined)}
                plan={plan}
                postCount={shownSettings.postCount}
                format={shownSettings.format}
                tasks={tasks}
                sources={sources}
                running={running}
                busy={busy}
                exporting={exporting}
                sourceUrl={(id) => sourceUrl(id)}
                outputUrl={outputUrl}
                overlay={overlaySpec}
                logoSrc={logoSrc}
                showOverlay={showOverlay}
                onShowOverlay={setShowOverlay}
                themeRefs={themeRefs}
                revision={config ?? null}
                requested={requested}
                fileBase={`${client.slug}_${month}`}
                palette={themes.find((x) => x.id === themeId)?.palette ?? []}
                onClientsChanged={setClients}
                onUploadProducts={(files) => void uploadProducts(files)}
                onGenerateIdeas={(notes) => void generateIdeas(notes)}
                onNewIdea={(i) => void newIdea(i)}
                onPostCount={(n) => void updateSettings({ postCount: n })}
                onSavePlan={(p) => savePlan(p)}
                saveStatus={saveStatus}
                onRetrySave={() => void retrySave()}
                perPicture={rateFor(shownSettings.model)?.[shownSettings.size] ?? 0}
                onAccept={acceptPost}
                onGeneratePosts={(i, r) => void generatePosts(i, r, true, false, !!r && i?.length === 1)}
                onCreate={() => {
                  setFlowStage(0);
                  setJourney(true);
                }}
                admin={user.role === "admin"}
                onEdit={openEditor}
                onPhotoStudio={openPhotoStudio}
                onExport={() => void exportMonth()}
                onExportPdf={() => void exportFeedPdf()}
                typography={typography}
                onFix={fixPost}
                onRestorePicture={restorePicture}
                onDeletePlan={() => void deletePlan()}
                paused={batch?.state === "paused" ? batch.last_error || "The engine paused this month." : null}
                themeChanged={(() => {
                  const t = themes.find((x) => x.id === themeId);
                  return !!t && t.updated > (config?.plannedAt ?? 0);
                })()}
                onResume={() => void resumeMonth()}
                resumeLabel={budgetPaused ? "Approve and continue" : "Resume"}
                approvals={config?.approvals}
                onRefit={refitPosts}
                rewriting={rewriting}
                />
  ) : null;

  return (
    <div className="studio">
      <BootScreen done={bootTimedOut || stateReady} />
      {previewMode && (
        <div className="preview-strip" role="status">
          Preview: image and video generation is blocked at the server. With no key connected, planning and analysis answer from demo fixtures (free){isAdmin ? "; if you add a Google or OpenAI key in Connection, those text calls are billed by that provider." : "."}
        </div>
      )}
      {!monthView && (
      <Sidebar
        page={page}
        pendingStyles={pendingStyles}
        teamUnread={team.unread}
        onPage={setPage}
        user={user}
        batches={batches.length}
        engine={engine}
        models={models}
        onConnection={() => setConnection(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
        onSignOut={() => void signOut()}
        clients={clients}
        client={clientId}
        locked={busy === "upload"}
        onClient={setClientId}
        onClientsChanged={setClients}
      />
      )}
      {monthView && client ? (
        <>
          <MonthScreen
            user={user}
            clients={clients.filter((c) => c.status === "active")}
            client={client}
            onClient={setClientId}
            month={month}
            onMonth={setMonth}
            batchId={batch?.id ?? null}
            config={config}
            plan={plan}
            tasks={tasks}
            products={sources.filter((x) => (x.kind ?? "product") === "product").length}
            previousMonth={previousMonth}
            loading={!!planOf(clientId, month) && !batch && openFailed !== planOf(clientId, month)?.id}
            onRetryOpen={!batch && !!openFailed && openFailed === planOf(clientId, month)?.id ? () => openMonth(openFailed) : undefined}
            running={running}
            paused={batch?.state === "paused" ? batch.last_error || "Something stopped them." : null}
            onResume={() => void resumeMonth()}
            engineReady={engineConnected}
            onEngine={askForEngine}
            overlay={overlaySpec}
            logoSrc={logoSrc}
            outputThumb={outputThumb}
            outputUrl={outputUrl}
            flagsOf={flagsOf}
            ensurePlan={() => ensurePlan(true)}
            notMade={notMade}
            refresh={async () => {
              await refresh();
            }}
            onContinue={continueMonth}
            onGenerate={(indexes, again, retake) => generatePosts(indexes, again, false, false, !!retake)}
            onSavePlan={savePlan}
            onRevise={async (id, edit) => {
              try {
                await action("revise", { id, edit });
                return true;
              } catch (e) {
                toast.error(`The change was not started: ${(e as Error).message}`);
                return false;
              }
            }}
            onRestorePicture={restorePicture}
            onShare={() => void shareMonth()}
            onExport={() => void exportMonth()}
            exporting={exporting}
            exportNote={exportNote}
            onFeedPdf={() => void exportFeedPdf()}
            onNotes={(notes) => void updateSettings({ notes })}
            onOpenEditor={(i) => openEditor(i)}
            kit={kitColumn}
            onPage={setPage}
            onAdvanced={isAdmin ? () => openAdvanced(true) : undefined}
            theme={theme}
            onToggleTheme={toggleTheme}
            onSignOut={() => void signOut()}
            teamUnread={team.unread}
            pendingApprovals={pendingStyles}
            focus={monthFocus}
          />
          <div className="studio-hidden">{planView}</div>
        </>
      ) : (
      <main>
        {!advanced && page !== "studio" && page !== "team" && client && (
          <button type="button" className="month-back" onClick={() => setPage("studio")} title="Back to the month's grid">
            ‹ Back to {client.name} · {monthLabel(month)}
          </button>
        )}
        {page === "admin" ? (
          <>
            <div className="workspace-head">
              <div>
                <div className="eyebrow">Workspace</div>
                <h1>Admin</h1>
                <p>Team, spend confirmation, retention, notifications and member access.</p>
              </div>
            </div>
            <Suspense fallback={null}>
              <AdminView me={user.id} />
            </Suspense>
          </>
        ) : page === "approvals" && user.role === "admin" ? (
          <section className="style-page">
            <StyleScreen
              open
              approvals
              admin
              clients={clients.filter((c) => c.status === "active").map((c) => ({ id: c.id, name: c.name }))}
              onPendingChange={() => void loadPending()}
              onClose={() => {
                setPage("studio");
                void loadPending();
              }}
            />
          </section>
        ) : page === "styles" ? (
          <>
            <div className="workspace-head">
              <div>
                <div className="eyebrow">Pick your style</div>
                <h1>Styles</h1>
                <p>
                  Product-photo styles read from Pinterest. Remove one and a new one takes its place; select some to update them or bring new ideas.
                  Picked for a post, a style is written for that post's own product and brand.
                </p>
              </div>
            </div>
            <section className="style-page">
              <StyleScreen
                open
                admin={user.role === "admin"}
                clients={clients.filter((c) => c.status === "active").map((c) => ({ id: c.id, name: c.name }))}
                onPendingChange={() => void loadPending()}
                onClose={() => {
                  setPage("studio");
                  void loadPending();
                }}
              />
            </section>
          </>
        ) : page === "video-editor" ? (
          <>
            <div className="workspace-head">
              <div>
                <div className="eyebrow">Video</div>
                <h1>Video editor</h1>
                <p>Cut, colour and score clips from this computer; the export is saved as a file. To edit a post's video, use the clapperboard on its card in the Studio.</p>
              </div>
            </div>
            <Suspense fallback={null}>
              <VideoEditor open post={null} fileBase="video" onClose={() => setPage("studio")} />
            </Suspense>
          </>
        ) : page === "team" ? (
          <div className="tm-full">
            <TeamSurface layout="full" onClose={() => team.setOpen(false)} />
          </div>
        ) : page === "batches" ? (
          <>
            <div className="workspace-head">
              <div>
                <div className="eyebrow">History</div>
                <h1>Months</h1>
                <p>Every client's months of posts. Open one to review, revise or export.</p>
              </div>
            </div>
            <section className="batches-page">
              <Suspense fallback={null}>
                <BatchesView
                  batches={batches}
                  clients={clients}
                  spend={user.role === "admin" ? spend : undefined}
                  busyId={openingId}
                  onOpen={(id) => void openPlan(id)}
                  onDelete={(b) => void deletePlanById(b)}
                  trash={trash}
                  onRestore={(b) => void restorePlan(b)}
                  onPurge={(b) => void purgePlan(b)}
                />
              </Suspense>
            </section>
          </>
        ) : !client ? (
          <div className="workspace-head">
            <div>
              <div className="eyebrow">Client</div>
              <h1>Add a client</h1>
              <p>Use the + next to Clients in the left rail. Each client gets a brand kit, themes and months of posts.</p>
            </div>
          </div>
        ) : (
          <>
              <nav className="studio-rail" aria-label="Stages">
                <div className="flow-rail">
                  {["Start", "Direction", "Plan", "Studio"].map((name, i) => (
                    <button
                      key={name}
                      type="button"
                      className={`flow-stage ${i === 3 ? "now" : "done"}`}
                      disabled={i === 3}
                      title={i === 3 ? "You are in the Studio" : `Back to ${name}`}
                      onClick={() => {
                        setFlowStage(i as 0 | 1 | 2);
                        setJourney(true);
                      }}
                    >
                      <span className="flow-stage-n">{i + 1}</span> {name}
                    </button>
                  ))}
                </div>
                <span className="studio-rail-right">
                  {previewMode && <span className="flow-sample-pill">Sample data (fictional)</span>}
                  {advanced && (
                    <button type="button" className="text-button" onClick={() => openAdvanced(false)} title="Leave the advanced workflow for the month's grid">
                      Back to the month screen
                    </button>
                  )}
                  <BrandChip client={client} ambassadors={ambassadors} onOpen={() => setKitOpen(true)} />
                </span>
              </nav>
            {(() => {
              // One arithmetic for every board: the Plan, the Start screen and the dialogs count the same way.
              const counts = monthCounts(plan, tasks, config, (t) => flagsOf(t as Task).length);
              // Pictures still to make: never made, failed, or made for an older idea; text tiles are free.
              const makeCount = counts.remaining;
              const perPicture = rateFor(shownSettings.model)?.[shownSettings.size] ?? 0;
              const wanted = planOf(clientId, month);
              // A month that failed to open is not "still opening": the board offers to try again.
              const monthFailed = !!wanted && !batch && openFailed === wanted.id;
              const monthLoading = !!wanted && !batch && !monthFailed;
              const changes = Object.values(config?.approvals ?? {}).filter((a) => a.status === "changes").length;
              const toPlan = () => {
                // The month's own plan and cost: a way in remembered by the workflow (a direct route, say) is not what this button means.
                forgetFlowWay(batch?.id);
                setFlowStage(2);
                setJourney(true);
              };
              return (
                <>
                {assignOpen && batch && <AssignDialog batchId={batch.id} onClose={() => setAssignOpen(false)} />}
                {removedOpen && batch && <RemovedDialog batchId={batch.id} onClose={() => setRemovedOpen(false)} onRestored={() => refresh()} />}
                <StudioBoard
                  tab={studioTab}
                  onTab={setStudioTab}
                  counts={counts}
                  makeCount={makeCount}
                  makeCost={makeCount * perPicture}
                  onMake={toPlan}
                  onExport={() => void exportMonth()}
                  exporting={exporting}
                  exportNote={exportNote || undefined}
                  onClientLink={() => void shareMonth()}
                  onDiscuss={batch ? discussMonth : undefined}
                  onAssign={user.role === "admin" ? () => setAssignOpen(true) : undefined}
                  onRestore={batch ? () => setRemovedOpen(true) : undefined}
                  changes={changes}
                  onClientChanges={() => void doClientChanges()}
                  clientChangesBusy={busy === "client"}
                  badge={batch ? <NotifyBadge batch={batch.id} stamp={Object.values(config?.approvals ?? {}).reduce((m, a) => Math.max(m, a.at), 0)} onOpen={() => setStudioTab("approval")} /> : null}
                  loading={monthLoading}
                  onRetryOpen={monthFailed && wanted ? () => openMonth(wanted.id) : undefined}
                  saveStatus={saveStatus}
                  onRetrySave={() => void retrySave()}
                  onPrompt={() => setPromptOpen((o) => !o)}
                  promptOpen={promptOpen}
                  more={
                    <>
                      <button type="button" onClick={() => setToolsOpen((o) => !o)}>
                        {toolsOpen ? "Hide the month tools" : "Month tools (upload, ideas, grid, overlay, typography, PDF)"}
                      </button>
                      <button type="button" onClick={() => void whatsAppMonth()} disabled={!counts.existing}>
                        Send the client link on WhatsApp
                      </button>
                      <button type="button" onClick={() => void exportFeedPdf()} disabled={!counts.existing || exporting} title={!counts.existing ? "Nothing to export yet: this month has no pictures" : exporting ? "Wait: an export is running" : "One long PDF page of the month, to send to the client"}>
                        Feed PDF
                      </button>
                      {FEATURES.driveDelivery && (
                        <button type="button" onClick={() => setDeliverOpen(true)} disabled={!counts.existing}>
                          Deliver to the client&apos;s Drive…
                        </button>
                      )}
                      {FEATURES.publish && (
                        <button type="button" onClick={() => setScheduleApproved(true)} disabled={!counts.existing}>
                          Schedule the approved posts…
                        </button>
                      )}
                      <button type="button" onClick={() => document.getElementById("plan-upload-products")?.click()}>
                        Upload product photos
                      </button>
                      <button type="button" onClick={() => setKitOpen(!kitShown)}>
                        {kitShown ? "Hide the side panel" : "Products, versions and brand kit"}
                      </button>
                      <button type="button" onClick={() => void newGrid()} disabled={running}>
                        New grid in this month
                      </button>
                      <button type="button" className="danger" onClick={() => void deletePlan()} disabled={running}>
                        Delete this month
                      </button>
                    </>
                  }
                >
                  {promptOpen ? (
                    <IdeasChat
                      title="Prompt box"
                      batchId={batch?.id ?? null}
                      config={config}
                      busy={running}
                      engineReady={engineConnected}
                      refresh={refresh}
                      onNotes={(notes) => void updateSettings({ notes })}
                      onMake={(indexes) => generatePosts(indexes, true, false)}
                      admin={user.role === "admin"}
                      openPost={openPostIndex}
                    />
                  ) : null}
                </StudioBoard>
                </>
              );
            })()}
            {scheduleApproved && batch && (
              <ScheduleApprovedDialog
                open
                batchId={batch.id}
                clientId={client.id}
                plan={plan}
                tasks={tasks}
                approvals={config?.approvals ?? {}}
                overlay={overlaySpec}
                logoSrc={logoSrc}
                outputUrl={outputUrl}
                onClose={() => setScheduleApproved(false)}
                onChanged={refresh}
              />
            )}
            <div className={`workbench posts-workbench ${kitShown ? "" : "kit-closed"}`}>
              {kitShown ? (
              kitColumn
              ) : (
                <button type="button" className="kit-rail" onClick={() => setKitOpen(true)} title="Open the side panel: products, notes, earlier versions and the brand kit">
                  <PanelLeft size={16} />
                  <span>Products · versions · brand kit</span>
                </button>
              )}
              <div className="plan-column">
                {studioTab === "feed" && (
                  <FeedView client={client} month={month} plan={plan} tasks={tasks} approvals={config?.approvals} overlay={overlaySpec} logoSrc={logoSrc} outputThumb={outputThumb} onOpen={(i) => openEditor(i)} onExportPdf={() => void exportFeedPdf()} exporting={exporting} />
                )}
                {studioTab === "words" && batch && <WordsView plan={plan} tasks={tasks} outputThumb={outputThumb} onSavePlan={savePlan} />}
                {studioTab === "approval" && <ApprovalView plan={plan} tasks={tasks} approvals={config?.approvals} outputThumb={outputThumb} onClientLink={() => void shareMonth()} onWhatsApp={() => void whatsAppMonth()} onOpen={(i) => openEditor(i)} client={client} />}
                {studioTab === "approval" && batch && (
                  <section className="journey-box flow-box studio-feedback">
                    <span className="flow-eyebrow">Client feedback · the month</span>
                    <FeedbackPanel
                      batchId={batch.id}
                      posts={plan.map((p) => ({ index: p.index, title: p.title, headline: p.headline, caption: p.caption, hasPicture: tasks.some((t) => t.post === p.index && !!t.output), slides: p.group?.kind === "carousel" ? p.group.of : undefined }))}
                      onApplied={refresh}
                      model={shownSettings.model}
                      size={shownSettings.size}
                    />
                  </section>
                )}
                {studioTab === "versions" && (
                  <div className="studio-versions">
                    <p className="flow-muted">Earlier versions of this month: every take of every post, and the plans replaced by a replan. Nothing here is lost when a picture is made again.</p>
                    {batch ? <MonthVersions batchId={batch.id} plannedAt={config?.plannedAt} overlay={overlaySpec} logoSrc={logoSrc} onRestored={refresh} /> : <p className="flow-muted studio-empty">No month yet.</p>}
                  </div>
                )}
                <div className={studioTab !== "posts" ? "studio-hidden" : ""}>
                {planView}
                </div>
              </div>
            </div>
          </>
        )}
        <footer className="page-footer">
          <span>level mena / social media</span>
          <span>Every post is reviewed by a designer before publishing.</span>
        </footer>
      </main>
      )}
      <TeamDock />
      {page !== "team" && !monthView && <TeamFab />}

      {advanced && journey && stateReady && client && (
        <Flow
          initialStage={flowStage ?? undefined}
          cast={ambassadors.filter((a) => castIds.includes(a.id))}
          ambassadors={ambassadors}
          onCast={(ids) => void updateSettings({ ambassadors: ids })}
          onAmbassadorsChanged={setAmbassadors}
          themeRefs={themeRefs}
          previewMode={previewMode}
          theme={theme}
          onToggleTheme={toggleTheme}
          clients={clients.filter((c) => c.status === "active").map((c) => ({ id: c.id, name: c.name }))}
          onClient={setClientId}
          onMonth={setMonth}
          onBrandKit={() => {
            finishJourney();
            setKitOpen(true);
            setTimeout(() => document.querySelector(".brand-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
          }}
          onGridIdeas={(ref, notes, count) => gridIdeas(ref, notes, true, count)}
          campaignSize={campaignSizeOf({ postCount: shownSettings.postCount, campaignSize: config?.campaignSize ?? draftSize })}
          sizeSet={!!(config?.campaignSize ?? draftSize)}
          onSize={(size, format) => updateSettings({ postCount: size.posts, format, campaignSize: size })}
          onStyles={(assign) => assignStyles(assign, false)}
          overlay={overlaySpec}
          logoSrc={logoSrc}
          onNotes={(notes) => void updateSettings({ notes })}
          onMakePosts={(indexes) => generatePosts(indexes, true, false)}
          onAddPosts={async (n) => {
            await updateSettings({ postCount: plan.length + n });
            await generateIdeas("", false, true);
          }}
          reloadThemes={() => loadThemes(clientId)}
          user={user}
          client={client}
          month={month}
          batchId={batch?.id ?? null}
          config={config}
          plan={plan}
          tasks={tasks}
          products={sources.filter((s) => (s.kind ?? "product") === "product")}
          sourceUrl={(id) => sourceUrl(id)}
          outputThumb={outputThumb}
          themes={themes}
          themeId={themeId}
          onTheme={(id) => void updateSettings({ theme: id })}
          onThemesChanged={setThemes}
          format={shownSettings.format}
          model={shownSettings.model}
          modelName={models.find((m) => m.slug === shownSettings.model)?.name}
          size={shownSettings.size}
          postCount={shownSettings.postCount}
          previousMonth={previousMonth}
          onContinue={continueMonth}
          ensurePlan={ensurePlan}
          refresh={async () => {
            await refresh();
          }}
          onUpload={uploadProducts}
          onGrid={pickGrid}
          onGenerateIdeas={(force, notes, append) => generateIdeas(notes ?? config?.notes ?? "", force, append)}
          onSavePlan={(next) => savePlan(next)}
          saveStatus={saveStatus}
          onRetrySave={() => void retrySave()}
          loadingMonth={!!planOf(clientId, month) && !batch}
          onGenerate={(retakes) => generatePosts(undefined, false, false, false, false, retakes)}
          onTest={testOnePost}
          engineReady={engineConnected}
          onDone={finishJourney}
          onMenu={() => {
            finishJourney();
            window.dispatchEvent(new Event("lsm-menu-open"));
          }}
        />
      )}

      <PhotoLabDialog onChanged={refresh} />
      {clientPreview && <ClientChangesDialog items={clientPreview} applying={busy === "client"} onApply={() => void applyClientChanges()} onClose={() => setClientPreview(null)} />}
      <Suspense fallback={null}>
        {deliverOpen && batch && client && (
          <DeliverDialog
            open={deliverOpen}
            onClose={() => setDeliverOpen(false)}
            clientId={client.id}
            batchId={batch.id}
            month={batch.month ?? month}
            plan={plan}
            tasks={tasks}
            approvals={config?.approvals}
            overlay={overlaySpec}
            logoSrc={logoSrc}
            outputUrl={outputUrl}
          />
        )}
        {isAdmin && (
          <ConnectionDialog
            open={connection}
            engine={engine}
            onClose={() => setConnection(false)}
            onChanged={async () => {
              await loadState();
              await loadModels();
            }}
          />
        )}
        {photoStudio && selected?.output && selected.post && editor && (
          <PhotoStudio
            open
            editor={editor}
            task={selected}
            busy={acting}
            originalUrl={sourceUrl(selected.source, "original")}
            resultUrl={outputUrl(selected)}
            clientId={config?.client ?? null}
            initialPanel={photoStudio.panel}
            hold={clientHold(config, selected.post)}
            onVideoStudio={() => {
              const i = selected.post!;
              closeEditor();
              setRequested({ kind: "video-studio", index: i, at: Date.now() });
            }}
            onRevise={revise}
            onRemake={() => {
              const i = selected.post!;
              try {
                if (selected.output) localStorage.setItem(prevOutputKey(selected), selected.output);
              } catch {
                /* private mode */
              }
              closeEditor();
              void generatePosts([i], true, false, false, true);
            }}
            onPrev={selectedIndex > 0 ? () => setSelected(reviewable[selectedIndex - 1]) : undefined}
            onNext={selectedIndex >= 0 && selectedIndex < reviewable.length - 1 ? () => setSelected(reviewable[selectedIndex + 1]) : undefined}
            onClose={closeEditor}
            onTextStudio={() => {
              const i = selected.post!;
              closeEditor();
              setWordsRequest({ index: i, at: Date.now() });
            }}
            onPictureChanged={refresh}
          />
        )}
        <ReviewDialog
          task={photoStudio ? null : selected}
          source={selectedSource}
          busy={acting}
          originalUrl={selected ? sourceUrl(selected.source, "original") : ""}
          resultUrl={selected ? outputUrl(selected) : ""}
          position={selectedIndex >= 0 ? { index: selectedIndex, total: reviewable.length } : undefined}
          onClose={closeEditor}
          onRevise={revise}
          editor={photoStudio ? undefined : editor}
          onPhotoStudio={selected?.post && selected.output ? (panel) => openPhotoStudio(selected.post!, panel) : undefined}
          onRemake={
            selected?.post
              ? () => {
                  const i = selected.post!;
                  // The picture being replaced stays one click away (Previous picture), as on the card.
                  try {
                    if (selected.output) localStorage.setItem(prevOutputKey(selected), selected.output);
                  } catch {
                    /* private mode */
                  }
                  setSelected(null);
                  void generatePosts([i], true, false, false, true);
                }
              : undefined
          }
          onPrev={selectedIndex > 0 ? () => setSelected(reviewable[selectedIndex - 1]) : undefined}
          onNext={
            selectedIndex >= 0 && selectedIndex < reviewable.length - 1
              ? () => setSelected(reviewable[selectedIndex + 1])
              : undefined
          }
          onTextStudio={
            selected?.post && selected.output
              ? () => {
                  const i = selected.post!;
                  setSelected(null);
                  setWordsRequest({ index: i, at: Date.now() });
                }
              : undefined
          }
        />
      </Suspense>
    </div>
  );
}
