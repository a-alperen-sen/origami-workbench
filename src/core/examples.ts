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
 * Bird base = preliminary base + petal folds on the front and back flaps
 * (the two left quadrants). Each quadrant gets two kite creases from its
 * corner and a hinge across it; the inner quadrants fold the opposite way.
 * The assignment was found by searching all locally valid ones for a
 * mirror-symmetric pattern that the layer solver accepts.
 */
function birdBase(): Crease[] {
  const P = { top: [0.5, H], right: [1 - H, 0.5], bottom: [0.5, 1 - H], left: [H, 0.5] };
  const seg = (a: number[], b: number[], kind: Assignment) => c(a[0], a[1], b[0], b[1], kind);
  return [
    ...star(["V", "M", "V", "V"], ["F", "F", "F", "F"]),
    // Midlines continue from the hinge points out to the paper's edge.
    seg(P.top, [0.5, 0], "V"),
    seg(P.right, [1, 0.5], "M"),
    seg(P.bottom, [0.5, 1], "V"),
    seg(P.left, [0, 0.5], "V"),
    // Hinges (the diamond).
    seg(P.left, P.top, "M"),
    seg(P.left, P.bottom, "M"),
    seg(P.top, P.right, "V"),
    seg(P.right, P.bottom, "V"),
    // Kites.
    seg([0, 0], P.top, "V"),
    seg([0, 0], P.left, "V"),
    seg([0, 1], P.bottom, "V"),
    seg([0, 1], P.left, "V"),
    seg([1, 0], P.top, "M"),
    seg([1, 0], P.right, "M"),
    seg([1, 1], P.bottom, "M"),
    seg([1, 1], P.right, "M"),
  ];
}

export const EXAMPLES: Example[] = [
  { name: "Valley fold", creases: () => [c(0, 0, 1, 1, "V")] },
  // Each layer of a preliminary base is a whole quadrant lying flat, so the
  // diagonals stay unfolded (auxiliary) and only the midlines fold. Maekawa
  // needs 3 + 1 of them: the odd one is the fold hidden inside.
  { name: "Preliminary base", creases: () => star(["V", "M", "V", "V"], ["F", "F", "F", "F"]) },
  // The same, rotated 45°: diagonals fold, midlines stay flat.
  { name: "Waterbomb base", creases: () => star(["F", "F", "F", "F"], ["M", "M", "V", "M"]) },
  { name: "Bird base", creases: birdBase },
];
