import { describe, expect, it } from "vitest";
import { briefPlanInstruction } from "../shared/campaign";
import { memoryLine } from "../shared/brandMemory";
import { buildPostPrompt, gridIdeasInstruction, ideasInstruction, physicalSenseRule, planPhysicalSense, withPlanRule, type IdeasRequest, type PostBrief } from "../shared/posts";
import { FLAG_LABEL, fixNote, isHardFlag, lessonLine, parsePostReview, POST_REVIEW_SCHEMA, postReviewInstruction, preflightInstruction, type ReviewContext } from "../shared/qa";

/**
 * "These are stupid things" (27 Nov 2026): a filled drink cup lying tilted on a paddle (its grid
 * tile had a capped bottle lying there) and a cup poured out into a plate. Prevention in the plan
 * and in the picture prompt, and a hard review kind, "physics", for what still gets through.
 */

const brief: PostBrief = {
  post: true,
  index: 1,
  type: "product",
  title: "Mango on the paddle",
  brief: "The mango shake on a wooden paddle beside orange sunglasses.",
  palette: [],
  style: "",
  theme: "",
  format: "4:5",
  ref: "",
  refIsSource: false,
  hasProduct: true,
  product: "a clear cup filled with a mango drink, open at the top",
};

const request: IdeasRequest = {
  clientName: "Juice shop",
  tone: "",
  dos: "",
  donts: "",
  language: "en",
  palette: [],
  style: "",
  themeTitle: "",
  themeDirection: "",
  products: ["mango shake"],
  productNotes: { "mango shake": "a clear cup filled with a mango drink, open at the top" },
  month: "2026-11",
  count: 9,
  notes: "",
} as IdeasRequest;

const ctx: ReviewContext = { products: 1, productNotes: ["a filled cup"], type: "product", people: [] };
const paragraph = (text: string, start: string) => text.split("\n\n").find((p) => p.startsWith(start)) ?? "";
const line = (text: string, start: string) => text.split("\n").find((p) => p.startsWith(start)) ?? "";

describe("1. the plan adapts the tile's composition to the product", () => {
  it("the grid planner is told that a filled open cup always stands, and what to do with a tile's lying bottle", () => {
    const rule = paragraph(gridIdeasInstruction(request), "PHYSICAL SENSE");
    expect(rule).toBe(planPhysicalSense("tile"));
    expect(rule).toContain("the tile's composition is adapted to how THIS product physically exists and is really served, never copied onto it");
    expect(rule).toContain("A filled open cup, glass, bowl or plate of food always stands upright and full; it is never laid on its side, tilted, turned over, emptied, poured out or spilled, and never balanced where it could not stand.");
    expect(rule).toContain("Only a closed container (a capped bottle, a sealed box, a can) may lie down or be held at an angle.");
    expect(rule).toContain("Pouring is allowed only INTO the product");
    expect(rule).toContain("never the product being poured away");
    expect(rule).toContain("keep the tile's layout, colours and props and stand the product up in it");
    // It sits with the tile rules, before the posts are asked for.
    const text = gridIdeasInstruction(request);
    expect(text.indexOf("MATCH EACH TILE")).toBeLessThan(text.indexOf("PHYSICAL SENSE"));
    expect(text.indexOf("PHYSICAL SENSE")).toBeLessThan(text.indexOf("Then write the 9 posts"));
  });

  it("a month planned from reference shots gets the same rule for its shots; a month without products gets none", () => {
    expect(paragraph(ideasInstruction(request), "PHYSICAL SENSE")).toBe(planPhysicalSense("shot"));
    expect(planPhysicalSense("shot")).toContain("keep the reference shot's layout, colours and props and stand the product up in it");
    expect(ideasInstruction({ ...request, products: [], productNotes: {} })).not.toContain("PHYSICAL SENSE");
  });

  it("Quick Campaign: the rule is set before the planner's closing line, and an effect the brief asks for stays", () => {
    const base = briefPlanInstruction({ client: "Juice shop", brief: "Three posts on the mango shake.", month: "2026-11", products: [{ name: "mango shake", note: "a filled open cup" }], references: 1, brand: {}, language: "en", existing: 0 });
    const text = withPlanRule(base, planPhysicalSense("brief"));
    const parts = text.split("\n\n");
    expect(parts.at(-1)).toMatch(/^Return ONLY JSON/);
    expect(parts.at(-2)).toBe(planPhysicalSense("brief"));
    expect(parts.filter((p) => p.startsWith("PHYSICAL SENSE"))).toHaveLength(1);
    // Nothing else of the planner's instruction changed.
    expect(parts.filter((_, i) => i !== parts.length - 2).join("\n\n")).toBe(base);
    const rule = planPhysicalSense("brief");
    expect(rule).toContain("Unless the brief's own words ask for the effect or its reference clearly stages it on purpose (a splash, a pour of the drink's own liquid, an ingredient or the product in the air)");
    expect(rule).toContain("always stands upright and full");
    expect(rule).toContain("keep the reference's layout, colours and props and stand the product up in it");
    // An instruction without a closing line gets the rule at its end.
    expect(withPlanRule("One.\n\nTwo.", "RULE")).toBe("One.\n\nTwo.\n\nRULE");
  });
});

describe("2. the picture prompt", () => {
  it("every post that shows a product carries PHYSICAL SENSE, once, right after the handling rule", () => {
    const prompt = buildPostPrompt(brief);
    const rule = paragraph(prompt, "PHYSICAL SENSE");
    expect(rule).toBe(physicalSenseRule());
    expect(prompt.split("PHYSICAL SENSE:")).toHaveLength(2);
    expect(prompt.indexOf("TRUE SIZE AND GRIP")).toBeLessThan(prompt.indexOf("PHYSICAL SENSE"));
    expect(rule).toContain("A filled open cup, glass, bowl or plate of food stands upright and full: never on its side, tilted, turned over, emptied, poured out or spilled, never balanced where it could not stand.");
    expect(rule).toContain("Only a closed container (a capped bottle, a sealed box, a can) may lie down or be held at an angle.");
    expect(rule).toContain("A pour goes only INTO the product (a sauce onto a dessert) and only when the idea asks for it; the product is never poured away.");
    expect(rule).toContain("Liquids stay inside their container.");
    expect(rule).toContain("Nothing floats without a visible reason unless the idea asks for a deliberate levitation shot.");
    expect(rule).toContain("Each product appears once unless the idea asks for several.");
    expect(rule).toContain("Hands hold things the way a person would.");
    // Compact: the prompts are already long.
    expect(rule.length).toBeLessThan(760);
  });

  it("a grid tile only lends its layout: where it lays its product down, this product stands up in it", () => {
    const tiled = buildPostPrompt({ ...brief, tileKey: "styles/grid-9-tile-3.jpg", grid: "A sunny feed.", tile: "Tile 3 (row 1, col 3): a bottle on a paddle. Product: a capped bottle lying on the paddle." });
    const rule = paragraph(tiled, "PHYSICAL SENSE");
    expect(rule).toBe(physicalSenseRule({ tile: true }));
    expect(rule).toContain("The tile shows the reference's own container: where it lies down, is tilted or poured and this product cannot take that pose, keep the tile's layout, colours and props and stand this product up in it.");
    expect(rule).toContain("Each product appears once unless the idea or its tile asks for several.");
  });

  it("a picked style, a campaign reference and a reference attached to the take keep what they stage on purpose", () => {
    for (const staged of [{ styleKey: "styles/s-42.jpg", shot: "The cup is tilted and its drink streams out." }, { styleKey: "styles/brief-7.jpg", campaign: { ingredients: "mango" } }, { editRef: { key: "u/b/ref.jpg" } }] as Partial<PostBrief>[]) {
      const rule = paragraph(buildPostPrompt({ ...brief, ...staged }), "PHYSICAL SENSE");
      expect(rule).toBe(physicalSenseRule({ staged: true }));
      expect(rule).toContain("what the picked style or the designer's reference stages on purpose (its pour, its splash, a product in the air, its copies) stays as shown");
      expect(rule).toContain("a filled open cup, glass, bowl or plate of food that the style does not pour stands upright and full, never on its side, emptied or spilled");
    }
  });

  it("a post without a product, and a typographic background, carry no such rule", () => {
    expect(buildPostPrompt({ ...brief, hasProduct: false, product: undefined, type: "tip" })).not.toContain("PHYSICAL SENSE");
    expect(buildPostPrompt({ ...brief, design: "background", shot: "cream paper" })).not.toContain("PHYSICAL SENSE");
  });

  it("the reading before paying stands a filled cup up in the scene, whatever the tile shows", () => {
    const pre = preflightInstruction({ client: "Juice shop", scene: "The cup lies on its side on a paddle.", products: ["a filled open cup"], people: [], reference: "tile", lessons: [] });
    const staging = line(pre, "- staging:");
    expect(staging).toContain("a filled open cup, glass, bowl or plate of food stands upright and full, never lying on its side, tilted, turned over, emptied or poured out, even where the tile or the reference shows its own container that way");
    expect(staging).toContain("the scene is written again with the product standing up in the same layout");
    // A picked style and a campaign reference keep their own staging rules.
    expect(line(preflightInstruction({ client: "Juice shop", scene: "x", products: ["a cup"], people: [], reference: "style", lessons: [] }), "- staging:")).not.toContain("stands upright and full");
  });
});

describe("3. the review's hard kind: physics", () => {
  it("is asked for, required, and labelled for people", () => {
    expect((POST_REVIEW_SCHEMA.properties as Record<string, unknown>).physics).toEqual({ type: "string" });
    expect(POST_REVIEW_SCHEMA.required).toContain("physics");
    expect(FLAG_LABEL.physics).toBe("Does not make physical sense");
    expect(isHardFlag({ kind: "physics" })).toBe(true);
    expect(isHardFlag({ kind: "staging" })).toBe(false);
  });

  it("is judged on what is seen, strictly, and names the faults", () => {
    const ask = line(postReviewInstruction(ctx), "physics:");
    expect(ask).toContain("judge only what is SEEN in the picture, strictly: clear cases only, and \"\" when in doubt");
    expect(ask).toContain("a filled open cup, glass, bowl or dish lying on its side, tilted over, upside down, poured out or spilled");
    expect(ask).toContain("liquid outside its container");
    expect(ask).toContain("an object floating or balancing where nothing could hold it");
    expect(ask).toContain("a product cut through, melted into another object or duplicated by mistake");
    expect(ask).toContain("a hand gripping it with the wrong number of fingers");
    expect(ask).toContain("A closed container (a capped bottle, a sealed box, a can) lying down or held at an angle is fine.");
    expect(ask).toContain("A pour INTO the product (a sauce onto a dessert) is never a fault.");
  });

  it("never blames what the post's idea asks for", () => {
    const ask = line(postReviewInstruction({ ...ctx, idea: "The cup floats above the table with a splash of mango." }), "physics:");
    expect(ask).toContain("Whatever the post's idea (above) itself asks for (a deliberate splash, a pour INTO the product, a product in the air, mounted on a sign or given wheels, several copies, a surreal scene) is intended and never a fault.");
  });

  it("does not overlap staging: staging is what is possible but unusual, physics what cannot be", () => {
    const text = postReviewInstruction(ctx);
    const staging = line(text, "staging:");
    expect(staging).toContain("an arrangement that is possible but is not how the product is usually served or arranged");
    expect(staging).toContain("What is physically impossible, spilled or poured out is NOT staging: it belongs to physics (below) and is never repeated here.");
    // Floating and balancing moved from staging to physics.
    expect(staging.split("THE IDEA")[0]).not.toMatch(/floating|balanced where nothing holds/);
    expect(line(text, "physics:")).toContain("An arrangement that is unusual but possible is staging, never physics.");
    expect(text.indexOf("staging:")).toBeLessThan(text.indexOf("physics:"));
  });

  it("a picked style and a campaign reference stage their pour on purpose: only what no staging explains is a fault", () => {
    for (const r of [{ ...ctx, style: "The cup is tilted and its drink streams out." }, { ...ctx, campaignStaging: true }]) {
      const ask = line(postReviewInstruction(r), "physics:");
      expect(ask).toContain("its splash, its pour (also out of the product's own open cup), an open cup, a floating ingredient, a product in the air and several copies of the product are deliberate and never a fault");
      expect(ask).toContain("a product cut through, melted into another object or fused with its copy, a product doing what its material cannot do, or a hand gripping it with the wrong number of fingers");
      expect(ask).not.toContain("lying on its side");
    }
  });

  it("is parsed into a flag with its words; an empty or 'none' answer is no flag", () => {
    const clean = { productSame: true, productIssue: "", sizeRight: true, invented: "", text: "", bag: false, foreign: [], people: "", tile: "", aiLook: "", staging: "", idea: "", brand: "", faces: [] };
    expect(parsePostReview({ ...clean, physics: "the filled cup lies on its side on the paddle" }, ctx)).toEqual([{ kind: "physics", text: "Does not make physical sense: the filled cup lies on its side on the paddle" }]);
    expect(parsePostReview({ ...clean, physics: "" }, ctx)).toEqual([]);
    expect(parsePostReview({ ...clean, physics: "None." }, ctx)).toEqual([]);
    expect(parsePostReview(clean, ctx)).toEqual([]);
    // A picture without a product can be physically wrong too (a prop).
    expect(parsePostReview({ ...clean, physics: "the bowl floats" }, { products: 0 }).map((f) => f.kind)).toEqual(["physics"]);
    // Physics and staging are told apart: one holds the picture, the other is a remark.
    const both = parsePostReview({ ...clean, physics: "the drink is poured out into a plate", staging: "the cup stands on a book" }, ctx);
    expect(both.map((f) => [f.kind, isHardFlag(f)])).toEqual([
      ["physics", true],
      ["staging", false],
    ]);
  });

  it("is fixed with a precise note, and remembered as a rule that does not describe the wrong picture", () => {
    const note = fixNote([{ kind: "physics", text: "Does not make physical sense: the filled cup lies on its side on the paddle" }]);
    expect(note).toBe(
      "FRESH TAKE: Make it physically right, exactly as it is really served: a filled cup, glass, bowl or dish stands upright and full on the surface or in a hand; nothing lies on its side, is tilted, poured out or spilled; liquids stay inside their container; nothing floats or balances where it could not; the product appears once, whole; every hand has five fingers (Does not make physical sense: the filled cup lies on its side on the paddle).",
    );
    const lesson = lessonLine("physics", "Does not make physical sense: the filled cup lies on its side on the paddle");
    expect(lesson).toBe(
      "Physical sense: an earlier picture showed something that cannot be, or that nobody would serve. Filled cups, glasses, bowls and dishes stand upright and full; liquids stay inside their container; nothing floats, balances impossibly, is cut through or duplicated by mistake.",
    );
    expect(memoryLine("lesson", "physics", "Does not make physical sense: the cup lies on a paddle")).toBe(lesson);
    // The lesson reaches the next picture's prompt as one of the client's remembered mistakes.
    expect(buildPostPrompt({ ...brief, lessons: [lesson] })).toContain(`- ${lesson}`);
  });
});
