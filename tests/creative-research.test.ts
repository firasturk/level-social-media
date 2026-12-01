import { describe, expect, it } from "vitest";
import { briefPlanInstruction } from "../shared/campaign";
import { creativeStandard, IDEA_MECHANICS, ideaBackground, leansOnTextiles } from "../shared/creative-skill";
import { buildPostPrompt, type PostBrief } from "../shared/posts";
import {
  briefWithIdeas,
  HIGGSFIELD_SHOTS,
  higgsfieldShotImage,
  ideaLine,
  parseProposal,
  parseResearchQueries,
  pickShots,
  proposalInstruction,
  readLine,
  researchQueriesInstruction,
  type ResearchRef,
} from "../shared/research";

const plan = (products: { name: string; note: string }[]) =>
  briefPlanInstruction({ client: "Abu Saleh", brief: "9 winter posts.", month: "2026-12", products, references: 0, brand: {}, language: "ar", existing: 0 });

describe("the creative standard", () => {
  it("is read by the month's planner: one idea per post, out of the product, with a mechanic", () => {
    const t = plan([{ name: "Hot chocolate", note: "a turquoise paper cup" }]);
    expect(t).toContain("THE CREATIVE STANDARD");
    expect(t).toContain("ONE IDEA PER POST");
    expect(t).toContain("THE IDEA COMES OUT OF THE PRODUCT");
    for (const m of IDEA_MECHANICS) expect(t).toContain(`· ${m.name}:`);
    expect(t).toContain("where the brief is specific the brief wins");
    // A service brand (insurance, a bank) gets ideas too: an object that plays the product's part, never stock scenes.
    expect(t).toContain("A SERVICE HAS NO OBJECT TO SHOW");
    expect(t).toContain("no handshakes");
  });

  it("keeps clothing and fabric out of a food brand's pictures, the fault of 1 Dec 2026", () => {
    const t = plan([{ name: "Hot chocolate", note: "a turquoise paper cup" }]);
    expect(t).toContain("Never clothing or fabric as props");
    expect(t).toContain("must never read as an ad for a clothing shop");
    expect(leansOnTextiles("A folded wool scarf lies beside the tray.")).toBe(true);
    expect(leansOnTextiles("A hand in a knitted glove holds the cup.")).toBe(true);
    expect(leansOnTextiles("The cup stands in a glossy puddle of chocolate, coated in steam.")).toBe(false);
  });

  it("lets a brand that sells clothing keep it in its pictures", () => {
    const t = plan([{ name: "Wool scarf", note: "a striped knitted scarf" }]);
    expect(t).toContain("THE CREATIVE STANDARD");
    expect(t).not.toContain("Never clothing or fabric as props");
    expect(creativeStandard({ sellsTextiles: true })).not.toContain("clothing shop");
  });
});

describe("a post's own background colour", () => {
  const colours = ["Abu Saleh turquoise #63c7c9", "strawberry red #f0514a", "mango #fcb84b"];

  it("is the colour its idea puts behind the product", () => {
    expect(ideaBackground("A flat strawberry-red backdrop in hard sunlight. The teal cup stands upright.", colours)).toBe(colours[1]);
    expect(ideaBackground("The cup stands on a turquoise backdrop beside a red umbrella.", colours)).toBe(colours[0]);
    expect(ideaBackground("A red chili leans on the cup against a wall painted mango.", colours)).toBe(colours[2]);
    expect(ideaBackground("The background is #f0514a, flat and even.", colours)).toBe(colours[1]);
  });

  it("is none when the idea names no colour for it", () => {
    expect(ideaBackground("The cup stands on a wet table at blue hour.", colours)).toBeNull();
    expect(ideaBackground("A red chili beside the cup. A plain backdrop.", colours)).toBeNull();
    expect(ideaBackground("", colours)).toBeNull();
  });

  const base: PostBrief = {
    post: true,
    index: 2,
    type: "product",
    title: "Sahlab hero",
    brief: "A flat strawberry-red backdrop in hard sunlight with crisp shadows. The Sahlab cup stands upright and full.",
    palette: colours,
    style: "",
    theme: "",
    format: "4:5",
    ref: null,
    refIsSource: false,
    hasProduct: true,
    product: "Sahlab: a turquoise paper cup",
    productNames: ["Sahlab"],
    campaign: { colours },
    paletteChosen: true,
  };

  it("reaches the picture: a checkerboard feed is not flattened to the first colour", () => {
    const red = buildPostPrompt(base);
    expect(red).toContain("the main background is strawberry red #f0514a");
    expect(red).toContain("BACKGROUND: the backdrop, wall and main surface behind the product are strawberry red #f0514a;");
    const plainIdea = buildPostPrompt({ ...base, brief: "The Sahlab cup stands upright and full on a wet table." });
    expect(plainIdea).toContain("the main background is Abu Saleh turquoise #63c7c9");
    expect(plainIdea).toContain("BACKGROUND: the backdrop, wall and main surface behind the product are Abu Saleh turquoise #63c7c9;");
  });
});

describe("creative research", () => {
  it("asks for searches about the product, never about moods or clothing, and for Higgsfield templates by name", () => {
    const t = researchQueriesInstruction({ client: "Abu Saleh", request: "9 winter posts", products: ["Hot chocolate", "Sahlab"] });
    expect(t).toContain("exactly 3 English searches");
    expect(t).toContain("none is about clothing, home decor or lifestyle moods");
    expect(t).toContain("Paint Puddle");
    expect(t).toContain("Hot chocolate, Sahlab");
  });

  it("reads the searches: cleaned, counted, and only templates that exist", () => {
    const q = parseResearchQueries({ topic: "hot chocolate & winter desserts", pinterest: ["hot chocolate creative advertising", "x", "coffee cup <b>splash</b> photography", "dessert brand social media design", "a fourth one too many"], behance: ["coffee shop social media campaign"], higgsfield: ["paint puddle", "Off Kilter", "Made Up Name"] });
    expect(q.pinterest).toEqual(["hot chocolate creative advertising", "coffee cup b splash b photography", "dessert brand social media design"]);
    expect(q.behance).toEqual(["coffee shop social media campaign"]);
    expect(q.higgsfield).toEqual(["Off Kilter", "Paint Puddle"]);
    expect(parseResearchQueries(null)).toEqual({ topic: "", pinterest: [], behance: [], higgsfield: [] });
  });

  it("always looks at eight templates: the ones named, then others, none twice", () => {
    const picked = pickShots(["Paint Puddle", "Off Kilter"], 8, 3);
    expect(picked).toHaveLength(8);
    expect(new Set(picked.map((s) => s.id)).size).toBe(8);
    expect(picked.map((s) => s.name)).toEqual(expect.arrayContaining(["Paint Puddle", "Off Kilter"]));
    expect(pickShots([], 8, 1).map((s) => s.id)).not.toEqual(pickShots([], 8, 2).map((s) => s.id));
    expect(new Set(HIGGSFIELD_SHOTS.map((s) => s.id)).size).toBe(HIGGSFIELD_SHOTS.length);
    expect(higgsfieldShotImage("abc")).toBe("https://cdn.higgsfield.ai/cdn-cgi/image/width=480,quality=75,format=jpeg/marketing-studio-v2-product-shot/abc.webp");
  });

  const refs: ResearchRef[] = [
    { n: 1, source: "pinterest", title: "Cocoa splash", image: "https://i.pinimg.com/474x/a.jpg", link: "https://www.pinterest.com/pin/1/" },
    { n: 2, source: "behance", title: "Cafe campaign", image: "https://i.pinimg.com/474x/b.jpg", link: "https://www.pinterest.com/pin/2/" },
    { n: 3, source: "higgsfield", title: "Paint Puddle", image: higgsfieldShotImage("e84f34f3"), link: "https://higgsfield.ai/marketing-studio" },
  ];

  it("briefs the director with the references, the standard, the brand and what was turned down", () => {
    const t = proposalInstruction({
      client: "Abu Saleh",
      request: "9 winter posts",
      count: 9,
      products: [{ name: "Hot chocolate", note: "a turquoise paper cup" }],
      brand: { colours: ["turquoise #63c7c9", "red #f0514a"], donts: "no cinnamon rolls with sahlab" },
      refs,
      avoid: ["Sahlab: Macro — a spoon"],
      language: "ar",
    });
    expect(t).toContain("1. Pinterest: Cocoa splash");
    expect(t).toContain("2. Behance: Cafe campaign");
    expect(t).toContain("3. Higgsfield: Paint Puddle");
    expect(t).toContain("Borrow mechanics, never pictures");
    // Seen on the first live run (1 Dec 2026): marshmallows and coconut nobody sells, and an insurer's logo drawn as a shadow in all nine posts.
    expect(t).toContain("An idea never adds a topping");
    expect(t).toContain("no idea draws the brand's logo");
    expect(t).toContain("THE CREATIVE STANDARD");
    expect(t).toContain("ALREADY PROPOSED AND TURNED DOWN");
    expect(t).toContain("- Sahlab: Macro — a spoon");
    expect(t).toContain("NEVER: no cinnamon rolls with sahlab");
    expect(t).toContain("ideas: exactly 9");
    expect(t).toContain("Arabic (Levantine");
  });

  const raw = {
    concept: "Warmth comes out of the cup",
    line: "Every post is one trick the drink itself plays.",
    look: "Turquoise and red alternate tile by tile.",
    ideas: [
      { product: "Hot chocolate", mechanic: "melt puddle", idea: "The cup stands in a glossy puddle of chocolate on a flat red backdrop, seen from a low three-quarter angle.", say: "الكاسة واقفة ببركة شوكولاتة", headline: "دفا من أول شفة", background: "strawberry red", ref: 3 },
      { product: "Sahlab", mechanic: "Frozen motion", idea: "Pistachio and cinnamon caught in mid-air as they fall onto the full cup on turquoise.", say: "", headline: "سحلب على أصوله", background: "turquoise", ref: 9 },
      { product: "x", mechanic: "Macro", idea: "too short", say: "", headline: "", background: "", ref: 0 },
      { product: "Chocolate Muffin", mechanic: "scale play", idea: "The muffin is a mountain and icing sugar falls on it like snow against a red backdrop.", say: "المافن جبل", headline: "ثلج بطعم سكر", background: "red", ref: 0 },
    ],
  };

  it("reads the proposal: known mechanics, real references, no more ideas than asked", () => {
    const p = parseProposal(raw, { request: "9 winter posts", count: 2, refs, at: 5 });
    expect(p.ideas).toHaveLength(2);
    expect(p.ideas[0]).toMatchObject({ n: 1, product: "Hot chocolate", mechanic: "Melt puddle", ref: 3, background: "strawberry red" });
    expect(p.ideas[1].ref).toBe(0);
    expect(p.ideas[1].say).toContain("Pistachio and cinnamon");
    expect(p.read).toEqual({ pinterest: 1, behance: 1, higgsfield: 1 });
    expect(readLine(p)).toBe("Read 1 on Pinterest, 1 from Behance and 1 Higgsfield template.");
    expect(readLine({ read: { pinterest: 0, behance: 0, higgsfield: 8 } })).toBe("Read 8 Higgsfield templates.");
    expect(readLine({ read: { pinterest: 0, behance: 0, higgsfield: 0 } })).toBe("No reference picture could be read this time.");
    const all = parseProposal(raw, { request: "r", count: 9, refs, at: 5 });
    expect(all.ideas.map((i) => i.product)).toEqual(["Hot chocolate", "Sahlab", "Chocolate Muffin"]);
    expect(all.ideas[2].mechanic).toBe("Scale play");
    expect(parseProposal(null, { request: "r", count: 9, refs: [], at: 1 }).ideas).toEqual([]);
  });

  it("hands the accepted ideas to the planner word for word, in order", () => {
    const p = parseProposal(raw, { request: "9 winter posts", count: 9, refs, at: 5 });
    const brief = briefWithIdeas("9 winter posts\n\nFor Abu Saleh, December 2026.", p);
    expect(brief.startsWith("9 winter posts\n\nFor Abu Saleh, December 2026.")).toBe(true);
    expect(brief).toContain("ACCEPTED IDEAS");
    expect(brief).toContain("Plan exactly these 3 posts");
    expect(brief).toContain("CONCEPT: Warmth comes out of the cup — Every post is one trick the drink itself plays.");
    expect(brief).toContain('POST 1. Product: Hot chocolate. Mechanic: Melt puddle. Idea: The cup stands in a glossy puddle of chocolate on a flat red backdrop, seen from a low three-quarter angle. Background: strawberry red. Headline: "دفا من أول شفة"');
    expect(brief.indexOf("POST 1.")).toBeLessThan(brief.indexOf("POST 2."));
    expect(brief.length).toBeLessThanOrEqual(5900);
    expect(ideaLine(p.ideas[0])).toContain("Hot chocolate: Melt puddle — The cup stands");
  });
});
