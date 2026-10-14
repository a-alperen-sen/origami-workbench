// The crease pattern as the user edits it: a list of creases on the unit square.
// The paper boundary is implicit. After `normalize`, creases meet only at their
// endpoints, so each crease is exactly one edge of the planar graph.

import { EPS, type Vec, clipSegmentConvex, collinear, distToSegment, lerp, near, projectParam, segmentIntersection, vec } from "./geom";

/** M = mountain, V = valley, F = flat/auxiliary (drawn but never folded). */
export type Assignment = "M" | "V" | "F";

export interface Crease {
  a: Vec;
  b: Vec;
  kind: Assignment;
}

export const UNIT_SQUARE: Vec[] = [vec(0, 0), vec(1, 0), vec(1, 1), vec(0, 1)]; // positively oriented

export function onBoundary(p: Vec): boolean {
  return p.x < EPS || p.y < EPS || p.x > 1 - EPS || p.y > 1 - EPS;
}

/** Shares nearly-equal points so that every vertex has exactly one coordinate object. */
export class PointPool {
  readonly points: Vec[] = [];

  /** Index of the pooled point near p, adding p if there is none. */
  index(p: Vec): number {
    // Linear scan is fine for the few hundred vertices a hand-made CP has.
    const i = this.points.findIndex((q) => near(p, q));
    if (i >= 0) return i;
    this.points.push(p);
    return this.points.length - 1;
  }

  get(p: Vec): Vec {
    return this.points[this.index(p)];
  }
}

/** Clip a crease to the paper; drop it if nothing (or only a boundary edge) remains. */
function clipToPaper(c: Crease): Crease | null {
  const span = clipSegmentConvex(c.a, c.b, UNIT_SQUARE);
  if (!span) return null;
  const a = lerp(c.a, c.b, span[0]);
  const b = lerp(c.a, c.b, span[1]);
  if (near(a, b)) return null;
  const mid = lerp(a, b, 0.5);
  if (onBoundary(mid) && onBoundary(a) && onBoundary(b)) return null; // lies along the edge of the paper
  return { a, b, kind: c.kind };
}

/**
 * Canonical form of a crease list:
 * 1. clip to the paper,
 * 2. split every crease wherever another crease touches or crosses it,
 * 3. drop duplicates (later creases win, so drawing over a crease reassigns it),
 * 4. re-join collinear pieces of the same kind meeting at a vertex nothing else uses.
 */
export function normalize(input: Crease[]): Crease[] {
  const creases = input.map(clipToPaper).filter((c): c is Crease => c !== null);

  // Step 2: collect split parameters along each crease.
  const cuts: number[][] = creases.map(() => [0, 1]);
  for (let i = 0; i < creases.length; i++) {
    for (let j = i + 1; j < creases.length; j++) {
      const p = creases[i];
      const q = creases[j];
      if (collinear(p.a, p.b, q.a, q.b)) {
        // Overlapping collinear creases split each other at their endpoints.
        for (const e of [q.a, q.b]) if (distToSegment(e, p.a, p.b) < EPS) cuts[i].push(projectParam(e, p.a, p.b));
        for (const e of [p.a, p.b]) if (distToSegment(e, q.a, q.b) < EPS) cuts[j].push(projectParam(e, q.a, q.b));
        continue;
      }
      const hit = segmentIntersection(p.a, p.b, q.a, q.b);
      if (hit) {
        cuts[i].push(hit.t);
        cuts[j].push(hit.u);
      }
    }
  }

  const pool = new PointPool();
  const pieces = new Map<string, Crease>(); // keyed by unordered endpoint indices
  creases.forEach((c, i) => {
    const ts = cuts[i].sort((x, y) => x - y);
    for (let k = 0; k + 1 < ts.length; k++) {
      const ia = pool.index(lerp(c.a, c.b, ts[k]));
      const ib = pool.index(lerp(c.a, c.b, ts[k + 1]));
      if (ia === ib) continue;
      const key = ia < ib ? `${ia},${ib}` : `${ib},${ia}`;
      pieces.delete(key); // re-insert so iteration order reflects recency
      pieces.set(key, { a: pool.points[ia], b: pool.points[ib], kind: c.kind });
    }
  });

  return mergeCollinear([...pieces.values()], pool);
}

/** Step 4 of `normalize`: undo splits that no longer separate anything. */
function mergeCollinear(creases: Crease[], pool: PointPool): Crease[] {
  let changed = true;
  while (changed) {
    changed = false;
    const incident = new Map<number, number[]>();
    creases.forEach((c, i) => {
      for (const p of [c.a, c.b]) {
        const v = pool.index(p);
        incident.set(v, [...(incident.get(v) ?? []), i]);
      }
    });
    for (const [v, list] of incident) {
      if (list.length !== 2 || onBoundary(pool.points[v])) continue;
      const [c1, c2] = list.map((i) => creases[i]);
      const p = pool.points[v];
      const far1 = c1.a === p ? c1.b : c1.a;
      const far2 = c2.a === p ? c2.b : c2.a;
      if (c1.kind !== c2.kind || !collinear(far1, p, p, far2)) continue;
      // The two pieces continue straight through an otherwise unused vertex.
      creases = creases.filter((_, i) => i !== list[0] && i !== list[1]);
      creases.push({ a: far1, b: far2, kind: c1.kind });
      changed = true;
      break;
    }
  }
  return creases;
}

/** Index of the crease nearest to p within `radius`, or -1. */
export function nearestCrease(creases: Crease[], p: Vec, radius: number): number {
  let best = -1;
  let bestDist = radius;
  creases.forEach((c, i) => {
    const d = distToSegment(p, c.a, c.b);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return best;
}
