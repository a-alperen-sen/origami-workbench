// 2D geometry primitives. Paper coordinates live in the unit square [0,1]^2,
// with y pointing down (same as SVG), so everything renders without flips.

export interface Vec {
  x: number;
  y: number;
}

/** Distance below which two points are considered equal. */
export const EPS = 1e-8;

export const vec = (x: number, y: number): Vec => ({ x, y });
export const add = (a: Vec, b: Vec): Vec => vec(a.x + b.x, a.y + b.y);
export const sub = (a: Vec, b: Vec): Vec => vec(a.x - b.x, a.y - b.y);
export const scale = (a: Vec, s: number): Vec => vec(a.x * s, a.y * s);
export const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y;
/** z-component of the 3D cross product; > 0 when b is counter-clockwise from a (in y-up terms). */
export const cross = (a: Vec, b: Vec): number => a.x * b.y - a.y * b.x;
export const len = (a: Vec): number => Math.hypot(a.x, a.y);
export const dist = (a: Vec, b: Vec): number => len(sub(a, b));
export const near = (a: Vec, b: Vec, eps = EPS): boolean => dist(a, b) < eps;
export const lerp = (a: Vec, b: Vec, t: number): Vec => vec(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
export const angle = (a: Vec): number => Math.atan2(a.y, a.x);

/** Parameter t of the projection of p onto the line a + t(b - a). */
export function projectParam(p: Vec, a: Vec, b: Vec): number {
  const d = sub(b, a);
  return dot(sub(p, a), d) / dot(d, d);
}

/** Distance from p to the closed segment ab. */
export function distToSegment(p: Vec, a: Vec, b: Vec): number {
  const t = Math.min(1, Math.max(0, projectParam(p, a, b)));
  return dist(p, lerp(a, b, t));
}

/** Perpendicular distance from p to the infinite line through a and b. */
export function distToLine(p: Vec, a: Vec, b: Vec): number {
  return Math.abs(cross(sub(b, a), sub(p, a))) / dist(a, b);
}

/**
 * Intersection parameters (t on ab, u on cd) of two non-parallel segments,
 * or null if they are parallel or do not meet (endpoints count as meeting).
 */
export function segmentIntersection(a: Vec, b: Vec, c: Vec, d: Vec): { t: number; u: number } | null {
  const r = sub(b, a);
  const s = sub(d, c);
  const denom = cross(r, s);
  if (Math.abs(denom) < EPS * len(r) * len(s)) return null;
  const ac = sub(c, a);
  const t = cross(ac, s) / denom;
  const u = cross(ac, r) / denom;
  // Tolerance in parameter space, scaled so it corresponds to ~EPS in distance.
  const et = EPS / len(r);
  const eu = EPS / len(s);
  if (t < -et || t > 1 + et || u < -eu || u > 1 + eu) return null;
  return { t: Math.min(1, Math.max(0, t)), u: Math.min(1, Math.max(0, u)) };
}

/** True if the segments lie on the same line (within tolerance). */
export function collinear(a: Vec, b: Vec, c: Vec, d: Vec): boolean {
  return distToLine(c, a, b) < EPS && distToLine(d, a, b) < EPS;
}

/** Signed area of a polygon; positive when the vertex order is counter-clockwise in y-up coordinates. */
export function signedArea(poly: Vec[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) s += cross(poly[i], poly[(i + 1) % poly.length]);
  return s / 2;
}

export function centroid(poly: Vec[]): Vec {
  // Vertex average is enough here: we only need *some* interior point of a convex face.
  const s = poly.reduce((acc, p) => add(acc, p), vec(0, 0));
  return scale(s, 1 / poly.length);
}

/** Make a polygon's orientation positive (see signedArea). */
export function orientPositive(poly: Vec[]): Vec[] {
  return signedArea(poly) < 0 ? [...poly].reverse() : poly;
}

/**
 * Sutherland–Hodgman: intersect a polygon with a convex, positively oriented clip polygon.
 * Returns the (possibly empty) intersection polygon.
 */
export function clipConvex(subject: Vec[], clip: Vec[]): Vec[] {
  let out = subject;
  for (let i = 0; i < clip.length && out.length > 0; i++) {
    const a = clip[i];
    const b = clip[(i + 1) % clip.length];
    const inside = (p: Vec) => cross(sub(b, a), sub(p, a)) >= -EPS;
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j];
      const q = input[(j + 1) % input.length];
      const pin = inside(p);
      const qin = inside(q);
      if (pin) out.push(p);
      if (pin !== qin) {
        // Line pq crosses line ab; solve for the crossing point.
        const t = cross(sub(a, p), sub(b, a)) / cross(sub(q, p), sub(b, a));
        out.push(lerp(p, q, t));
      }
    }
  }
  return out;
}

/** Area of the intersection of two convex, positively oriented polygons. */
export function overlapArea(p: Vec[], q: Vec[]): number {
  const r = clipConvex(p, q);
  return r.length < 3 ? 0 : Math.abs(signedArea(r));
}

/** Is p inside the convex, positively oriented polygon, at least `margin` away from its boundary? */
export function strictlyInsideConvex(p: Vec, poly: Vec[], margin = EPS): boolean {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (cross(sub(b, a), sub(p, a)) / dist(a, b) <= margin) return false;
  }
  return true;
}

/**
 * Cyrus–Beck: the parameter interval [t0, t1] of segment ab that lies inside
 * the convex, positively oriented polygon, or null if the segment misses it.
 */
export function clipSegmentConvex(a: Vec, b: Vec, poly: Vec[]): [number, number] | null {
  let t0 = 0;
  let t1 = 1;
  const d = sub(b, a);
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const e = sub(q, p);
    // Inside means cross(e, x - p) >= 0, i.e. num + t * den >= 0.
    const num = cross(e, sub(a, p));
    const den = cross(e, d);
    if (Math.abs(den) < 1e-15) {
      if (num < 0) return null;
      continue;
    }
    const t = -num / den;
    if (den > 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return [t0, t1];
}

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function boundingBox(points: Vec[]): Box {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of points) {
    box.minX = Math.min(box.minX, p.x);
    box.minY = Math.min(box.minY, p.y);
    box.maxX = Math.max(box.maxX, p.x);
    box.maxY = Math.max(box.maxY, p.y);
  }
  return box;
}

export function boxesOverlap(a: Box, b: Box, eps = EPS): boolean {
  return a.minX < b.maxX - eps && b.minX < a.maxX - eps && a.minY < b.maxY - eps && b.minY < a.maxY - eps;
}
