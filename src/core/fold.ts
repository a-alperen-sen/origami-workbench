// Folded geometry. In a flat fold every face ends up moved by an isometry
// (rotation/translation, possibly with a reflection). Crossing a crease
// reflects across that crease, so a face's isometry is the composition of the
// reflections along any path of faces from a fixed root face. Kawasaki's
// theorem is exactly what makes this path-independent.

import type { Graph } from "./graph";
import { type Vec, orientPositive, strictlyInsideConvex, vec } from "./geom";

/** x' = a x + c y + e,  y' = b x + d y + f  (same layout as SVG's matrix()). */
export interface Affine {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

export const IDENTITY: Affine = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

export function apply(m: Affine, p: Vec): Vec {
  return vec(m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f);
}

/** m ∘ n: apply n first, then m. */
export function compose(m: Affine, n: Affine): Affine {
  return {
    a: m.a * n.a + m.c * n.b,
    b: m.b * n.a + m.d * n.b,
    c: m.a * n.c + m.c * n.d,
    d: m.b * n.c + m.d * n.d,
    e: m.a * n.e + m.c * n.f + m.e,
    f: m.b * n.e + m.d * n.f + m.f,
  };
}

/**
 * Reflection across the line through p and q. With unit direction u, the
 * linear part is 2uuᵀ - I; translating so p is fixed gives the offset.
 */
export function reflection(p: Vec, q: Vec): Affine {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const l2 = dx * dx + dy * dy;
  const a = (dx * dx - dy * dy) / l2;
  const b = (2 * dx * dy) / l2;
  // Linear part [[a, b], [b, -a]]; choose the offset so that p maps to p.
  return { a, b, c: b, d: -a, e: p.x - (a * p.x + b * p.y), f: p.y - (b * p.x - a * p.y) };
}

export const isFlipped = (m: Affine): boolean => m.a * m.d - m.b * m.c < 0;

function closeAffine(m: Affine, n: Affine, tol = 1e-6): boolean {
  return (["a", "b", "c", "d", "e", "f"] as const).every((k) => Math.abs(m[k] - n[k]) < tol);
}

export interface FoldedState {
  transforms: Affine[];
  /** Face polygons after folding, positively oriented. */
  polygons: Vec[][];
  /** True if the face shows its back side (an odd number of reflections). */
  flipped: boolean[];
  /** False if some crease's two faces disagree about where it went. */
  consistent: boolean;
}

/** The face containing the center of the paper stays put, so the result sits where the paper was. */
function rootFace(g: Graph): number {
  const center = vec(0.5, 0.5);
  const i = g.faces.findIndex((f) => strictlyInsideConvex(center, f.map((v) => g.vertices[v]), 0));
  return i >= 0 ? i : 0;
}

export function foldGraph(g: Graph): FoldedState {
  const transforms: (Affine | null)[] = g.faces.map(() => null);
  const root = rootFace(g);
  transforms[root] = IDENTITY;
  const queue = [root];
  while (queue.length > 0) {
    const f = queue.shift()!;
    for (const e of g.faceEdges[f]) {
      const edge = g.edges[e];
      if (edge.kind === "B") continue;
      const nb = edge.faces[0] === f ? edge.faces[1] : edge.faces[0];
      if (nb < 0 || transforms[nb]) continue;
      const [p, q] = edge.v.map((v) => g.vertices[v]);
      transforms[nb] = compose(transforms[f]!, reflection(p, q));
      queue.push(nb);
    }
  }

  const ts = transforms.map((t) => t ?? IDENTITY); // unreachable faces only occur in invalid patterns
  let consistent = transforms.every((t) => t !== null);
  for (const edge of g.edges) {
    if (edge.kind === "B" || edge.faces.includes(-1)) continue;
    const [p, q] = edge.v.map((v) => g.vertices[v]);
    const expected = compose(ts[edge.faces[0]], reflection(p, q));
    if (!closeAffine(expected, ts[edge.faces[1]])) consistent = false;
  }

  return {
    transforms: ts,
    polygons: g.faces.map((face, i) => orientPositive(face.map((v) => apply(ts[i], g.vertices[v])))),
    flipped: ts.map(isFlipped),
    consistent,
  };
}

