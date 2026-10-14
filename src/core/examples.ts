// Classic bases as starting points. Coordinates are on the unit square, y down.

import type { Assignment, Crease } from "./cp";
import { vec } from "./geom";

export interface Example {
  name: string;
  creases: () => Crease[];
}

const c = (ax: number, ay: number, bx: number, by: number, kind: Assignment): Crease => ({ a: vec(ax, ay), b: vec(bx, by), kind });

const H = 0.5 * Math.tan(Math.PI / 8); // where a corner's 22.5° bisector meets a midline

/** The four half-midlines (top, right, bottom, left) and four half-diagonals radiating from the center. */
function star(midlines: Assignment[], diagonals: Assignment[]): Crease[] {
  const mids = [
    [0.5, 0],
    [1, 0.5],
    [0.5, 1],
    [0, 0.5],
  ];
  const corners = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  return [
    ...mids.map(([x, y], i) => c(0.5, 0.5, x, y, midlines[i])),
    ...corners.map(([x, y], i) => c(0.5, 0.5, x, y, diagonals[i])),
  ];
}

/**
 * Bird base = preliminary base + petal folds on its front and back faces
 * (the top-right and bottom-left quadrants). Each petal adds a hinge (the
 * valley across the quadrant) and two kites from its corner; the side layers
 * get kites too. When the sides swing in, the outer midlines flatten out
 * again, so they stay precreases. Assignment cross-checked against the
 * traditional crane crease pattern.
 */
function birdBase(): Crease[] {
  const P = { top: [0.5, H], right: [1 - H, 0.5], bottom: [0.5, 1 - H], left: [H, 0.5] };
  const seg = (a: number[], b: number[], kind: Assignment) => c(a[0], a[1], b[0], b[1], kind);
  return [
    ...star(["M", "M", "M", "M"], ["V", "F", "V", "F"]),
    seg(P.top, [0.5, 0], "F"),
    seg(P.right, [1, 0.5], "F"),
    seg(P.bottom, [0.5, 1], "F"),
    seg(P.left, [0, 0.5], "F"),
    seg(P.top, P.right, "V"),
    seg(P.bottom, P.left, "V"),
    ...[
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ].flatMap(([x, y]) => [seg([x, y], y === 0 ? P.top : P.bottom, "M"), seg([x, y], x === 0 ? P.left : P.right, "M")]),
  ];
}

export const EXAMPLES: Example[] = [
  { name: "Valley fold", creases: () => [c(0, 0, 1, 1, "V")] },
  // Four mountain midlines and one valley diagonal; the other diagonal is the
  // precrease running down the middle of the front and back faces.
  { name: "Preliminary base", creases: () => star(["M", "M", "M", "M"], ["V", "F", "V", "F"]) },
  // The same, rotated 45°: diagonals fold, one midline folds the other way.
  { name: "Waterbomb base", creases: () => star(["V", "F", "V", "F"], ["M", "M", "M", "M"]) },
  { name: "Bird base", creases: birdBase },
];
