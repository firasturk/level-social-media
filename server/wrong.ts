/**
 * "What's wrong": the one-tap reasons on a picture (the answer to "if something stupid comes out,
 * what do I do and how do I fix it?", 27 Nov 2026). Each reason gives two things:
 *
 * - the edit: a precise instruction in English for the picture engine, sent by the screen through
 *   the existing revise action. It says what to change and ends by keeping everything else;
 * - the rule: one reusable sentence remembered for the client, so the next pictures do not repeat
 *   the fault. It is a rule, never a description of the one picture, and it is the same text every
 *   time for a kind and a note, so the memory counts a repeat instead of storing it twice.
 *
 * Pure text: nothing here reads or writes anything (the route in server/posts.ts does).
 */
import { decodeEntities } from "@shared/posts";

export const WRONG_KINDS = ["physics", "unreal", "product", "hands", "text", "colours", "other"] as const;
export type WrongKind = (typeof WRONG_KINDS)[number];

/** What the screen calls each reason. */
export const WRONG_LABEL: Record<WrongKind, string> = {
  physics: "Does not make physical sense",
  unreal: "Looks fake",
  product: "The product is wrong",
  hands: "The hands are wrong",
  text: "There is writing in it",
  colours: "The colours are wrong",
  other: "Something else",
};

/**
 * Where the rule applies. A product that lies down, a fake look, a changed product and broken
 * hands are wrong in every picture of the client: the whole brand. Writing, colours and a free
 * note are judged against one month's idea and palette: that month only (the memory makes the rule
 * brand-wide by itself when the same one comes back in another month).
 */
export const WRONG_SCOPE: Record<WrongKind, "brand" | "month"> = {
  physics: "brand",
  unreal: "brand",
  product: "brand",
  hands: "brand",
  text: "month",
  colours: "month",
  other: "month",
};

/** The longest rule stored: the fixed sentence plus the team's note (at most 300 characters). */
export const WRONG_RULE_MAX = 560;

/** A note as one clean sentence ("" when empty). */
function sentence(note: string | undefined): string {
  const t = (note ?? "").replace(/\s+/g, " ").trim();
  if (!t) return "";
  return /[.!?؟]$/.test(t) ? t : `${t}.`;
}

/**
 * How the instruction names the product: its name as the team reads it ("mango shake"), or "product"
 * when the name is a camera file, a number or missing. Never a file extension or a catalogue code.
 */
export function productWord(name: string | undefined | null): string {
  const clean = decodeEntities(name ?? "")
    .split("/")
    .pop()!
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[_\-–—]+/g, " ")
    .replace(/["“”]/g, "")
    // A catalogue number in front of the name ("12 mango shake") is not part of it.
    .replace(/^\d{1,4}[\s.)]+/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean || clean.length > 60) return "product";
  if (/^(whatsapp image|img\b|dsc\b|screenshot|pxl\b|photo\b|image\b)/i.test(clean) || !/\p{L}{2}/u.test(clean)) return "product";
  // Lower case: the name reads as what the thing is, never as a title to letter onto the picture.
  return clean.toLowerCase();
}

const KEEP = "Keep everything else exactly as it is.";

/** What each reason asks the engine to change, and what stays. */
const EDIT: Record<Exclude<WrongKind, "other">, (p: string) => [fix: string, keep: string]> = {
  // A real test (27 Nov): told to keep the framing, a flat lay seen from straight above kept its
  // cups lying down, because from there a standing cup cannot be shown. The camera may move.
  physics: (p) => [
    `Every ${p} stands upright on its base and full, exactly as it is served: none lies on its side, is tilted, poured out or spilled. Where the picture is taken from straight above, lower the camera to a three-quarter view so each one is clearly seen standing.`,
    "Keep the background, the colours and the props; the framing changes only as far as this needs.",
  ],
  unreal: (p) => [
    "Make this a real photograph: true materials and textures, natural light from one source with matching shadows, and no 3D-render, plastic or airbrushed look anywhere.",
    `Keep the composition, the ${p}, the colours, the props and the framing as they are.`,
  ],
  product: (p) => [
    `Make the ${p} exactly as in its product photo: the same shape, proportions, colours, packaging, lid and print, with nothing added to it and nothing removed.`,
    "Keep the background, the props, the light and the framing as they are.",
  ],
  hands: (p) => [
    `Fix the hands: each hand has five natural fingers with real proportions and holds the ${p} the way a person really would.`,
    `Keep the people, the ${p}, the background and the framing as they are.`,
  ],
  text: (p) => [
    `Remove every letter, word, number, logo and sign that is not printed on the ${p}'s own packaging, and fill those places with the plain surface around them.`,
    KEEP,
  ],
  colours: (p) => [
    `Correct the colours: the ${p} keeps the exact colours of its product photo and the scene returns to the month's colours, with natural contrast and no colour cast.`,
    "Keep the composition, the props and the framing as they are.",
  ],
};

/**
 * The edit instruction for the picture engine: the fix, the team's note when given, then what
 * stays. "other" is the note alone. Every instruction ends by keeping everything else as it is.
 */
export function wrongEdit(kind: WrongKind, product: string | undefined | null, note?: string): string {
  const said = sentence(note);
  if (kind === "other") return [said, KEEP].filter(Boolean).join(" ");
  const [fix, keep] = EDIT[kind](productWord(product));
  return [fix, said, keep].filter(Boolean).join(" ");
}

/** The reusable rule each reason teaches (the same words every time). */
const RULE: Record<Exclude<WrongKind, "other">, string> = {
  physics:
    "Cups, glasses and dishes always stand upright and full; never lying, tilted, poured out or spilled. Liquids stay inside their container and nothing floats or balances where it could not.",
  unreal: "Every picture looks like a real photograph: true materials, textures, light and shadows; never a 3D render, a plastic or an airbrushed look.",
  product: "The product is exactly as in its photo: the same shape, proportions, colours, packaging, lid and print; nothing added to it, nothing removed, nothing redesigned.",
  hands: "Hands are natural: five fingers each, real proportions, holding things the way a person really would; no extra, missing or fused fingers.",
  text: "No writing anywhere in the picture: no letters, words, numbers, logos or signs except what is printed on the product's own packaging.",
  colours: "Colours stay true: the product keeps the exact colours of its photo and the scene stays in the month's colours, with no colour cast.",
};

/**
 * The rule remembered for the client: the kind's fixed sentence, then the team's note when given.
 * "other" has no fixed sentence: the note itself is the rule. Deterministic for a kind and a note.
 */
export function wrongRule(kind: WrongKind, note?: string): string {
  const said = sentence(note);
  if (kind === "other") return said;
  return said ? `${RULE[kind]} The team adds: ${said}` : RULE[kind];
}
