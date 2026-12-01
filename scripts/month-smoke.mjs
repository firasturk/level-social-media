/**
 * A browser smoke test of the Month screen (src/studio/month) in headless Chromium, on the built
 * app (dist/client, from `npm run build`) with the studio's answers mocked. The Month screen is
 * the studio for every user: one screen that is the month's grid. The walk, as a team member:
 *
 *  1. an empty month shows the headline, nine empty tiles and the request box, and nothing of the
 *     old workflow ("Direction", "The plan, before anything is made", "Format and engine",
 *     "Classic journey") anywhere in the page;
 *  2. a request typed and sent with Enter is planned and then made with no confirmation and no
 *     screen in between: the tiles show their titles, then their pictures as they arrive;
 *  3. a tile opens its panel; "Lying or spilled" asks /api/studio/posts/wrong and then changes
 *     the picture with the instruction it answered; with that route answering 404 the picture is
 *     still changed, with the instruction written in the studio;
 *  4. the headline edited in the panel is saved through the plan route;
 *  5. Download saves one JPG; 6. Export saves the month's ZIP (every post with its words, the
 *     clean picture of each, captions.csv), showing its progress, and is closed with a reason on
 *     a month with no pictures (the checks of the retired scripts/export-smoke.mjs); the grid is
 *     the feed, three across, newest post first, each picture with its words drawn on, a tile
 *     opens its post, and the menu's Feed PDF saves the month as one PDF (the checks of the
 *     retired scripts/feed-smoke.mjs);
 *  7. a reload in the middle keeps the month's live state (while the pictures are made, and while
 *     the month is still being planned) and what was typed but not sent;
 *  8. no request leaves the test server.
 *
 * A reference grid attached to the request plans the month from the grid with the grid's own
 * number of posts; a request on a month that has posts goes to the planner. As an admin, the menu
 * offers "Advanced workflow", which opens the old Start screen; a member's menu does not have it.
 * Screenshots of each state at 1440×900, one in the dark theme and one on a phone (390×844: the
 * grid stays three columns, the panel is a sheet from the bottom, nothing scrolls sideways) land
 * in --out (default ./test-results/month).
 *
 * No Worker, no D1, no provider is involved: any request outside this server fails the run.
 *
 * Usage:  npm run build && node scripts/month-smoke.mjs [--out dir]
 */
import { createServer } from "node:http";
import { execSync } from "node:child_process";
import { mkdir, readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { pathToFileURL } from "node:url";
import { deflateSync } from "node:zlib";

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    const root = execSync("npm root -g", { encoding: "utf8" }).trim();
    return import(pathToFileURL(join(root, "playwright", "index.mjs")).href);
  }
}
const { chromium } = await loadPlaywright();

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const outDir = opt("--out", join(process.cwd(), "test-results", "month"));
await mkdir(outDir, { recursive: true });
const executablePath = process.env.PW_CHROMIUM || "/opt/pw-browsers/chromium";
const dist = join(process.cwd(), "dist", "client");

/** A real PNG: a ground colour with a darker shape in the middle, so each post reads as its own picture. */
function png(w, h, rgb = [120, 110, 100]) {
  const table = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes) => {
    let c = 0xffffffff;
    for (const b of bytes) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    out.set([...type].map((ch) => ch.charCodeAt(0)), 4);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array(13);
  const iv = new DataView(ihdr.buffer);
  iv.setUint32(0, w);
  iv.setUint32(4, h);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const raw = new Uint8Array(h * (1 + w * 3));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (x - w / 2) / (w * 0.22);
      const dy = (y - h * 0.56) / (h * 0.26);
      const inside = dx * dx + dy * dy < 1;
      raw.set(inside ? rgb.map((v) => Math.round(v * 0.55)) : rgb, y * (1 + w * 3) + 1 + x * 3);
    }
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", new Uint8Array(deflateSync(raw))), chunk("IEND", new Uint8Array())];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return Buffer.from(out);
}
/** One picture per colour of a small brand palette, and another set for the pictures made again. */
const GROUNDS = [[111, 199, 201], [240, 126, 116], [246, 222, 214], [143, 191, 106], [98, 178, 190], [233, 172, 160], [120, 196, 188], [250, 236, 224], [232, 112, 104], [150, 205, 210], [244, 200, 190], [170, 210, 150]];
const PICTURES = GROUNDS.map((c) => png(432, 540, c));
const REMADE = png(432, 540, [70, 120, 200]);
const GRID_PICTURE = png(540, 540, [200, 220, 205]);
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 80"><rect width="200" height="80" rx="12" fill="#0a7bd6"/><circle cx="40" cy="40" r="22" fill="#fff"/></svg>';

const NOW = Date.now();
const PLANNED = NOW - 60_000;
let ROLE = "member";
const user = () => ({ id: "u1", email: "smoke@example.test", name: ROLE === "admin" ? "Owner" : "Member", role: ROLE });
const CLIENT = { id: "c1", slug: "habibah", name: "Habibah", logo: true, badge: false, colors: [{ name: "Mint", hex: "#6fc7c9" }, { name: "Coral", hex: "#f07e74" }, { name: "Cream", hex: "#f6ded6" }], fonts: { headline: "Tajawal" }, tone: "Warm", dos: "", donts: "", style: "", gridRhythm: "", language: "ar", status: "active", position: 0, batches: 1, updated: NOW, overlay: null, fontFiles: [], places: [] };
const CLIENT2 = { ...CLIENT, id: "c2", slug: "abu-saleh", name: "Abu Saleh", logo: false, position: 1 };
const SOURCE = { id: "s1", name: "pistachio.jpg", mime: "image/jpeg", size: 1000, role: "lead", kind: "product", created: NOW };
const baseConfig = (month) => ({ mode: "post", input: "model", prompt: "", ratio: "4:5", size: "2K", count: 1, backdrop: "", market: "auto", skill: "editorial", economy: false, output: "jpg", outputQuality: 90, outputSize: "fit", colors: "", modelDescription: "", center: true, client: "c1", month, postCount: 12, format: "4:5", model: "nano-banana-pro", plan: [] });

const TITLES = ["Iced coffee, torn paper", "Berry cups on the court", "Fridge door, one cup", "Matcha and vinyl", "Coffee on a cap", "The lucky machine", "Warm hands", "Caramel pour", "Cheers, four cups", "Mint lemonade", "Date cake", "Friday offer"];
const HEADLINES = ["قهوتك علينا", "طعم الصيف", "باردة ومنعشة", "ماتشا على كيفك", "صباحك أحلى", "جرّب حظك", "دفا الشتا", "كراميل وبس", "مع الصحاب أحلى", "ليمون ونعنع", "كيكة التمر", "عرض الجمعة"];
const planOf = (n, tiled = false) =>
  Array.from({ length: n }, (_, i) => ({ index: i + 1, type: i === n - 1 ? "offer" : "product", title: TITLES[i % TITLES.length], brief: "The cup on a coloured ground, soft daylight.", caption: "صباحك أحلى مع حبيبة. اطلبها هلأ.", hashtags: "#حبيبة", product: "pistachio", headline: HEADLINES[i % HEADLINES.length], date: `2026-12-${String(2 + i * 2).padStart(2, "0")}`, ideaAt: PLANNED, ...(tiled ? { tile: `Tile ${i + 1}: a cup` } : {}) }));

/** The mocked months, by batch id: their saved state, their tasks and what is in flight. */
const months = new Map();
let seq = 0;
function newMonth(config) {
  const id = `b${++seq}`;
  months.set(id, { id, config: { ...config, plan: config.plan ?? [] }, tasks: [], draft: null });
  return id;
}
const qa = (flags = []) => JSON.stringify({ automated: true, flags, notes: "", found: true, count: 1, box: [], productConcern: false, centered: true, faces: [] });
/** Pictures arrive one by one: each a second after the one before. */
const STEP_MS = 1000;
function advance(m) {
  const now = Date.now();
  for (const t of m.tasks) {
    if (t.status === "ready" || now < t.readyAt) continue;
    t.status = "ready";
    t.output = `u1/${m.id}/output/${t.id}/v${t.version}.png`;
    t.made_for = now;
  }
}
const running = (m) => m.tasks.some((t) => t.status !== "ready");
const batchOf = (m) => ({ id: m.id, name: `Habibah · ${m.config.month}`, config: JSON.stringify(m.config), client: "c1", month: m.config.month, theme: null, state: running(m) ? "running" : "idle", last_error: null, created: NOW, updated: NOW });
const taskOf = (t) => ({ id: t.id, source: "s1", card: t.post, status: t.status, output: t.output, qa: t.output ? qa(t.flags) : null, error: null, prompt: "", attempts: 1, request_id: null, brief: null, cost: 0.04, updated: NOW, post: t.post, made_for: t.made_for ?? null });
const payload = (m) => {
  advance(m);
  return { batch: batchOf(m), sources: [SOURCE], tasks: m.tasks.map(taskOf) };
};

/** Every call the page made to the mocked studio, in order. */
const calls = [];
const called = (path, method = "POST") => calls.filter((c) => c.path === path && c.method === method);
/** Switches of the run. */
const flags = { wrong404: false, draftMs: 2600, gridMs: 1800 };
const GRID_STYLE = { id: "g1", kind: "food", category: "grid", created: NOW - 5 * 86_400_000, title: "Marble mornings", tags: "", position: 0, updated: 7, score: 8, w: 1080, h: 1080, tiles: 12 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".json": "application/json", ".ico": "image/x-icon" };

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

async function startStatic() {
  const server = createServer(async (req, res) => {
    const u = new URL(req.url ?? "/", "http://x");
    const path = decodeURIComponent(u.pathname);
    const json = (body, status = 200) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (path.startsWith("/api/")) {
      const method = req.method ?? "GET";
      const raw = method === "GET" ? Buffer.alloc(0) : await readBody(req);
      let body = {};
      const isForm = (req.headers["content-type"] ?? "").startsWith("multipart/");
      if (!isForm && raw.length) {
        try {
          body = JSON.parse(raw.toString("utf8"));
        } catch {
          body = {};
        }
      } else if (isForm) {
        const text = raw.toString("utf8");
        body = { batch: /name="batch"\r\n\r\n([^\r]+)/.exec(text)?.[1] ?? "", brief: /name="brief"\r\n\r\n([\s\S]*?)\r\n--/.exec(text)?.[1] ?? "", only: /name="only"\r\n\r\n1/.test(text) };
      }
      if (method !== "GET" || /\/posts\/drafts$/.test(path)) calls.push({ method, path, body, at: Date.now() });
      const m = months.get(body.batch ?? u.searchParams.get("batch") ?? "");

      if (path === "/api/studio/file") {
        const id = u.searchParams.get("id") ?? "";
        const version = u.searchParams.get("v") ?? "";
        const n = Number(/t(\d+)$/.exec(id)?.[1] ?? 1);
        await sleep(60);
        res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
        res.end(/^v[2-9]/.test(version) ? REMADE : PICTURES[(n - 1) % PICTURES.length]);
        return;
      }
      if (/^\/api\/studio\/clients\/[^/]+\/logo$/.test(path)) {
        res.writeHead(200, { "content-type": "image/svg+xml", "cache-control": "no-store" });
        res.end(LOGO);
        return;
      }
      if (/^\/api\/studio\/styles\/[^/]+\/image$/.test(path)) {
        res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
        res.end(GRID_PICTURE);
        return;
      }
      if (path === "/api/studio/posts/captions.csv") {
        res.writeHead(200, { "content-type": "text/csv; charset=utf-8" });
        res.end("post,title,caption\n1,Post 1,caption\n");
        return;
      }
      // The month itself.
      if (path === "/api/studio/batch" && method === "POST") return json({ id: newMonth(body.config) });
      if (path === "/api/studio/batch" || path === "/api/studio/tick") return m ? json(payload(m)) : json({ error: "No such month." }, 404);
      // Ideas first: the request is researched and one concept proposed; nothing of the month changes.
      if (path === "/api/studio/posts/research" && m) {
        await sleep(900);
        const ideas = Array.from({ length: body.count }, (_, i) => ({ n: i + 1, product: `Drink ${i + 1}`, mechanic: i % 2 ? "Macro" : "Melt puddle", idea: `The drink ${i + 1} stands in a glossy puddle of its own syrup on one flat colour.`, say: `Idea ${i + 1}: the drink in its own puddle`, headline: `Line ${i + 1}`, background: i % 2 ? "red" : "turquoise", ref: i === 0 ? 1 : 0 }));
        const turnedDown = (body.avoid ?? []).length;
        return json({
          ok: true,
          proposal: { at: Date.now(), request: body.brief, concept: turnedDown ? "Second concept" : "Warmth comes out of the cup", line: "Every post is one trick the drink itself plays.", look: "Turquoise and red, tile by tile.", ideas, refs: [{ n: 1, source: "higgsfield", title: "Paint Puddle", image: "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==", link: "https://higgsfield.ai/marketing-studio" }], read: { pinterest: 0, behance: 0, higgsfield: 1 }, notes: [] },
        });
      }
      // Planning: a brief read into a draft, the draft applied; or the month planned from a grid.
      if (path === "/api/studio/posts/campaign/draft" && m) {
        await sleep(flags.draftMs);
        const n = Number(/(\d+) posts?/.exec(body.brief)?.[1] ?? 9);
        m.draft = { id: `d-${m.id}`, batch: m.id, kind: "campaign", mode: "replace", posts: planOf(n), summary: "Summer drinks, one offer.", diff: { mode: "replace", added: [], changed: [], untouched: [], removed: [], olderIdea: [], after: { posts: n, designs: n, pictures: n, tiles: 0 } }, status: "draft", created: Date.now() };
        return json({ ok: true, draft: m.draft });
      }
      if (path === "/api/studio/posts/drafts" && method === "GET") return json({ ok: true, draft: m?.draft?.status === "draft" ? m.draft : null });
      const apply = /^\/api\/studio\/posts\/drafts\/([^/]+)\/apply$/.exec(path);
      if (apply) {
        const month = [...months.values()].find((x) => x.draft?.id === apply[1]);
        if (!month || month.draft.status !== "draft") return json({ error: "This draft was already applied." }, 409);
        month.draft.status = "applied";
        month.config.plan = month.draft.posts;
        month.config.plannedAt = PLANNED;
        month.config.postCount = month.draft.posts.length;
        return json({ ok: true, added: month.draft.posts.length });
      }
      if (path === "/api/studio/posts/grid-ideas" && m) {
        await sleep(flags.gridMs);
        m.config.gridRef = body.ref;
        m.config.plan = planOf(body.count ?? 9, true);
        m.config.plannedAt = PLANNED;
        m.config.gridAt = PLANNED;
        return json({ ok: true, plan: m.config.plan });
      }
      if (path === "/api/studio/posts/products/fill") return json({ ok: true, filled: [] });
      if (path === "/api/studio/posts/shots") return json({ ok: true, plan: m?.config.plan ?? [] });
      // Making: the posts asked for (or every post without a picture) go into the engine and come back one by one.
      if (path === "/api/studio/posts/generate" && m) {
        const want = body.indexes ?? m.config.plan.filter((p) => !m.tasks.some((t) => t.post === p.index)).map((p) => p.index);
        let k = 0;
        for (const index of want) {
          let t = m.tasks.find((x) => x.post === index);
          if (!t) {
            t = { id: `${m.id}-t${index}`, post: index, status: "queued", output: null, version: 0, flags: [] };
            m.tasks.push(t);
          }
          t.status = "queued";
          t.version += 1;
          t.readyAt = Date.now() + ++k * STEP_MS;
        }
        return json({ ok: true, planned: want.length, paid: want.length });
      }
      // One picture changed in words: the task goes back into the engine and returns with a new picture.
      if (path === "/api/studio/revise" && m) {
        const t = m.tasks.find((x) => x.id === body.id);
        if (!t?.output) return json({ error: "This image cannot be revised right now." }, 409);
        t.status = "queued";
        t.version += 1;
        t.readyAt = Date.now() + 1200;
        t.flags = [];
        return json(payload(m));
      }
      if (path === "/api/studio/posts/wrong") {
        if (flags.wrong404) return json({ error: "Not found" }, 404);
        return json({ ok: true, edit: "SERVER EDIT: stand every cup upright on the table; nothing lies down or spills.", learned: true, rule: "Cups stand upright, never lying or spilled." });
      }
      if (path === "/api/studio/posts/plan" && method === "PUT" && m) {
        for (const p of body.plan ?? []) if ((body.only ?? []).includes(p.index)) m.config.plan = m.config.plan.map((x) => (x.index === p.index ? p : x));
        return json({ ok: true, plan: m.config.plan });
      }
      if (path === "/api/studio/posts/chat" && m) return json({ ok: true, kind: "ideas", reply: "Post 5 is warmer now: a wooden table and morning light.", changed: [5], removed: 0, make: [5] });
      if (path === "/api/studio/posts/reorder") return json({ ok: true, index: 4, order: m?.config.plan.map((p) => p.index) ?? [] });
      if (path === "/api/studio/posts/captions") return json({ ok: true, plan: m?.config.plan ?? [], failed: [] });
      if (path === "/api/studio/posts/faces") return json({ ok: true, filled: 0 });
      if (path === "/api/studio/posts/share") return json({ ok: true, url: `${base}/share/abc` });
      if (path === "/api/studio/styles") return json({ styles: [GRID_STYLE], total: 1, page: 1, pages: 1, counts: {} });
      if (path === "/api/studio/styles/g1/grid") return json({ read: false, tiles: 12, kinds: [], textTiles: 0, layout: "", world: "" });

      const access = { admin: ROLE === "admin", enabled: true, reason: "" };
      const MOCK = {
        "/api/auth/me": { user: user(), registrationOpen: false },
        "/api/studio/state": { user: user(), batches: [...months.values()].map(batchOf), trash: [], spend: [], spendThreshold: 20, clients: [CLIENT, CLIENT2], engine: { model: "nano-banana-pro", configured: true, source: "stored", openai: "none", google: "stored", fal: "none", review: false, vertex: null }, preview: false, pricesHidden: ROLE !== "admin", workflowV2: true },
        "/api/studio/engine/models": { models: [{ slug: "nano-banana-pro", name: "Nano Banana Pro", enabled: true }] },
        "/api/team/bootstrap": { me: { id: "u1", name: user().name, role: ROLE }, users: [], channels: [], unread: 0, tasksOpen: 0, cursor: NOW },
        "/api/team/sync": { cursor: NOW, messages: [], notifications: [], channels: [], unread: 0, tasksOpen: 0 },
        "/api/team/notifications": { notifications: [] },
        "/api/studio/styles/pending": { n: 0 },
        "/api/studio/styles/start-pictures": { brief: [], refs: [], style: null, grid: null },
        "/api/studio/lessons/pending": { n: 0 },
        "/api/studio/posts/themes": { themes: [] },
        "/api/studio/posts/takes": { takes: [] },
        "/api/studio/posts/versions": { versions: [] },
        "/api/studio/posts/plan-preview": { posts: [], planned: 0, paid: 0, blocked: [], notes: [], issues: [], estimate: { model: "nano-banana-pro", size: "2K", perImage: 0.13, total: 0, maximum: 0, known: true, retakes: 0 }, spend: { approved: 0, reserved: 0, remaining: 20 } },
        "/api/studio/posts/test-grid": { grid: null },
        "/api/studio/posts/removed": { removed: [] },
        "/api/studio/media/clip": { ok: true, clip: null },
        "/api/studio/posts/video/summary": { posts: {} },
        "/api/studio/posts/video/list": { videos: [], engines: [], prices: {}, admin: ROLE === "admin", access, billing: "credits" },
        "/api/studio/profiles/c1": { profile: null },
        "/api/studio/profile/c1": { profile: null },
        "/api/studio/memory": { rules: [], lessons: [], notes: [], preferences: [] },
        "/api/studio/photolab/status": { connected: false, provider: "demo", reason: "No key", prices: {}, approximate: true, access },
        "/api/studio/freepik/status": { connected: false, demo: true, reason: "No key", admin: ROLE === "admin", access: "admin", plan: "unknown", planLabel: "", downloadEstimate: null, entitlements: {}, mcp: { connected: false, url: "" }, switch: { enabled: true, reason: "" } },
        "/api/studio/ambassadors": { ambassadors: [] },
        "/api/studio/publish/status": { connected: false },
        "/api/studio/publish": { publications: [] },
        "/api/studio/ocr/status": { connected: false, provider: "none", reason: "Not connected" },
      };
      if (path.endsWith("/references")) return json({ references: [] });
      return json(MOCK[path] ?? (path.includes("/list") || path.endsWith("s") ? [] : {}));
    }
    let file = normalize(join(dist, path));
    if (!file.startsWith(dist)) file = join(dist, "index.html");
    try {
      const s = await stat(file);
      if (s.isDirectory()) file = join(file, "index.html");
      await stat(file);
    } catch {
      file = join(dist, "index.html");
    }
    const data = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(data);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

const served = await startStatic();
const base = served.url;
const browser = await chromium.launch({ executablePath, headless: true });
const errors = [];
const outside = [];
const ALLOWED = [base, "data:", "blob:", "https://fonts.googleapis.com/", "https://fonts.gstatic.com/"];
const result = {};

/** What the old workflow called its screens: none of it may be anywhere in a member's page. */
const OLD_SCREENS = ["Direction", "The plan, before anything is made", "Format and engine", "Classic journey"];
/** Technical words a member is never shown (the list of scripts/member-smoke.mjs, and the engine's name). */
const TECHNICAL = ["Read the scenes before paying", "Write the shots", "Make the test grid", "Exact product", "Analyse the pins", "Make one test picture", "What will guide this picture", "Image engine", "Posts per month", "Nano Banana", "nano-banana", "preflight"];

async function newPage(viewport = { width: 1440, height: 900 }, theme = "light") {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  const page = await context.newPage();
  const say = (m) => errors.push(`[${ROLE}] ${m}`);
  page.on("pageerror", (e) => say(`page error: ${String(e)}`));
  page.on("console", (m) => m.type() === "error" && !/favicon|404|Failed to load resource/i.test(m.text()) && say(`console error: ${m.text()}`));
  page.on("request", (r) => {
    const u = r.url();
    if (!ALLOWED.some((a) => u.startsWith(a))) outside.push(u);
  });
  await page.addInitScript((mode) => {
    try {
      localStorage.setItem("lsm-client", "c1");
      localStorage.setItem("mfs-theme", mode);
      localStorage.setItem("mfs-theme-light-once", "1");
    } catch {
      /* storage blocked */
    }
    // A confirmation dialog, whenever one is drawn, is counted (the count outlives a reload).
    new MutationObserver(() => {
      if (document.querySelector(".confirm-backdrop")) sessionStorage.setItem("smoke-confirms", String(Number(sessionStorage.getItem("smoke-confirms") ?? 0) + 1));
    }).observe(document, { childList: true, subtree: true });
  }, theme);
  return { context, page };
}
const shot = (page, name) => page.screenshot({ path: join(outDir, `${name}.png`) });
const open = async (page, month) => {
  await page.goto(`${base}/?client=c1&month=${month}`, { waitUntil: "networkidle" });
  await page.locator(".month-screen").waitFor({ state: "visible", timeout: 20000 });
};
const confirms = (page) => page.evaluate(() => Number(sessionStorage.getItem("smoke-confirms") ?? 0));
const tiles = (page, selector = "") => page.locator(`.m-grid .m-tile${selector}`);
const status = async (page) => ((await page.locator(".m-status").innerText().catch(() => "")) ?? "").replace(/\s+/g, " ").trim();
/** The page's whole markup and its visible text, checked for words a member must not meet. */
async function checkWords(page, where) {
  const html = await page.content();
  const text = await page.locator("body").innerText();
  for (const w of OLD_SCREENS) if (html.includes(w) || text.includes(w)) errors.push(`A member's page holds "${w}" (${where}).`);
  for (const w of TECHNICAL) if (html.includes(w)) errors.push(`A member's page holds the technical "${w}" (${where}).`);
}
/** The file names of a ZIP, from its central directory. */
function zipNames(zip) {
  const names = [];
  for (let i = 0; i + 46 < zip.length; i++) {
    if (zip.readUInt32LE(i) !== 0x02014b50) continue;
    const n = zip.readUInt16LE(i + 28);
    names.push(zip.subarray(i + 46, i + 46 + n).toString("utf8"));
  }
  return names;
}

/* ───────────── As a member ───────────── */
ROLE = "member";
try {
  const { context, page } = await newPage();

  // 1 · An empty month: the headline, nine empty tiles, the request box; nothing of the old workflow.
  await open(page, "2026-12");
  await page.locator(".m-hello h1.on").waitFor({ state: "visible", timeout: 10000 });
  await page.waitForTimeout(1500);
  result.headline = ((await page.locator(".m-hello h1").innerText()) ?? "").replace(/\s+/g, " ").trim();
  result.emptyTiles = await tiles(page, ".empty").count();
  result.requestBox = await page.locator(".m-ask textarea").count();
  result.suggestions = (await page.locator(".m-suggest .m-chip").allInnerTexts()).map((t) => t.trim());
  result.known = ((await page.locator(".m-known").innerText()) ?? "").trim();
  result.sidebar = await page.locator("aside.sidebar").count();
  if (result.headline !== "What does Habibah need in December?") errors.push(`The empty month's headline reads "${result.headline}".`);
  if (result.emptyTiles !== 9) errors.push(`The empty month shows ${result.emptyTiles} empty tiles, not 9.`);
  if (result.requestBox !== 1) errors.push("The empty month has no request box.");
  if (result.suggestions.length !== 3) errors.push(`The empty month offers ${result.suggestions.length} suggestions, not 3.`);
  if (result.sidebar) errors.push("The left rail is drawn on the Month screen.");
  if (!/logo/.test(result.known) || !/3 brand colours/.test(result.known)) errors.push(`The line of what is already known reads "${result.known}".`);
  result.exportClosed = { disabled: await page.locator('.m-btn[data-action="export"]').isDisabled(), title: await page.locator('.m-btn[data-action="export"]').getAttribute("title") };
  if (!result.exportClosed.disabled || !/no pictures/i.test(result.exportClosed.title ?? "")) errors.push("Export is open, or closed without a reason, on a month with no pictures.");
  await checkWords(page, "the empty month");
  await shot(page, "1-empty");

  // A suggestion fills the box; what is typed is kept across a reload, per month.
  await page.locator(".m-suggest .m-chip").nth(1).click();
  result.suggested = await page.locator(".m-ask textarea").inputValue();
  if (result.suggested !== "12 posts: products and one offer") errors.push(`The suggestion put "${result.suggested}" in the box.`);
  await page.locator(".m-ask textarea").fill("9 posts for December: summer drinks, one offer");
  await page.reload({ waitUntil: "networkidle" });
  result.keptAfterReload = await page.locator(".m-ask textarea").inputValue();
  if (result.keptAfterReload !== "9 posts for December: summer drinks, one offer") errors.push(`After a reload the box holds "${result.keptAfterReload}", not what was typed.`);

  // 2 · Enter: the request is researched and one idea is proposed; nothing is planned or made before it is accepted.
  await page.locator(".m-ask textarea").press("Enter");
  await page.locator(".m-status.on", { hasText: /Looking at Pinterest, Behance and Higgsfield for ideas… \d+s/ }).waitFor({ state: "visible", timeout: 10000 });
  await page.locator(".m-proposal h2").waitFor({ state: "visible", timeout: 10000 });
  result.proposal = { concept: await page.locator(".m-proposal h2").innerText(), ideas: await page.locator(".m-ideas li").count(), read: await page.locator(".m-proposal .m-eyebrow").innerText(), box: await page.locator(".m-ask textarea").inputValue(), draftsBefore: called("/api/studio/posts/campaign/draft").length, madeBefore: called("/api/studio/posts/generate").length };
  if (result.proposal.concept !== "Warmth comes out of the cup" || result.proposal.ideas !== 9) errors.push(`The proposal shows "${result.proposal.concept}" with ${result.proposal.ideas} ideas, not the concept and its 9 ideas.`);
  if (!/1 Higgsfield template/.test(result.proposal.read)) errors.push(`The proposal does not say what was read: "${result.proposal.read}".`);
  if (result.proposal.draftsBefore || result.proposal.madeBefore) errors.push("Something was planned or made before the idea was accepted.");
  if (result.proposal.box) errors.push(`The request is still in the box under its proposal: "${result.proposal.box}".`);
  await shot(page, "2-proposal");
  // A reload keeps the proposal; "Other ideas" asks for another concept and names the ones turned down.
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".m-proposal h2").waitFor({ state: "visible", timeout: 10000 }).catch(() => errors.push("After a reload the proposal is gone."));
  await page.locator('[data-action="other-ideas"]').click();
  await page.locator(".m-proposal h2", { hasText: "Second concept" }).waitFor({ state: "visible", timeout: 10000 }).catch(() => errors.push("“Other ideas” did not bring another concept."));
  result.otherIdeas = { calls: called("/api/studio/posts/research").length, avoid: (called("/api/studio/posts/research")[1]?.body.avoid ?? []).length };
  if (result.otherIdeas.calls !== 2 || result.otherIdeas.avoid !== 9) errors.push(`“Other ideas” sent ${result.otherIdeas.calls} research calls and named ${result.otherIdeas.avoid} ideas to avoid.`);
  // Accepted: planned, then made, with no confirmation and no screen in between.
  await page.locator('[data-action="accept-idea"]').click();
  await page.locator(".m-status.on", { hasText: /Writing 9 ideas… \d+s/ }).waitFor({ state: "visible", timeout: 10000 });
  await page.waitForTimeout(1300);
  result.planningStatus = await status(page);
  result.planningTiles = await tiles(page, ".empty").count();
  result.planningPulse = await page.locator(".m-grid.planning").count();
  if (!result.planningPulse) errors.push("The tiles do not move while the month is planned.");
  await shot(page, "2-planning");
  // The plan exists: every tile shows its title and headline as text.
  await tiles(page, ".text").first().waitFor({ state: "visible", timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll(".m-grid .m-tile[data-post]").length === 9, null, { timeout: 10000 });
  result.titlesShown = (await page.locator(".m-grid .m-tile .m-tile-words b").allInnerTexts()).length;
  result.firstTitles = (await page.locator(".m-grid .m-tile .m-tile-words b").allInnerTexts()).slice(0, 3);
  if (result.titlesShown !== 9) errors.push(`${result.titlesShown} tiles show a title after planning, not 9.`);
  // The pictures arrive one by one.
  await page.waitForFunction(() => document.querySelectorAll(".m-grid .m-tile.made").length >= 2 && document.querySelectorAll(".m-grid .m-tile.made").length < 9, null, { timeout: 30000 });
  result.makingStatus = await status(page);
  result.madeMidway = await tiles(page, ".made").count();
  if (!/Making pictures: \d of 9/.test(result.makingStatus)) errors.push(`While the pictures are made the status reads "${result.makingStatus}".`);
  await page.waitForTimeout(700);
  await shot(page, "3-filling");
  // A finished tile opens while the others are still being made.
  await tiles(page, ".made").first().click();
  result.panelWhileMaking = await page.locator(".m-panel").count();
  if (!result.panelWhileMaking) errors.push("A finished tile does not open while the others are being made.");
  await page.keyboard.press("Escape");
  await page.locator(".m-panel").waitFor({ state: "detached", timeout: 5000 }).catch(() => errors.push("Esc does not close the panel."));

  // 7 · A reload in the middle: the month's live state is still there.
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator(".m-grid .m-tile[data-post]").first().waitFor({ state: "visible", timeout: 20000 });
  await page.locator(".m-status.on", { hasText: /Making pictures/ }).waitFor({ state: "visible", timeout: 10000 }).catch(() => errors.push("After a reload in the middle the status no longer says the pictures are being made."));
  result.afterReload = { status: await status(page), tiles: await tiles(page, "[data-post]").count(), made: await tiles(page, ".made").count() };
  if (result.afterReload.tiles !== 9) errors.push(`After a reload in the middle the grid shows ${result.afterReload.tiles} posts, not 9.`);
  await page.waitForFunction(() => document.querySelectorAll(".m-grid .m-tile.made").length === 9, null, { timeout: 40000 });
  await page.waitForFunction(() => document.querySelectorAll(".m-grid .m-tile-pic.in").length === 9, null, { timeout: 20000 });
  result.planningCalls = { draft: called("/api/studio/posts/campaign/draft").length, apply: calls.filter((c) => /\/drafts\/[^/]+\/apply$/.test(c.path)).length, scenes: called("/api/studio/posts/shots").length, generate: called("/api/studio/posts/generate").length };
  result.brief = called("/api/studio/posts/campaign/draft")[0]?.body.brief ?? "";
  result.confirmsAfterMaking = await confirms(page);
  const order = calls.filter((c) => /campaign\/draft$|\/apply$|posts\/generate$/.test(c.path)).map((c) => c.path.split("/").pop());
  if (order.join(",") !== "draft,apply,generate") errors.push(`The request was not planned and then made in one go (calls: ${order.join(", ")}).`);
  if (!/^9 posts for December: summer drinks, one offer/.test(result.brief) || !/For Habibah, December 2026\./.test(result.brief)) errors.push(`The planner was sent "${result.brief}".`);
  if (!/ACCEPTED IDEAS/.test(result.brief) || !/CONCEPT: Second concept/.test(result.brief) || !/POST 9\. Product: Drink 9\./.test(result.brief)) errors.push("The planner was not sent the accepted ideas.");
  if (await page.locator(".m-proposal").count()) errors.push("The proposal is still on the screen after its month was planned.");
  if (!called("/api/studio/posts/campaign/draft")[0]?.body.only) errors.push("The request did not ask for the month to be these posts alone.");
  if (called("/api/studio/posts/generate")[0]?.body.indexes) errors.push("The first Make named posts instead of making the month.");
  if (result.confirmsAfterMaking) errors.push(`A confirmation dialog was shown ${result.confirmsAfterMaking} time(s) before the pictures of a 9-post month.`);
  if (await page.locator(".journey.flow").count()) errors.push("The old workflow opened by itself.");

  // The client's answers and one fault from the check, as the month looks a week later.
  const month1 = months.get("b1");
  month1.config.approvals = Object.fromEntries([1, 2, 3, 4, 6, 7, 9].map((i) => [String(i), { status: "approved", by: "Rana", at: NOW }]));
  month1.config.approvals["5"] = { status: "changes", note: "بدنا الكاسة أكبر شوي واللون أهدى", by: "Rana", at: NOW };
  month1.tasks.find((t) => t.post === 8).flags = [{ kind: "physics", text: "The cup is lying on its side." }];
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelectorAll(".m-grid .m-tile-pic.in").length === 9, null, { timeout: 20000 });
  result.count = ((await page.locator(".m-count").innerText()) ?? "").trim();
  result.marks = { fix: await page.locator(".m-grid .m-mark.fix").count(), ok: await page.locator(".m-grid .m-mark.ok").count() };
  result.feedOrder = await page.locator(".m-grid .m-tile").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-post"))));
  if (result.count !== "9 posts · 7 approved · 1 comment") errors.push(`The count line reads "${result.count}".`);
  if (result.marks.fix !== 2 || result.marks.ok !== 7) errors.push(`The grid shows ${result.marks.fix} "!" and ${result.marks.ok} "✓", not 2 and 7.`);
  if (result.feedOrder.join(",") !== "9,8,7,6,5,4,3,2,1") errors.push(`The grid is not in feed order (newest first): ${result.feedOrder.join(",")}.`);
  // Three columns, three rows in sight, never taller than the window.
  // The tiles rise in one after the other: their places are read from the layout, and the picture is taken once they rest.
  await page.waitForTimeout(1000);
  result.gridBox = await page.evaluate(() => {
    const tiles = [...document.querySelectorAll(".m-grid .m-tile")];
    const t = tiles.map((e) => e.getBoundingClientRect());
    const ask = document.querySelector(".m-ask").getBoundingClientRect();
    return { columns: new Set(tiles.map((e) => e.offsetLeft)).size, rows: new Set(tiles.map((e) => e.offsetTop)).size, ratio: +(tiles[0].offsetWidth / tiles[0].offsetHeight).toFixed(2), lastBottom: Math.round(Math.max(...t.map((r) => r.bottom))), askTop: Math.round(ask.top), sideways: document.documentElement.scrollWidth > window.innerWidth };
  });
  if (result.gridBox.columns !== 3 || result.gridBox.rows !== 3) errors.push(`The grid is ${result.gridBox.columns} columns by ${result.gridBox.rows} rows, not 3 by 3.`);
  if (result.gridBox.ratio !== 0.8) errors.push(`A tile's shape is ${result.gridBox.ratio}, not 4:5.`);
  if (result.gridBox.lastBottom > result.gridBox.askTop) errors.push("The third row of tiles runs under the request box at 1440×900.");
  result.wordsDrawn = await page.evaluate(() => [...document.querySelectorAll(".m-grid .m-tile-pic img")].filter((i) => i.complete && i.naturalWidth > 0 && i.src.startsWith("data:image/")).length);
  if (result.wordsDrawn !== 9) errors.push(`${result.wordsDrawn} of the 9 tiles show their picture with its words drawn on.`);
  await checkWords(page, "the full month");
  await shot(page, "4-full");

  // 3 · A tile opens its panel beside the grid.
  const gridLeftBefore = await page.locator(".m-grid").evaluate((e) => e.getBoundingClientRect().left);
  await page.locator('.m-grid .m-tile[data-post="5"]').click();
  const panel = page.locator(".m-panel");
  await panel.waitFor({ state: "visible", timeout: 5000 });
  await page.waitForTimeout(700);
  result.panel = {
    title: ((await panel.locator("h2").innerText()) ?? "").trim(),
    comment: ((await panel.locator(".m-comment").first().innerText()) ?? "").replace(/\s+/g, " ").trim(),
    chips: (await panel.locator(".m-wrong-chips .m-chip").allInnerTexts()).map((t) => t.trim()),
    headline: await panel.locator("#m-headline").inputValue(),
    caption: await panel.locator("#m-caption").inputValue(),
    buttons: (await panel.locator(".m-row .m-btn").allInnerTexts()).map((t) => t.trim()),
    more: await panel.getByRole("button", { name: "More tools" }).count(),
    gridShifted: (await page.locator(".m-grid").evaluate((e) => e.getBoundingClientRect().left)) < gridLeftBefore,
    covered: await page.evaluate(() => document.querySelector(".m-panel").getBoundingClientRect().left < Math.max(...[...document.querySelectorAll(".m-grid .m-tile")].map((e) => e.getBoundingClientRect().right))),
  };
  if (!/^Post 5 · /.test(result.panel.title)) errors.push(`The panel's title reads "${result.panel.title}".`);
  if (!result.panel.comment.includes("بدنا الكاسة أكبر")) errors.push("The panel does not show the client's comment.");
  if (result.panel.chips.join("|") !== "Lying or spilled|Looks unreal|Wrong product|Hands or faces|Text in the picture|Not our colours") errors.push(`The "What's wrong?" chips read ${result.panel.chips.join(" | ")}.`);
  if (result.panel.buttons.join("|") !== "New version|Download") errors.push(`The panel's buttons read ${result.panel.buttons.join(" | ")}.`);
  if (!result.panel.more) errors.push('The panel has no "More tools".');
  if (!result.panel.gridShifted || result.panel.covered) errors.push("The panel covers the grid instead of moving it to the left.");
  await shot(page, "5-tile-open");

  // "Lying or spilled" on the post the check flagged: the server's instruction is used for the change.
  await page.locator('.m-grid .m-tile[data-post="8"]').click();
  await page.locator('.m-panel[data-post="8"]').waitFor({ state: "visible", timeout: 5000 });
  result.checkFound = ((await panel.locator(".m-comment").first().innerText().catch(() => "")) ?? "").replace(/\s+/g, " ").trim();
  if (!/The cup is lying on its side/.test(result.checkFound)) errors.push(`The panel of a flagged post reads "${result.checkFound}".`);
  await panel.locator('.m-chip[data-kind="physics"]').click();
  await panel.locator(".m-fix", { hasText: "Fixing… the current picture is kept" }).waitFor({ state: "visible", timeout: 10000 }).catch(() => errors.push('The panel does not say "Fixing… the current picture is kept".'));
  await shot(page, "6-fixing");
  await panel.locator(".m-fix", { hasText: "Changed." }).waitFor({ state: "visible", timeout: 20000 }).catch(() => errors.push("The panel never says the picture was changed."));
  result.wrong = { asked: called("/api/studio/posts/wrong").map((c) => c.body), revise: called("/api/studio/revise").map((c) => c.body), remembered: ((await panel.locator(".m-remember").innerText().catch(() => "")) ?? "").trim(), undo: await panel.getByRole("button", { name: "Undo" }).count() };
  if (result.wrong.asked.length !== 1 || result.wrong.asked[0].kind !== "physics" || result.wrong.asked[0].index !== 8 || result.wrong.asked[0].batch !== "b1") errors.push(`"Lying or spilled" asked ${JSON.stringify(result.wrong.asked)}.`);
  if (result.wrong.revise.length !== 1 || !/^SERVER EDIT/.test(result.wrong.revise[0]?.edit ?? "") || result.wrong.revise[0]?.id !== "b1-t8") errors.push(`The picture was not changed with the server's instruction: ${JSON.stringify(result.wrong.revise)}.`);
  if (result.wrong.remembered !== "Remembered for Habibah: Cups stand upright, never lying or spilled.") errors.push(`The remembered rule reads "${result.wrong.remembered}".`);
  if (!result.wrong.undo) errors.push("A changed picture offers no Undo.");
  // Undo brings the previous picture back through the versions route.
  await panel.getByRole("button", { name: "Undo" }).click();
  await page.waitForFunction(() => !document.querySelector(".m-fix"), null, { timeout: 10000 }).catch(() => undefined);
  result.undo = calls.filter((c) => c.path === "/api/studio/posts/versions/restore").map((c) => c.body);
  if (result.undo.length !== 1 || result.undo[0].index !== 8 || !/v1\.png$/.test(result.undo[0].key ?? "")) errors.push(`Undo asked ${JSON.stringify(result.undo)}.`);

  // The same with the route missing: the instruction written in the studio is used.
  flags.wrong404 = true;
  await panel.locator('.m-chip[data-kind="unreal"]').click();
  await panel.locator(".m-fix", { hasText: "Changed." }).waitFor({ state: "visible", timeout: 20000 }).catch(() => errors.push("With the wrong-route missing the picture was not changed."));
  const second = called("/api/studio/revise")[1]?.body;
  result.wrongWithout = { asked: called("/api/studio/posts/wrong").length, edit: second?.edit ?? "" };
  if (!/real photograph/.test(result.wrongWithout.edit)) errors.push(`With the wrong-route answering 404 the picture was changed with "${result.wrongWithout.edit}".`);
  flags.wrong404 = false;

  // "Change the picture" in words, sent with Enter (on the post the client commented on).
  await page.locator('.m-grid .m-tile[data-post="5"]').click();
  await page.locator('.m-panel[data-post="5"]').waitFor({ state: "visible", timeout: 5000 });
  await panel.locator("#m-change-5").fill("كاسة أكبر ولون أهدى");
  await panel.locator("#m-change-5").press("Enter");
  await page.waitForFunction(() => document.querySelector("#m-change-5")?.value === "", null, { timeout: 10000 }).catch(() => errors.push("The change typed in words was not sent."));
  result.changeInWords = called("/api/studio/revise")[2]?.body.edit ?? "";
  if (result.changeInWords !== "كاسة أكبر ولون أهدى") errors.push(`"Change the picture" sent "${result.changeInWords}".`);
  await panel.locator(".m-fix", { hasText: "Changed." }).waitFor({ state: "visible", timeout: 20000 }).catch(() => undefined);

  // 4 · The headline edited in place is saved through the plan route.
  await panel.locator("#m-headline").fill("قهوتك علينا اليوم");
  await panel.locator("#m-caption").click();
  await panel.locator(".m-field-state.ok").first().waitFor({ state: "visible", timeout: 10000 }).catch(() => errors.push('The headline field never says "Saved".'));
  const saved = called("/api/studio/posts/plan", "PUT")[0]?.body;
  result.headlineSave = { only: saved?.only, headline: saved?.plan?.find((p) => p.index === 5)?.headline };
  if (result.headlineSave.headline !== "قهوتك علينا اليوم" || (result.headlineSave.only ?? []).join(",") !== "5") errors.push(`The headline was saved as ${JSON.stringify(result.headlineSave)}.`);

  // 5 · Download: this one picture with its words, as a JPG.
  const [one] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), panel.getByRole("button", { name: "Download" }).click()]);
  const onePath = join(outDir, one.suggestedFilename());
  await one.saveAs(onePath);
  const jpg = await readFile(onePath);
  result.download = { file: one.suggestedFilename(), bytes: jpg.length, jpeg: jpg[0] === 0xff && jpg[1] === 0xd8 };
  if (result.download.file !== "habibah_2026-12_post05.jpg" || !result.download.jpeg) errors.push(`Download saved ${JSON.stringify(result.download)}.`);

  // "More tools" opens the full post editor that existed before.
  await panel.getByRole("button", { name: "More tools" }).click();
  await page.locator(".review-dialog", { hasText: "Post 5" }).waitFor({ state: "visible", timeout: 15000 }).catch(() => errors.push('"More tools" does not open the full editor on that post.'));
  result.moreTools = ((await page.locator(".review-dialog h2").first().textContent().catch(() => "")) ?? "").trim().slice(0, 40);
  await page.keyboard.press("Escape");
  await page.locator('[role="dialog"]').first().waitFor({ state: "detached", timeout: 10000 }).catch(() => undefined);
  await page.mouse.click(40, 500);
  await panel.waitFor({ state: "detached", timeout: 5000 }).catch(() => errors.push("A click on the empty area does not close the panel."));

  // A request on a month that has posts goes to the planner; its answer shows above the box.
  await page.locator(".m-ask textarea").fill("make post 5 warmer");
  const generatesBefore = called("/api/studio/posts/generate").length;
  await page.locator(".m-ask textarea").press("Enter");
  await page.locator(".m-answer").waitFor({ state: "visible", timeout: 10000 }).catch(() => errors.push("The planner's answer is not shown above the box."));
  await page.waitForTimeout(600);
  result.chat = { asked: called("/api/studio/posts/chat")[0]?.body, answer: ((await page.locator(".m-answer").innerText().catch(() => "")) ?? "").trim(), made: called("/api/studio/posts/generate").slice(generatesBefore).map((c) => c.body.indexes) };
  if (result.chat.asked?.message !== "make post 5 warmer") errors.push(`The planner was asked ${JSON.stringify(result.chat.asked)}.`);
  if (!/Post 5 is warmer now/.test(result.chat.answer)) errors.push(`The planner's answer reads "${result.chat.answer}".`);
  if (JSON.stringify(result.chat.made) !== "[[5]]") errors.push(`After the planner's change the pictures made were ${JSON.stringify(result.chat.made)}.`);
  await page.waitForFunction(() => document.querySelectorAll(".m-grid .m-tile.making").length === 0, null, { timeout: 20000 }).catch(() => undefined);
  await page.locator(".m-status.on", { hasText: /Making pictures/ }).waitFor({ state: "detached", timeout: 20000 }).catch(() => undefined);

  // 6 · Export: the month's ZIP, with its progress on the button.
  const button = page.locator('.m-btn[data-action="export"]');
  await button.evaluate((el) => {
    window.__labels = [];
    new MutationObserver(() => window.__labels.push((el.textContent || "").trim())).observe(el, { childList: true, subtree: true, characterData: true });
  });
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), button.click()]);
  const labels = await page.evaluate(() => window.__labels);
  const zipPath = join(outDir, download.suggestedFilename());
  await download.saveAs(zipPath);
  const names = zipNames(await readFile(zipPath));
  result.export = { file: download.suggestedFilename(), files: names.length, progress: [...new Set(labels)].slice(0, 8) };
  const posts = names.filter((n) => /\.jpg$/.test(n) && !n.startsWith("clean/")).length;
  const clean = names.filter((n) => n.startsWith("clean/")).length;
  if (result.export.file !== "habibah_2026-12.zip") errors.push(`Export saved "${result.export.file}".`);
  if (posts !== 9) errors.push(`The ZIP holds ${posts} posts with their words, not 9.`);
  if (clean !== 9) errors.push(`The ZIP holds ${clean} clean pictures, not 9.`);
  if (!names.some((n) => n.endsWith("captions.csv"))) errors.push("The ZIP has no captions.csv.");
  if (!result.export.progress.some((l) => /of 9|Packing/.test(l))) errors.push(`Export showed no progress on its button (saw: ${result.export.progress.join(" | ")}).`);
  await page.locator("[data-sonner-toast]", { hasText: "exported" }).first().waitFor({ state: "visible", timeout: 10000 }).catch(() => errors.push("No message said the export finished."));

  // A tile dragged onto another takes its place in the feed (the month's order is asked to change once).
  await page.locator('.m-grid .m-tile[data-post="2"]').dragTo(page.locator('.m-grid .m-tile[data-post="4"]'));
  await page.locator("[data-sonner-toast]", { hasText: "Post 2 is now post 4" }).first().waitFor({ state: "visible", timeout: 10000 }).catch(() => errors.push("Dragging a tile onto another did not move it."));
  result.drag = called("/api/studio/posts/reorder").map((c) => c.body);
  if (JSON.stringify(result.drag) !== JSON.stringify([{ batch: "b1", index: 2, before: 5 }])) errors.push(`The drag asked ${JSON.stringify(result.drag)}.`);

  // The menu's Feed PDF: the month as one PDF.
  await page.locator(".m-more .m-pill").click();
  const [pdf] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.locator(".m-more .m-pop-list button", { hasText: "Feed PDF" }).click()]);
  const pdfPath = join(outDir, pdf.suggestedFilename());
  await pdf.saveAs(pdfPath);
  result.feedPdf = { file: pdf.suggestedFilename(), pdf: (await readFile(pdfPath)).subarray(0, 5).toString("latin1") === "%PDF-" };
  if (result.feedPdf.file !== "habibah_2026-12_feed.pdf" || !result.feedPdf.pdf) errors.push(`Feed PDF saved ${JSON.stringify(result.feedPdf)}.`);

  // The menu: what is rarely needed; no way into the old workflow for a member.
  await page.locator("[data-sonner-toast]").first().waitFor({ state: "detached", timeout: 20000 }).catch(() => undefined);
  await page.locator(".m-more .m-pill").click();
  await page.waitForTimeout(500);
  result.memberMenu = (await page.locator(".m-more .m-pop-list button:visible").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  if (result.memberMenu.some((t) => /Advanced workflow|Admin|Approvals|Connection/.test(t))) errors.push(`A member's menu offers ${result.memberMenu.join(" | ")}.`);
  for (const want of ["Feed PDF", "Brand kit", "Team", "Sign out"]) if (!result.memberMenu.includes(want)) errors.push(`A member's menu lost "${want}".`);
  await shot(page, "7-menu-member");
  // The brand kit opens as a drawer, with nothing technical in it for a member.
  await page.locator(".m-more .m-pop-list button", { hasText: "Brand kit" }).click();
  await page.locator(".m-drawer .brand-panel").waitFor({ state: "visible", timeout: 10000 }).catch(() => errors.push("The brand kit does not open as a drawer."));
  await page.waitForTimeout(700);
  result.kitOutputSection = await page.locator('.m-drawer .bp-section[data-kit="output"]').count();
  if (result.kitOutputSection) errors.push("A member is shown the brand kit's Output section.");
  await checkWords(page, "the brand kit drawer");
  await shot(page, "8-brand-kit");
  await page.keyboard.press("Escape");
  await page.locator(".m-drawer").waitFor({ state: "detached", timeout: 5000 }).catch(() => errors.push("Esc does not close the brand kit."));
  // Another page of the studio offers the way back.
  await page.locator(".m-more .m-pill").click();
  await page.locator(".m-more .m-pop-list button", { hasText: "Months" }).click();
  await page.locator(".month-back").waitFor({ state: "visible", timeout: 10000 }).catch(() => errors.push("The Months page offers no way back to the Month screen."));
  result.backLabel = ((await page.locator(".month-back").innerText().catch(() => "")) ?? "").trim();
  await page.locator(".month-back").click();
  await page.locator(".month-screen").waitFor({ state: "visible", timeout: 10000 });
  result.memberOldScreens = { flow: await page.locator(".journey.flow").count(), board: await page.locator(".studio-board").count(), rail: await page.locator(".studio-rail").count() };
  if (result.memberOldScreens.flow || result.memberOldScreens.board || result.memberOldScreens.rail) errors.push(`A member's page holds the old screens: ${JSON.stringify(result.memberOldScreens)}.`);

  // 7 (again) · A reload while the month is still being planned: the plan is picked up, made once.
  await open(page, "2027-01");
  await page.locator(".m-hello h1.on").waitFor({ state: "visible", timeout: 10000 });
  await page.locator(".m-ask textarea").fill("6 posts: winter drinks");
  await page.locator(".m-ask textarea").press("Enter");
  await page.locator('[data-action="accept-idea"]').waitFor({ state: "visible", timeout: 10000 });
  await page.locator('[data-action="accept-idea"]').click();
  await page.locator(".m-status.on", { hasText: /Writing 6 ideas/ }).waitFor({ state: "visible", timeout: 10000 });
  await page.waitForTimeout(600);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator(".m-status.on", { hasText: /Writing 6 ideas… \d+s/ }).waitFor({ state: "visible", timeout: 15000 }).catch(() => errors.push("After a reload during planning the status no longer says the month is being written."));
  result.reloadWhilePlanning = { status: await status(page), box: await page.locator(".m-ask textarea").inputValue() };
  await page.waitForFunction(() => document.querySelectorAll(".m-grid .m-tile.made").length === 6, null, { timeout: 60000 }).catch(() => errors.push("A month whose planning was interrupted by a reload was never finished."));
  const b2 = [...months.values()].find((m) => m.config.month === "2027-01");
  result.reloadWhilePlanning.calls = { months: [...months.values()].filter((m) => m.config.month === "2027-01").length, apply: calls.filter((c) => c.path === `/api/studio/posts/drafts/d-${b2?.id}/apply`).length, generate: called("/api/studio/posts/generate").filter((c) => c.body.batch === b2?.id).length };
  if (result.reloadWhilePlanning.calls.months !== 1 || result.reloadWhilePlanning.calls.apply !== 1 || result.reloadWhilePlanning.calls.generate !== 1) errors.push(`After a reload during planning the month was created, applied and made ${JSON.stringify(result.reloadWhilePlanning.calls)} times, not once each.`);

  // A reference grid: picked from the existing library, the month takes the grid's own number of posts.
  await open(page, "2027-02");
  await page.locator(".m-ask .m-chip", { hasText: "Reference grid" }).click();
  await page.locator(".style-screen").waitFor({ state: "visible", timeout: 10000 });
  await page.locator(".style-screen .style-tile-image").first().click();
  await page.locator(".style-screen").getByRole("button", { name: /Follow this grid/ }).click();
  await page.locator(".m-ask .m-chip.on", { hasText: "Marble mornings" }).waitFor({ state: "visible", timeout: 10000 });
  await shot(page, "9-grid-attached");
  await page.locator(".m-ask textarea").press("Enter");
  await page.locator(".m-status.on", { hasText: /Reading the grid… \d+s/ }).waitFor({ state: "visible", timeout: 10000 }).catch(() => errors.push('With a reference grid the status never says "Reading the grid…".'));
  await page.waitForFunction(() => document.querySelectorAll(".m-grid .m-tile[data-post]").length === 12, null, { timeout: 20000 }).catch(() => errors.push("The month planned from a 12-tile grid does not show 12 posts."));
  const gridCall = called("/api/studio/posts/grid-ideas")[0]?.body;
  result.grid = { ref: gridCall?.ref, count: gridCall?.count, confirms: await confirms(page) };
  if (result.grid.ref !== "style:g1" || result.grid.count !== 12) errors.push(`The grid was followed with ${JSON.stringify(gridCall)}.`);
  await page.waitForFunction(() => document.querySelectorAll(".m-grid .m-tile.made").length >= 3, null, { timeout: 30000 }).catch(() => errors.push("A month of 12 posts was not made without asking."));
  if (result.grid.confirms) errors.push("A confirmation was shown for a month of 12 posts.");
  result.gridScroll = await page.evaluate(() => {
    const s = document.querySelector(".m-grid-scroll");
    return { scrolls: s.scrollHeight > s.clientHeight + 4, bottom: Math.round(s.getBoundingClientRect().bottom), askTop: Math.round(document.querySelector(".m-ask").getBoundingClientRect().top) };
  });
  if (!result.gridScroll.scrolls || result.gridScroll.bottom > result.gridScroll.askTop) errors.push(`With four rows the grid does not scroll inside its own area: ${JSON.stringify(result.gridScroll)}.`);
  await page.waitForFunction(() => document.querySelectorAll(".m-grid .m-tile.made").length === 12, null, { timeout: 40000 }).catch(() => undefined);
  await context.close();

  // The dark theme.
  const dark = await newPage({ width: 1440, height: 900 }, "dark");
  await open(dark.page, "2026-12");
  await dark.page.waitForFunction(() => document.querySelectorAll(".m-grid .m-tile-pic.in").length === 9, null, { timeout: 20000 });
  await dark.page.locator('.m-grid .m-tile[data-post="7"]').click();
  await dark.page.locator(".m-panel").waitFor({ state: "visible", timeout: 5000 });
  await dark.page.waitForTimeout(700);
  result.dark = await dark.page.evaluate(() => ({ ground: getComputedStyle(document.querySelector(".month-screen")).backgroundColor, ink: getComputedStyle(document.querySelector(".month-screen")).color }));
  if (result.dark.ground !== "rgb(0, 0, 0)") errors.push(`In the dark theme the ground is ${result.dark.ground}.`);
  await shot(dark.page, "10-dark");
  await open(dark.page, "2027-03");
  await dark.page.locator(".m-hello h1.on").waitFor({ state: "visible", timeout: 10000 });
  await dark.page.waitForTimeout(1500);
  await shot(dark.page, "11-dark-empty");
  await dark.context.close();

  // A phone: three columns still, the panel a sheet from the bottom, nothing scrolls sideways.
  const phone = await newPage({ width: 390, height: 844 });
  await open(phone.page, "2026-12");
  await phone.page.waitForFunction(() => document.querySelectorAll(".m-grid .m-tile-pic.in").length >= 6, null, { timeout: 20000 });
  await phone.page.waitForTimeout(600);
  await shot(phone.page, "12-phone");
  await phone.page.locator('.m-grid .m-tile[data-post="9"]').click();
  await phone.page.locator(".m-panel").waitFor({ state: "visible", timeout: 5000 });
  await phone.page.waitForTimeout(700);
  result.phone = await phone.page.evaluate(() => {
    const t = [...document.querySelectorAll(".m-grid .m-tile")];
    const p = document.querySelector(".m-panel").getBoundingClientRect();
    return { columns: new Set(t.map((e) => e.offsetLeft)).size, sideways: document.documentElement.scrollWidth > window.innerWidth || document.body.scrollWidth > window.innerWidth, panel: { left: Math.round(p.left), width: Math.round(p.width), bottom: Math.round(p.bottom), top: Math.round(p.top) }, height: window.innerHeight };
  });
  if (result.phone.columns !== 3) errors.push(`On a phone the grid has ${result.phone.columns} columns, not 3.`);
  if (result.phone.sideways) errors.push("On a phone the screen scrolls sideways.");
  if (result.phone.panel.left !== 0 || result.phone.panel.width !== 390 || result.phone.panel.bottom !== result.phone.height || result.phone.panel.top < 200) errors.push(`On a phone the panel is not a sheet from the bottom: ${JSON.stringify(result.phone.panel)}.`);
  await shot(phone.page, "13-phone-tile-open");
  await open(phone.page, "2027-03");
  await phone.page.locator(".m-hello h1.on").waitFor({ state: "visible", timeout: 10000 });
  await phone.page.waitForTimeout(1500);
  result.phoneEmpty = await phone.page.evaluate(() => ({ sideways: document.documentElement.scrollWidth > window.innerWidth, columns: new Set([...document.querySelectorAll(".m-grid .m-tile")].map((e) => e.offsetLeft)).size }));
  if (result.phoneEmpty.sideways || result.phoneEmpty.columns !== 3) errors.push(`On a phone the empty month is ${JSON.stringify(result.phoneEmpty)}.`);
  await shot(phone.page, "14-phone-empty");
  await phone.context.close();
} catch (e) {
  errors.push(`[member] the walk stopped: ${e instanceof Error ? e.message : String(e)}`);
}

/* ───────────── As an admin ───────────── */
ROLE = "admin";
try {
  const { context, page } = await newPage();
  await open(page, "2026-12");
  await page.waitForFunction(() => document.querySelectorAll(".m-grid .m-tile-pic.in").length === 9, null, { timeout: 20000 });
  result.adminDefault = { month: await page.locator(".month-screen").count(), flow: await page.locator(".journey.flow").count(), board: await page.locator(".studio-board").count() };
  if (!result.adminDefault.month || result.adminDefault.flow || result.adminDefault.board) errors.push(`An admin does not open on the Month screen: ${JSON.stringify(result.adminDefault)}.`);
  await page.locator(".m-more .m-pill").click();
  result.adminMenu = (await page.locator(".m-more .m-pop-list button:visible").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  for (const want of ["Advanced workflow", "Admin", "Approvals"]) if (!result.adminMenu.includes(want)) errors.push(`An admin's menu lacks "${want}".`);
  await page.waitForTimeout(500);
  await shot(page, "15-menu-admin");
  await page.locator(".m-more .m-pop-list button", { hasText: "Advanced workflow" }).click();
  const flow = page.locator(".journey.flow");
  await flow.waitFor({ state: "visible", timeout: 20000 });
  await flow.locator(".flow-ways.four").waitFor({ state: "visible", timeout: 20000 });
  await page.waitForTimeout(500);
  result.advanced = { heading: ((await flow.getByRole("heading", { name: "Create content" }).innerText().catch(() => "")) ?? "").trim(), ways: await flow.locator(".flow-ways.four .flow-way").count() };
  if (result.advanced.heading !== "Create content" || result.advanced.ways !== 4) errors.push(`"Advanced workflow" did not open the old Start screen: ${JSON.stringify(result.advanced)}.`);
  await shot(page, "16-advanced-start");
  // A refresh keeps the admin in the advanced workflow; the old board says how to come back.
  await flow.getByText("Skip to the Studio").first().click();
  await page.locator(".studio-board").waitFor({ state: "visible", timeout: 20000 });
  await page.reload({ waitUntil: "networkidle" });
  result.advancedAfterReload = { board: await page.locator(".studio-board").count(), flow: await page.locator(".journey.flow").count(), month: await page.locator(".month-screen").count() };
  if (result.advancedAfterReload.month) errors.push("A refresh threw the admin out of the advanced workflow.");
  const skip = page.getByText("Skip to the Studio").first();
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await page.getByRole("button", { name: "Back to the month screen" }).click();
  await page.locator(".month-screen").waitFor({ state: "visible", timeout: 10000 }).catch(() => errors.push('"Back to the month screen" does not leave the advanced workflow.'));
  await context.close();
} catch (e) {
  errors.push(`[admin] the walk stopped: ${e instanceof Error ? e.message : String(e)}`);
}

console.log(JSON.stringify(result, null, 2));
if (outside.length) errors.push(`Network calls outside the test server: ${[...new Set(outside)].join(", ")}`);
await browser.close();
served.server.close();
if (errors.length) {
  console.error("FAILED:\n- " + errors.join("\n- "));
  process.exit(1);
}
console.log(`OK · screenshots in ${outDir}`);
