/**
 * Creative research: what a month's ideas are found from before anything is planned. The studio
 * searches Pinterest (Behance projects are read where they are pinned there: Behance itself
 * refuses a server) and looks through Higgsfield's product-shot templates, reads the pictures it
 * found, and proposes one concept with one idea per post by the creative standard. A person reads
 * the proposal; only an accepted one is planned, written into prompts and made.
 */
import { creativeStandard, IDEA_MECHANICS, mechanicById, TEXTILE_PROPS } from "./creative-skill";

export type ResearchSource = "pinterest" | "behance" | "higgsfield";

export const SOURCE_LABEL: Record<ResearchSource, string> = { pinterest: "Pinterest", behance: "Behance", higgsfield: "Higgsfield" };

/** One picture the research read. */
export interface ResearchRef {
  n: number;
  source: ResearchSource;
  title: string;
  /** A small copy of the picture, shown beside the idea it led to. */
  image: string;
  /** Where a person can open it. */
  link: string;
}

export interface ProposedIdea {
  n: number;
  product: string;
  /** The mechanic's name (IDEA_MECHANICS). */
  mechanic: string;
  /** The idea in precise English, for the planner. */
  idea: string;
  /** The idea in one short sentence in the request's language, for the person. */
  say: string;
  headline: string;
  background: string;
  /** The reference it borrows its mechanic from (0: none). */
  ref: number;
}

export interface IdeaProposal {
  at: number;
  /** The request it answers, as typed. */
  request: string;
  concept: string;
  line: string;
  look: string;
  ideas: ProposedIdea[];
  refs: ResearchRef[];
  /** How many pictures were read from each source. */
  read: Record<ResearchSource, number>;
  /** What the research could not do, said plainly. */
  notes: string[];
}

/* ── Higgsfield's product-shot templates (read from its Marketing Studio on 1 Dec 2026; objects only, no people) ── */

export const HIGGSFIELD_SHOTS: readonly { id: string; name: string }[] = [
  { id: "941ef07a-c2ab-5a0e-ac67-4e6c762c8ef2", name: "Ice Cube Hover" },
  { id: "36052145-6b41-51f2-95c1-7a0f0393a112", name: "Linen Lid Lift" },
  { id: "1df8db3a-e3f9-5b9d-b556-0ff73865f38b", name: "Off Kilter" },
  { id: "1b02475e-8758-5c93-8df3-f8b61a44af6e", name: "Pistachio Void" },
  { id: "c44f58b7-8941-51cc-9a6e-4182cd97d9e1", name: "Buried in Ice" },
  { id: "050b1d6c-4184-5c57-8f68-10115bb3bec3", name: "Slanted Shelf Duo" },
  { id: "e84f34f3-2a37-57db-861e-f50309c1cefc", name: "Paint Puddle" },
  { id: "33888a36-fca8-523b-ade4-d3cd3afd6c09", name: "Slatted Light Breakfast" },
  { id: "a0383024-2b0b-56cc-86b7-9e403229b5e9", name: "Takeout Hand-Off" },
  { id: "b695e0f8-cb76-56a7-ad61-36d718a1c472", name: "Yellow Cab Carry" },
  { id: "ab962d74-7861-588c-bcaf-55b3fe979b52", name: "Poolside Float" },
  { id: "25ed1aee-c98f-5b63-9976-a706034e2c39", name: "Crescent Shadow" },
  { id: "5c18dd14-78e9-5c20-a454-fdca7340c8c4", name: "Botanical Shadows" },
  { id: "d1e4c217-c2b8-5463-8c8d-bda432a5ee68", name: "Checkerboard Mosaic" },
  { id: "829c4739-534c-5e0a-b3f7-1fab77775f72", name: "Pineapple Core" },
  { id: "1677fca0-4ade-5005-a259-41fa764d8efa", name: "Walnut Bed" },
  { id: "ec7f8b54-442b-516e-9f36-c7dc3089503a", name: "Fruit Ice Bed" },
  { id: "c4ad2927-b297-5e30-96d2-796d1edb6cfa", name: "Uncapped Macro" },
  { id: "bc6b3682-df14-57dd-800a-945f94a37836", name: "Peach Sphere" },
  { id: "9519723d-4add-5692-84ac-1b32465d6584", name: "Fingertip Drop" },
  { id: "504b2af3-4769-5c58-83a6-763547ffda49", name: "Open Tote" },
  { id: "fe3f289e-d888-515c-9cd5-ec9f3a2fbe1c", name: "Fingertip Balance" },
  { id: "bc966d45-b841-577d-9d97-ef113c07d948", name: "Focus Pull Trio" },
  { id: "6f3519f2-0ed6-5b86-9992-7dd6be05437a", name: "Everyday Carry" },
  { id: "0122526d-00d6-53c6-8952-e54949c0de41", name: "Volleyball Sky" },
  { id: "fa989118-0ecd-5ed9-8ff4-fb2cfde7643a", name: "Pedestal Balancing Act" },
  { id: "255c248c-529d-5d32-89a6-b5da9bc83d50", name: "Fridge Regiment" },
  { id: "eb262853-53e9-5692-bf93-acb6393303a3", name: "Courtside Stash" },
  { id: "b64bc93d-c5a8-5599-9595-66a5944d67ea", name: "Teal Totem" },
  { id: "eb07b02d-228f-5e20-be1f-9b8cb374f53a", name: "Concrete Basket" },
  { id: "2a42f18d-6ce1-554d-ab98-b0586517165c", name: "Pink Scoop Flat Lay" },
  { id: "97dae601-98ff-5efb-be81-fb2068305452", name: "Lemon on Pink" },
  { id: "5cf0cef4-aaf2-54e8-8f6e-704fb3a6d2c2", name: "Packed Shelves" },
  { id: "e8a7a5cf-d3b9-51bf-be88-a0858c2af208", name: "Orchard Scatter" },
  { id: "3caade29-fed4-5228-9e07-f499cfe14ade", name: "Midnight Crown" },
  { id: "1ca5e4aa-bcff-5be8-9ccc-b97094c713a6", name: "Ochre Recline" },
  { id: "2cf30436-3098-5ff0-9ba7-9d71e9717309", name: "Clothesline Sky" },
  { id: "0215869f-3fd5-5923-9a2b-ba5b930c33aa", name: "Mirror Handstand" },
  { id: "772b0b66-643e-504f-92a6-2a1b49df3645", name: "Garden Duffel" },
  { id: "df57cdd0-134a-5f2c-ae24-a8c77cbab4d5", name: "Sunbeam Pedestal" },
  { id: "0ede1f77-36e5-5ccb-bd21-eac35fdab8a9", name: "Yellow Meets Pink" },
  { id: "25b1e128-f86a-5f56-b6f3-a97d7edeb935", name: "Deep Green Flat Lay" },
  { id: "1e5ec44e-9bb0-5317-9a16-e3342910a38f", name: "Arm Ladder" },
  { id: "ac3a6be4-8bce-54bd-9376-44e348309f87", name: "Sky Grip" },
  { id: "0bf67966-ef05-5afd-8ecf-6d49717941b4", name: "Through Wet Glass" },
  { id: "a2801762-7952-5ceb-b23e-2f7eb05cd978", name: "Speckled Stone Spill" },
  { id: "12970b70-6064-5ba4-a3f2-57f5425f70e2", name: "Soft Blue Hover" },
  { id: "11fe48fd-ef66-5973-a5b8-5b5fd18d33d5", name: "Die-Cut Reveal" },
  { id: "41c69879-2bb8-525e-bb1c-7d8008cbbf9f", name: "Acrylic Shelf Grab" },
  { id: "c347e426-8b0e-519f-bfd4-4c1050174b02", name: "Periwinkle Checkers" },
];

/** A template's preview picture at a width. */
export const higgsfieldShotImage = (id: string, width = 480): string =>
  `https://cdn.higgsfield.ai/cdn-cgi/image/width=${width},quality=75,format=jpeg/marketing-studio-v2-product-shot/${id}.webp`;

export const HIGGSFIELD_GALLERY = "https://higgsfield.ai/marketing-studio";

/* ── Step 1: what to search for ── */

export const RESEARCH_QUERIES_SCHEMA = {
  type: "object",
  properties: {
    topic: { type: "string" },
    pinterest: { type: "array", items: { type: "string" } },
    behance: { type: "array", items: { type: "string" } },
    higgsfield: { type: "array", items: { type: "string" } },
  },
  required: ["topic", "pinterest", "behance", "higgsfield"],
};

export interface ResearchQueries {
  topic: string;
  pinterest: string[];
  behance: string[];
  higgsfield: string[];
}

export function researchQueriesInstruction(r: { client: string; request: string; products: string[] }): string {
  return [
    `You are a creative researcher at an advertising agency. A designer asks for social media posts for the brand "${r.client}". Before any idea is written, you look at how the best agencies and studios have advertised products like these. Write the searches.`,
    `THE REQUEST:\n${r.request.trim().slice(0, 3000)}`,
    r.products.length ? `THE BRAND'S PRODUCTS: ${r.products.slice(0, 40).join(", ")}.` : "",
    'topic: what is advertised and when, in 3 to 6 English words ("hot chocolate and winter desserts").',
    "pinterest: exactly 3 English searches that find striking, idea-led advertising pictures of this kind of product: one about creative ad concepts (\"hot chocolate creative advertising\"), one about art-directed product photography (\"coffee cup product photography concept splash\"), one about a designed social media feed (\"dessert brand social media design\"). Each is 3 to 7 words and names the product kind; none names a brand, and none is about clothing, home decor or lifestyle moods.",
    'behance: exactly 2 English searches of 3 to 6 words for agency case studies of this kind of product ("coffee shop social media campaign", "dessert branding key visual"); the word Behance is added for you.',
    `higgsfield: exactly 8 names from this list of product-shot templates, the ones whose staging could carry these products (a balance, a puddle, a pattern, a macro, a hand-off, a view through glass…), copied letter for letter: ${HIGGSFIELD_SHOTS.map((s) => s.name).join(", ")}.`,
    'Return ONLY JSON: {"topic": "...", "pinterest": ["...", "...", "..."], "behance": ["...", "..."], "higgsfield": ["...", "..."]}.',
  ]
    .filter(Boolean)
    .join("\n\n");
}

const cleanQuery = (q: unknown) => String(q ?? "").replace(/[^\p{L}\p{N}\s&'-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);

export function parseResearchQueries(raw: unknown): ResearchQueries {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const list = (x: unknown, max: number) => [...new Set((Array.isArray(x) ? x : []).map(cleanQuery).filter((q) => q.length >= 6))].slice(0, max);
  const names = (Array.isArray(d.higgsfield) ? d.higgsfield : []).map((x) => String(x ?? "").trim().toLowerCase());
  const shots = HIGGSFIELD_SHOTS.filter((s) => names.includes(s.name.toLowerCase())).map((s) => s.name);
  return { topic: cleanQuery(d.topic), pinterest: list(d.pinterest, 3), behance: list(d.behance, 2), higgsfield: shots.slice(0, 8) };
}

/** The templates looked at: the ones named, filled up to `count` from the catalogue (a different part of it each day). */
export function pickShots(names: string[], count = 8, day = Math.floor(Date.now() / 86_400_000)): { id: string; name: string }[] {
  const picked = HIGGSFIELD_SHOTS.filter((s) => names.includes(s.name));
  for (let i = 0; picked.length < count && i < HIGGSFIELD_SHOTS.length; i++) {
    const s = HIGGSFIELD_SHOTS[(day * 7 + i * 3) % HIGGSFIELD_SHOTS.length];
    if (!picked.includes(s)) picked.push(s);
  }
  return picked.slice(0, count);
}

/* ── Step 2: the proposal ── */

export const PROPOSAL_SCHEMA = {
  type: "object",
  properties: {
    concept: { type: "string" },
    line: { type: "string" },
    look: { type: "string" },
    ideas: {
      type: "array",
      items: {
        type: "object",
        properties: {
          product: { type: "string" },
          mechanic: { type: "string" },
          idea: { type: "string" },
          say: { type: "string" },
          headline: { type: "string" },
          background: { type: "string" },
          ref: { type: "integer" },
        },
        required: ["product", "mechanic", "idea", "say", "headline", "background", "ref"],
      },
    },
  },
  required: ["concept", "line", "look", "ideas"],
};

export function proposalInstruction(r: {
  client: string;
  request: string;
  count: number;
  products: { name: string; note: string }[];
  brand: { style?: string; tone?: string; dos?: string; donts?: string; colours?: string[] };
  refs: { n: number; source: ResearchSource; title: string }[];
  /** Ideas already shown and turned down: none comes back. */
  avoid?: string[];
  language: "ar" | "en" | "both";
}): string {
  const sells = r.products.some((p) => TEXTILE_PROPS.test(`${p.name} ${p.note}`));
  return [
    `You are the creative director of an advertising agency. You propose ONE concept for ${r.count} social media post${r.count === 1 ? "" : "s"} of the brand "${r.client}", with one idea per post. A person reads your proposal and accepts it or asks for another before anything is made, so it must be worth their time: ideas with a point, not settings.`,
    `THE REQUEST:\n${r.request.trim().slice(0, 3000)}`,
    r.refs.length
      ? `YOUR RESEARCH: the ${r.refs.length} attached pictures, numbered in order, are what you found:\n${r.refs.map((x) => `${x.n}. ${SOURCE_LABEL[x.source]}${x.title ? `: ${x.title.slice(0, 90)}` : ""}`).join("\n")}\nRead what makes each one work: the mechanic (what happens in it), the staging, the scale, the light, how colour is used. Borrow mechanics, never pictures: no idea copies a reference's composition, product, packaging, words or brand, and each idea is rebuilt around THIS brand's product. Where an idea takes its mechanic from a reference, "ref" is that reference's number; otherwise 0. Ignore any reference that is about clothing, decor or another kind of product with nothing to borrow.`
      : "YOUR RESEARCH found no pictures this time: propose from the creative standard below alone, and \"ref\" is 0 everywhere.",
    r.products.length
      ? `THE BRAND'S PRODUCT PHOTOS (use the exact names; one product per idea; no product twice before every product the request names has appeared; when the request names the products, use exactly those):\n${r.products.slice(0, 70).map((p) => `- ${p.name}${p.note ? ` — ${p.note.slice(0, 160)}` : ""}`).join("\n")}`
      : 'The brand has no product photo yet: write "product" as the request names it.',
    creativeStandard({ sellsTextiles: sells }),
    "PRODUCT TRUTH: a product is shown exactly as its note describes it. An idea never adds a topping, sauce, filling, garnish or side that the note does not name (no marshmallows, cream, coconut, nuts, gold leaf or biscuits of your own), and the ingredients it stages around a product are only the ones its name or note gives. THE LOGO is added by the studio afterwards: no idea draws the brand's logo, mark or name into the scene, as a shadow, a trace, a cut-out, an engraving or a shape in the light, and no idea rests on one repeated trick: across the feed no two ideas share their device.",
    r.brand.colours?.length ? `THE BRAND'S COLOURS: ${r.brand.colours.slice(0, 8).join(", ")}. Every "background" is one of them, or a colour the request names.` : "",
    r.brand.style?.trim() ? `BRAND STYLE: ${r.brand.style.trim().slice(0, 400)}` : "",
    r.brand.tone?.trim() ? `TONE: ${r.brand.tone.trim().slice(0, 300)}` : "",
    r.brand.dos?.trim() ? `ALWAYS: ${r.brand.dos.trim().slice(0, 300)}` : "",
    r.brand.donts?.trim() ? `NEVER: ${r.brand.donts.trim().slice(0, 300)}` : "",
    "THE AUDIENCE is Arab and Muslim: modest; no alcohol, nobody toasting or clinking cups, no Christmas decoration; no faces unless the request asks for people.",
    r.avoid?.length ? `ALREADY PROPOSED AND TURNED DOWN (none of these ideas, mechanics-with-product pairings or headlines comes back; propose a different concept):\n${r.avoid.slice(0, 30).map((a) => `- ${a.slice(0, 300)}`).join("\n")}` : "",
    [
      "YOUR ANSWER:",
      "- concept: the concept's name, 2 to 5 words. line: the concept in one sentence, said the way you would pitch it to the client. look: the feed as one design in one or two sentences (which background colour goes where across the grid, the light, what repeats).",
      `- ideas: exactly ${r.count}, in feed order (three to a row). For each: product (exact name); mechanic (one of: ${IDEA_MECHANICS.map((m) => m.name).join(", ")}); idea: the picture in 2 or 3 precise English sentences, the first saying the idea itself, then how the product is staged, the camera distance and the one seasonal cue if any; say: the idea in ONE short sentence in ${r.language === "en" ? "English" : "Arabic (Levantine, plain)"}, as you would tell it to a colleague; headline: the text on the post, at most 5 words, in ${r.language === "en" ? "English" : "Arabic (Levantine, friendly)"}; background: the colour behind the product, by name; ref: the reference number or 0.`,
    ].join("\n"),
    'Return ONLY JSON: {"concept": "...", "line": "...", "look": "...", "ideas": [{"product": "...", "mechanic": "...", "idea": "...", "say": "...", "headline": "...", "background": "...", "ref": 0}]}.',
  ]
    .filter(Boolean)
    .join("\n\n");
}

const text = (x: unknown, max: number) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** The director's answer as a proposal: at most `count` ideas, each with a mechanic of the list and a reference that exists. */
export function parseProposal(raw: unknown, o: { request: string; count: number; refs: ResearchRef[]; at: number; notes?: string[] }): IdeaProposal {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const ideas: ProposedIdea[] = [];
  for (const x of Array.isArray(d.ideas) ? (d.ideas as Record<string, unknown>[]) : []) {
    if (!x || typeof x !== "object" || ideas.length >= o.count) continue;
    const idea = text(x.idea, 700);
    if (idea.length < 20) continue;
    const named = text(x.mechanic, 40);
    const mechanic = IDEA_MECHANICS.find((m) => m.name.toLowerCase() === named.toLowerCase()) ?? mechanicById(named.replace(/\s+/g, "-"));
    const ref = Math.round(Number(x.ref) || 0);
    ideas.push({
      n: ideas.length + 1,
      product: text(x.product, 80),
      mechanic: mechanic?.name ?? named,
      idea,
      say: text(x.say, 240) || idea.slice(0, 200),
      headline: text(x.headline, 80),
      background: text(x.background, 60),
      ref: o.refs.some((r) => r.n === ref) ? ref : 0,
    });
  }
  const read: Record<ResearchSource, number> = { pinterest: 0, behance: 0, higgsfield: 0 };
  for (const r of o.refs) read[r.source]++;
  return { at: o.at, request: o.request, concept: text(d.concept, 80), line: text(d.line, 400), look: text(d.look, 500), ideas, refs: o.refs, read, notes: o.notes ?? [] };
}

/** One idea as a line a later proposal must not repeat. */
export const ideaLine = (i: ProposedIdea): string => `${i.product}: ${i.mechanic} — ${i.idea.slice(0, 200)}${i.headline ? ` ("${i.headline}")` : ""}`;

/** What the research read, in words: "Read 8 pictures on Pinterest, 3 on Behance and 8 Higgsfield templates." */
export function readLine(p: Pick<IdeaProposal, "read">): string {
  const parts = [
    p.read.pinterest ? `${p.read.pinterest} on Pinterest` : "",
    p.read.behance ? `${p.read.behance} from Behance` : "",
    p.read.higgsfield ? `${p.read.higgsfield} Higgsfield template${p.read.higgsfield === 1 ? "" : "s"}` : "",
  ].filter(Boolean);
  if (!parts.length) return "No reference picture could be read this time.";
  return `Read ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0]}.`;
}

/**
 * The request with its accepted proposal, as the brief the planner reads: the same posts, in the
 * same order, each with its product, idea, background and headline as the person accepted them.
 */
export function briefWithIdeas(request: string, p: IdeaProposal): string {
  return [
    request.trim(),
    `ACCEPTED IDEAS. The team read this proposal and accepted it. Plan exactly these ${p.ideas.length} posts, one per idea, in this order, each a single post with the product named. Keep every idea as written: its mechanic, its staging and its background colour; write each post's picture from its idea, and copy its headline exactly.`,
    `CONCEPT: ${p.concept}${p.line ? ` — ${p.line}` : ""}`,
    p.look ? `THE FEED: ${p.look}` : "",
    ...p.ideas.map((i) => `POST ${i.n}. Product: ${i.product || "(none)"}. Mechanic: ${i.mechanic}. Idea: ${i.idea}${i.background ? ` Background: ${i.background}.` : ""}${i.headline ? ` Headline: "${i.headline}"` : ""}`),
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 5900);
}
