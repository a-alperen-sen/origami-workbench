// Layer ordering. For every pair of faces that overlap in the folded state we
// need to know which one is on top. Each such pair is a boolean variable, and
// "the paper doesn't pass through itself" becomes a set of clauses:
//
// - Crease:         faces joined by a crease have a fixed order (from M/V).
// - Taco-tortilla:  a face C lying across a folded crease between A and B
//                   cannot be sandwiched between A and B.
// - Taco-taco:      two folded creases on the same line, wrapping the same
//                   side, must nest or be disjoint, never interleave.
// - Transitivity:   three faces sharing a point cannot form a cycle.
//
// These are the constraints from Akitaya–Demaine–Ku, "Computing Flat-Folded
// States" (OSME 2024), restricted to patterns without flat (unfolded) edges.

import type { Clause } from "./sat";
import { solveSat } from "./sat";
import type { FoldedState } from "./fold";
import { apply } from "./fold";
import type { Graph } from "./graph";
import {
  type Box,
  EPS,
  type Vec,
  boundingBox,
  boxesOverlap,
  centroid,
  clipConvex,
  clipSegmentConvex,
  collinear,
  cross,
  dot,
  lerp,
  overlapArea,
  signedArea,
  strictlyInsideConvex,
  sub,
} from "./geom";

const AREA_EPS = 1e-10;

export interface LayerResult {
  /** Overlapping face pairs [i, j] with i < j. */
  pairs: [number, number][];
  /** Null when no valid layer order exists. */
  above: ((i: number, j: number) => boolean | undefined) | null;
  /** Faces bottom to top, for painting. Empty when unsolved. */
  drawOrder: number[];
  stats: { variables: number; clauses: number };
}

/** Bookkeeping that turns "face i is above face j" into SAT literals. */
class PairVariables {
  private ids = new Map<number, number>();
  readonly pairs: [number, number][] = [];
  constructor(private faceCount: number) {}

  private key(i: number, j: number) {
    return i * this.faceCount + j;
  }

  has(i: number, j: number): boolean {
    return this.ids.has(this.key(Math.min(i, j), Math.max(i, j)));
  }

  /** Literal meaning "face a is above face b". */
  above(a: number, b: number): number {
    const [i, j] = a < b ? [a, b] : [b, a];
    let id = this.ids.get(this.key(i, j));
    if (id === undefined) {
      this.pairs.push([i, j]);
      id = this.pairs.length;
      this.ids.set(this.key(i, j), id);
    }
    return a < b ? id : -id;
  }

  get count() {
    return this.pairs.length;
  }
}

interface FoldedCrease {
  edge: number;
  faces: [number, number];
  p: Vec;
  q: Vec;
}

export function solveLayers(g: Graph, folded: FoldedState): LayerResult {
  const n = g.faces.length;
  const polys = folded.polygons;
  const boxes: Box[] = polys.map(boundingBox);
  const vars = new PairVariables(n);
  const clauses: Clause[] = [];

  // Overlapping pairs.
  const overlaps: number[][] = polys.map(() => []);
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      if (!boxesOverlap(boxes[i], boxes[j])) continue;
      if (overlapArea(polys[i], polys[j]) > AREA_EPS) {
        vars.above(i, j);
        overlaps[i].push(j);
        overlaps[j].push(i);
      }
    }

  // Crease constraints. Looking at the paper from above: if face A shows its
  // front, a valley fold brings B up over A and a mountain fold tucks it under.
  // If A is flipped, everything is mirrored.
  const creases: FoldedCrease[] = [];
  g.edges.forEach((edge, e) => {
    if (edge.kind === "B") return;
    const [a, b] = edge.faces;
    if (a < 0 || b < 0) return;
    const bOnTop = (edge.kind === "V") !== folded.flipped[a];
    clauses.push([vars.above(bOnTop ? b : a, bOnTop ? a : b)]);
    const t = folded.transforms[a];
    creases.push({ edge: e, faces: [a, b], p: apply(t, g.vertices[edge.v[0]]), q: apply(t, g.vertices[edge.v[1]]) });
  });

  // Taco-tortilla: [C above A] ⇔ [C above B].
  for (const cr of creases) {
    const [a, b] = cr.faces;
    for (let c = 0; c < n; c++) {
      if (c === a || c === b) continue;
      const span = clipSegmentConvex(cr.p, cr.q, polys[c]);
      if (!span || span[1] - span[0] < EPS) continue;
      const mid = lerp(cr.p, cr.q, (span[0] + span[1]) / 2);
      if (!strictlyInsideConvex(mid, polys[c])) continue; // only touches C's boundary
      const x = vars.above(c, a);
      const y = vars.above(c, b);
      clauses.push([-x, y], [x, -y]);
    }
  }

  // Taco-taco: let between(X) = [X above A] xor [X above B]. Interleaving
  // means exactly one of C, D lies between A and B, so require
  // [C>A] ⊕ [C>B] ⊕ [D>A] ⊕ [D>B] = 0, i.e. forbid every odd-parity assignment.
  for (let i = 0; i < creases.length; i++) {
    for (let j = i + 1; j < creases.length; j++) {
      const c1 = creases[i];
      const c2 = creases[j];
      const [a, b] = c1.faces;
      const [c, d] = c2.faces;
      if (new Set([a, b, c, d]).size < 4) continue;
      if (!collinear(c1.p, c1.q, c2.p, c2.q) || !segmentsOverlap(c1, c2)) continue;
      const dir = sub(c1.q, c1.p);
      const side = (f: number) => Math.sign(cross(dir, sub(centroid(polys[f]), c1.p)));
      if (side(a) !== side(c)) continue; // the two tacos open to opposite sides
      const lits = [vars.above(c, a), vars.above(c, b), vars.above(d, a), vars.above(d, b)];
      for (let mask = 0; mask < 16; mask++) {
        if (popcount(mask) % 2 === 0) continue;
        // Clause that is false exactly under this assignment.
        clauses.push(lits.map((lit, k) => (mask & (1 << k) ? -lit : lit)));
      }
    }
  }

  // Transitivity over triples that share a region.
  for (let i = 0; i < n; i++) {
    for (const j of overlaps[i]) {
      if (j <= i) continue;
      for (const k of overlaps[j]) {
        if (k <= j || !vars.has(i, k)) continue;
        const ij = clipConvex(polys[i], polys[j]);
        if (ij.length < 3 || Math.abs(signedArea(clipConvex(ij, polys[k]))) <= AREA_EPS) continue;
        const [x, y, z] = [vars.above(i, j), vars.above(j, k), vars.above(k, i)];
        clauses.push([-x, -y, -z], [x, y, z]);
      }
    }
  }

  const stats = { variables: vars.count, clauses: clauses.length };
  const solution = solveSat(vars.count, clauses);
  if (!solution) return { pairs: vars.pairs, above: null, drawOrder: [], stats };

  const above = (a: number, b: number): boolean | undefined => {
    if (!vars.has(a, b)) return undefined;
    const lit = vars.above(a, b);
    return lit > 0 ? solution[lit] === 1 : solution[-lit] === -1;
  };
  return { pairs: vars.pairs, above, drawOrder: paintOrder(n, vars.pairs, above), stats };
}

function segmentsOverlap(c1: FoldedCrease, c2: FoldedCrease): boolean {
  const d = sub(c1.q, c1.p);
  const l2 = dot(d, d);
  const t1 = dot(sub(c2.p, c1.p), d) / l2;
  const t2 = dot(sub(c2.q, c1.p), d) / l2;
  const lo = Math.max(0, Math.min(t1, t2));
  const hi = Math.min(1, Math.max(t1, t2));
  return (hi - lo) * Math.sqrt(l2) > EPS;
}

function popcount(x: number): number {
  let c = 0;
  for (; x; x &= x - 1) c++;
  return c;
}

/**
 * Topological sort of the "above" relation (Kahn's algorithm), bottom first.
 * A cycle can survive among faces that overlap pairwise but share no common
 * point; painting can't represent that, so we break it arbitrarily.
 */
function paintOrder(n: number, pairs: [number, number][], above: (a: number, b: number) => boolean | undefined): number[] {
  const higher: number[][] = Array.from({ length: n }, () => []);
  const indegree = new Array(n).fill(0);
  for (const [i, j] of pairs) {
    const [lo, hi] = above(i, j) ? [j, i] : [i, j];
    higher[lo].push(hi);
    indegree[hi]++;
  }
  const order: number[] = [];
  const placed = new Array(n).fill(false);
  while (order.length < n) {
    let f = indegree.findIndex((d, i) => d === 0 && !placed[i]);
    if (f < 0) f = placed.findIndex((p) => !p); // cycle: force one face out
    placed[f] = true;
    order.push(f);
    for (const h of higher[f]) indegree[h]--;
  }
  return order;
}
