import { describe, expect, it } from "vitest";
import { type Crease, normalize } from "../src/core/cp";
import { buildGraph } from "../src/core/graph";
import { checkVertices } from "../src/core/checks";
import { analyze } from "../src/core/pipeline";
import { solveSat } from "../src/core/sat";
import { fromFold, toFold } from "../src/core/fold-format";
import { EXAMPLES } from "../src/core/examples";
import { dist, near, vec } from "../src/core/geom";
import { apply } from "../src/core/fold";

const crease = (ax: number, ay: number, bx: number, by: number, kind: Crease["kind"]): Crease => ({
  a: vec(ax, ay),
  b: vec(bx, by),
  kind,
});

describe("normalize", () => {
  it("splits crossing creases", () => {
    const out = normalize([crease(0, 0, 1, 1, "V"), crease(0, 1, 1, 0, "M")]);
    expect(out).toHaveLength(4);
  });

  it("lets a later crease reassign an overlapping one", () => {
    const out = normalize([crease(0, 0.5, 1, 0.5, "V"), crease(0.25, 0.5, 0.75, 0.5, "M")]);
    expect(out.map((c) => c.kind).sort()).toEqual(["M", "V", "V"]);
  });

  it("re-merges pieces once the crossing crease is gone", () => {
    const split = normalize([crease(0, 0.5, 1, 0.5, "V"), crease(0.5, 0, 0.5, 1, "M")]);
    const remaining = split.filter((c) => c.kind === "V");
    expect(normalize(remaining)).toHaveLength(1);
  });

  it("clips to the paper and drops creases on its edge", () => {
    expect(normalize([crease(-1, 0.5, 2, 0.5, "V")])[0].a.x).toBeCloseTo(0);
    expect(normalize([crease(0, 0, 1, 0, "V")])).toHaveLength(0);
  });
});

describe("graph and checks", () => {
  it("finds faces of a crossed square", () => {
    const g = buildGraph(normalize([crease(0, 0, 1, 1, "V"), crease(0, 1, 1, 0, "M")]));
    expect(g.faces).toHaveLength(4);
  });

  it("flags Maekawa violations", () => {
    // Four valleys at one vertex: angles are fine, M - V = -4.
    const g = buildGraph(normalize([crease(0, 0, 1, 1, "V"), crease(0, 1, 1, 0, "V")]));
    const [check] = checkVertices(g);
    expect(check.kawasaki).toBe(true);
    expect(check.maekawa).toBe(false);
  });

  it("flags Kawasaki violations", () => {
    const creases = [crease(0, 0, 0.5, 0.5, "V"), crease(0.5, 0.5, 1, 0.3, "M"), crease(0.5, 0.5, 0.5, 1, "M"), crease(0.5, 0.5, 0, 0.6, "M")];
    const [check] = checkVertices(buildGraph(normalize(creases)));
    expect(check.kawasaki).toBe(false);
  });
});

describe("sat", () => {
  it("solves and refutes small instances", () => {
    expect(solveSat(2, [[1, 2], [-1], [-2, 1]])).toBeNull();
    const s = solveSat(3, [[1, 2], [-1], [2, 3], [-3]])!;
    expect([s[1], s[2], s[3]]).toEqual([-1, 1, -1]);
  });
});

describe("folding", () => {
  it("folds a single valley so the moving half lands on top", () => {
    const a = analyze(normalize([crease(0, 0.5, 1, 0.5, "V")]));
    expect(a.problem).toBeNull();
    const { faces } = a.graph;
    const top = faces.findIndex((f) => f.some((v) => a.graph.vertices[v].y === 1));
    const bottom = 1 - top;
    // The root face is the one containing the paper's center (an edge here), so check the relation instead.
    const flipped = a.folded!.flipped;
    expect(flipped.filter(Boolean)).toHaveLength(1);
    const mover = flipped[top] ? top : bottom;
    expect(a.layers!.above!(mover, 1 - mover)).toBe(true);
  });

  it("puts a mountain fold underneath", () => {
    const a = analyze(normalize([crease(0, 0.5, 1, 0.5, "M")]));
    const mover = a.folded!.flipped.indexOf(true);
    expect(a.layers!.above!(mover, 1 - mover)).toBe(false);
  });

  it("accepts two flaps folded over each other", () => {
    const ok = analyze(normalize([crease(0.25, 0, 0.25, 1, "V"), crease(0.75, 0, 0.75, 1, "V")]));
    expect(ok.problem).toBeNull();
  });

  it("rejects a locally fine but globally impossible pattern", () => {
    // Valleys at x = 0.4 and 0.5: each flap lands across the other's fold, so
    // whichever flap is on top, the other is trapped inside its taco.
    const bad = analyze(normalize([crease(0.4, 0, 0.4, 1, "V"), crease(0.5, 0, 0.5, 1, "V")]));
    expect(bad.checks.every((c) => c.maekawa && c.kawasaki)).toBe(true);
    expect(bad.problem).toMatch(/layer order/);
  });

  for (const ex of EXAMPLES) {
    it(`solves example: ${ex.name}`, () => {
      const a = analyze(normalize(ex.creases()));
      expect(a.problem).toBeNull();
    });
  }
});

describe("bird base", () => {
  it("puts petal tips and leg tips a full side length apart", () => {
    const a = analyze(normalize(EXAMPLES.find((e) => e.name === "Bird base")!.creases()));
    const corners = [vec(0, 0), vec(1, 0), vec(1, 1), vec(0, 1)].map((p) => {
      const v = a.graph.vertices.findIndex((q) => near(q, p));
      const f = a.graph.faces.findIndex((face) => face.includes(v));
      return apply(a.folded!.transforms[f], p);
    });
    const span = Math.max(...corners.flatMap((p) => corners.map((q) => dist(p, q))));
    expect(span).toBeCloseTo(1, 6);
  });
});

describe("FOLD format", () => {
  it("round-trips a pattern", () => {
    const creases = EXAMPLES[1].creases();
    const back = fromFold(JSON.parse(JSON.stringify(toFold(normalize(creases)))));
    expect(back).toHaveLength(normalize(creases).length);
  });
});
