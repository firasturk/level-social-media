/**
 * The creative standard: how every idea and every picture must come out. It was written on
 * 1 Dec 2026 after four winter grids for a coffee brand came back as "an ad for a wool shop":
 * knitwear, scarves and blankets carried the season and the product stood among them like a guest.
 * The standard is what the idea writers follow for everything a brief leaves open: one idea per
 * post, taken out of the product itself, with a named visual mechanic, the season as one cue and
 * the feed planned as one design.
 */

export interface IdeaMechanic {
  id: string;
  name: string;
  /** What happens in the picture, with an example. */
  words: string;
}

/** The visual mechanics an idea is built on. Each post names one; a month does not repeat one side by side. */
export const IDEA_MECHANICS: readonly IdeaMechanic[] = [
  { id: "ingredient-world", name: "Ingredient world", words: "the product stands in or on its own ingredients at heroic scale: a cup on a broken slab of chocolate, a dessert on a field of pistachios" },
  { id: "melt-puddle", name: "Melt puddle", words: "a glossy puddle of the product's own sauce or colour spreads under it and mirrors it, on a backdrop of one flat colour" },
  { id: "frozen-motion", name: "Frozen motion", words: "its own ingredients caught in mid-air as they fall onto it or burst around it: a dusting of cocoa, a rain of pistachio, a crown of splash" },
  { id: "impossible-balance", name: "Impossible balance", words: "the product balanced on a small stack of its own ingredients, a little off-centre, under hard light with one crisp shadow" },
  { id: "pattern", name: "Pattern", words: "the product or its pieces repeated edge to edge like a mosaic or a checkerboard, with one piece that breaks the pattern (bitten, lifted, turned)" },
  { id: "macro", name: "Macro", words: "its texture so close that it fills the frame: a spoon breaking the crust, a pull of syrup, the crumb of a cut slice" },
  { id: "scale-play", name: "Scale play", words: "the product as a landscape or a building: a muffin as a mountain under icing sugar falling like snow, a stack as a tower; no miniature people" },
  { id: "in-the-act", name: "The decisive moment", words: "the one instant of serving it: the pour in mid-stream, the drizzle about to land, the first cut, the lid lifting with steam" },
  { id: "through-glass", name: "Through glass", words: "seen through a fogged or rain-streaked pane wiped clear in one spot, and the product is exactly in that spot" },
  { id: "shadow-play", name: "Shadow play", words: "hard direct light; the product's long shadow, or a shadow shape falling across it, is half of the composition" },
  { id: "colour-match", name: "Colour match", words: "the product against a real thing of its city in one strong colour (a yellow taxi door, a painted shutter, a tiled wall), the product the only other colour in frame" },
  { id: "hand-off", name: "Hand-off", words: "one hand passes it to another across the frame, through a car window or over a counter; hands only, bare wrists or a plain sleeve" },
  { id: "cross-section", name: "Cross-section", words: "cut in half or pulled apart so its layers show, the parts held apart in order like an exploded drawing" },
  { id: "one-ingredient", name: "One ingredient", words: "a single ingredient of the product as the hero of its own portrait, the product itself small or absent" },
];

export const mechanicById = (id: string | undefined | null): IdeaMechanic | null => (id ? IDEA_MECHANICS.find((m) => m.id === id.trim().toLowerCase()) ?? null : null);

/** Wardrobe and home textiles that carry a season in place of the product. */
export const TEXTILE_PROPS = /\b(knit(?:ted|wear|s)?|wool(?:len|ly)?|scarf|scarves|sweaters?|jumpers?|cardigans?|mittens?|gloves?|gloved|beanies?|blankets?|socks?|shawls?|pyjamas?|pajamas?|coats?|boots?)\b/i;

/** Does an idea lean on clothing or fabric to say what season it is? */
export const leansOnTextiles = (idea: string | undefined | null): boolean => TEXTILE_PROPS.test(idea ?? "");

/** The standard as the idea writers read it. `sellsTextiles` is true for a brand whose products are clothing or fabric. */
export function creativeStandardLines(o: { sellsTextiles?: boolean } = {}): string[] {
  return [
    "THE CREATIVE STANDARD (how every idea and picture must come out; it decides everything the brief leaves open, and where the brief is specific the brief wins):",
    '- ONE IDEA PER POST. Every post has one visual idea a person could retell in one sentence ("the muffin is a mountain and icing sugar falls on it like snow"). "The product on a nice background" and "a hand holding the product in a cosy place" are settings, not ideas: never write them.',
    "- THE IDEA COMES OUT OF THE PRODUCT: its ingredients, its heat or cold, its steam, its texture, its colour, its shape, the way it is poured, opened, cut or eaten, or its packaging. The test: if another brand's product could take its place and the picture still worked, write another idea.",
    "- A SERVICE HAS NO OBJECT TO SHOW (insurance, a bank, a clinic, an app): its idea comes out of the thing it protects or the moment it is needed, staged as one real object that plays the product's part (a car key, a passport, a front door, a hospital wristband, a child's school bag), with the same mechanics, and the benefit is said through one visual metaphor. Never stock scenes: no handshakes, no people smiling at a laptop, no family running on grass, no shields or umbrellas floating over things.",
    "- THE PRODUCT IS THE HERO: the largest and sharpest thing in the picture, at least a third of the frame's height (a macro fills the frame). Beside it there are at most two kinds of supporting things, and each is the product's own ingredient or the tool it is served with. Nothing is in the picture only to decorate it.",
    o.sellsTextiles
      ? "- A SEASON OR AN OCCASION IS ONE CUE, NEVER THE SUBJECT: winter is rain on glass, a fogged window, cold blue light; summer is hard sun and deep shade. One cue per picture, and the product stays the subject."
      : "- A SEASON OR AN OCCASION IS ONE CUE, NEVER THE SUBJECT: winter is steam, rain on glass, a fogged window, cold blue light against the warm product, icing sugar falling like snow; summer is ice, condensation and hard sun. One cue per picture. Never clothing or fabric as props: no knitwear, wool, scarves, gloves, beanies, blankets, socks, coats or boots, and no sleeve that is the point of the picture. A food or drink brand's feed must never read as an ad for a clothing shop.",
    "- EACH POST USES ONE MECHANIC from this list; its brief opens by saying the idea in one sentence, then gives the set, the light and the camera. No two neighbours in the feed use the same mechanic, and up to nine posts use nine different ones:",
    ...IDEA_MECHANICS.map((m) => `  · ${m.name}: ${m.words}.`),
    "- THE FEED IS ONE DESIGN. Plan the posts as tiles of one grid, three to a row: every brief names its own background colour from the brief's or the brand's colours, and neighbours left, right, above and below get different colours unless the brief asks for one colour throughout; distances alternate (tight, middle, wide) so no two neighbours are framed alike; at most a third of the posts show a hand, and none shows a face unless the brief asks for people.",
    "- PHYSICAL SENSE HOLDS IN A SURREAL IDEA TOO: cups and dishes stand upright and full, liquid falls downward, and anything in the air is caught in the middle of a visible cause (a pour, a toss, a drop); nothing floats for no reason and no drink lies on its side.",
    "- THE HEADLINE COMPLETES THE IDEA: at most five words that say what the picture does not, a play on the idea in the brand's own voice; it never describes the picture and never repeats another post's line.",
  ];
}

/** The standard as one block of text. */
export const creativeStandard = (o: { sellsTextiles?: boolean } = {}): string => creativeStandardLines(o).join("\n");

const BACKGROUND_WORD = /\b(backdrops?|backgrounds?|walls?|seamless|sweep)\b/g;
const flat = (t: string) => t.toLowerCase().replace(/[-–—]/g, " ");

/**
 * The colour of the list that a post's own idea puts behind the product ("a flat strawberry-red
 * backdrop"), or null when it names none. A feed whose backdrops alternate tile by tile is then
 * not flattened to the list's first colour (1 Dec 2026: a turquoise and red checkerboard came out
 * all turquoise).
 */
export function ideaBackground(idea: string | undefined | null, colours: string[]): string | null {
  let best: { colour: string; gap: number; length: number } | null = null;
  for (const sentence of flat(idea ?? "").split(/(?<=[.!?؟;])\s+|\n+/)) {
    for (const m of sentence.matchAll(BACKGROUND_WORD)) {
      const at = m.index ?? 0;
      const end = at + m[0].length;
      for (const colour of colours) {
        const hex = /#[0-9a-f]{6}\b/i.exec(colour)?.[0].toLowerCase();
        const words = flat(colour).replace(/#[0-9a-f]{3,8}\b/g, "").trim().split(/\s+/).filter(Boolean);
        const names = [...(hex ? [hex] : []), ...words.map((_, i) => words.slice(i).join(" "))];
        for (const name of names) {
          let from = 0;
          for (;;) {
            const pos = sentence.indexOf(name, from);
            if (pos < 0) break;
            from = pos + 1;
            const before = pos > 0 ? sentence[pos - 1] : " ";
            const after = sentence[pos + name.length] ?? " ";
            if (/[\p{L}\p{N}]/u.test(before) || /[\p{L}\p{N}]/u.test(after)) continue;
            const gap = pos + name.length <= at ? at - (pos + name.length) : pos >= end ? pos - end : 0;
            if (gap > 40) continue;
            if (!best || gap < best.gap || (gap === best.gap && name.length > best.length)) best = { colour, gap, length: name.length };
          }
        }
      }
    }
  }
  return best ? best.colour : null;
}
