// Local flat-foldability: conditions every interior vertex must satisfy.
//
// Maekawa: walking around a flat-folded vertex, the paper turns by +180° at
// each valley and -180° at each mountain (seen from one side) and must end up
// facing the same way, so #M - #V = ±2.
//
// Kawasaki: following a loop around the vertex in the folded state, the
// sector angles get added and subtracted alternately (each crease reverses
// direction). Returning to the start requires the alternating sum to be 0,
// equivalently both alternating halves sum to 180°.

import { type Graph, isInteriorVertex } from "./graph";
import { angle, sub } from "./geom";

export interface VertexCheck {
  vertex: number;
  maekawa: boolean;
  kawasaki: boolean;
}

const ANGLE_TOL = 1e-6;

/** Checks for every interior vertex that has creases. */
export function checkVertices(g: Graph): VertexCheck[] {
  const result: VertexCheck[] = [];
  g.vertices.forEach((p, v) => {
    const around = g.vertexEdges[v];
    if (!isInteriorVertex(g, v) || around.length === 0) return;

    const kinds = around.map((e) => g.edges[e].kind);
    const m = kinds.filter((k) => k === "M").length;
    const vCount = kinds.filter((k) => k === "V").length;

    let kawasaki = around.length % 2 === 0;
    if (kawasaki) {
      // vertexEdges is sorted by angle, so consecutive differences are the sectors.
      const dirs = around.map((e) => {
        const w = g.edges[e].v[0] === v ? g.edges[e].v[1] : g.edges[e].v[0];
        return angle(sub(g.vertices[w], p));
      });
      let alternating = 0;
      dirs.forEach((a, i) => {
        const next = i + 1 < dirs.length ? dirs[i + 1] : dirs[0] + 2 * Math.PI;
        alternating += (i % 2 === 0 ? 1 : -1) * (next - a);
      });
      kawasaki = Math.abs(alternating) < ANGLE_TOL;
    }

    result.push({ vertex: v, maekawa: Math.abs(m - vCount) === 2, kawasaki });
  });
  return result;
}
