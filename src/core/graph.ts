// The planar graph used for folding: vertices, edges (creases + paper boundary)
// and faces. Auxiliary (F) creases are left out, since they never fold.

import { type Crease, PointPool, onBoundary } from "./cp";
import { EPS, type Vec, angle, signedArea, sub, vec } from "./geom";

export type EdgeKind = "M" | "V" | "B"; // B = boundary of the paper

export interface Edge {
  v: [number, number];
  kind: EdgeKind;
  /** Faces on either side; -1 marks the outside of the paper. */
  faces: [number, number];
}

export interface Graph {
  vertices: Vec[];
  edges: Edge[];
  /** Vertex indices of each face, positively oriented. */
  faces: number[][];
  /** faceEdges[f][i] is the edge from faces[f][i] to faces[f][i+1]. */
  faceEdges: number[][];
  /** Edge indices around each vertex, sorted by angle. */
  vertexEdges: number[][];
}

export function buildGraph(creases: Crease[]): Graph {
  const pool = new PointPool();
  const edges: Edge[] = [];
  for (const c of creases) {
    if (c.kind === "F") continue;
    edges.push({ v: [pool.index(c.a), pool.index(c.b)], kind: c.kind, faces: [-1, -1] });
  }
  for (const corner of [vec(0, 0), vec(1, 0), vec(1, 1), vec(0, 1)]) pool.index(corner);

  // Boundary edges: walk each side of the square through the vertices on it.
  const sides: [(p: Vec) => boolean, (p: Vec) => number][] = [
    [(p) => p.y < EPS, (p) => p.x],
    [(p) => p.x > 1 - EPS, (p) => p.y],
    [(p) => p.y > 1 - EPS, (p) => -p.x],
    [(p) => p.x < EPS, (p) => -p.y],
  ];
  for (const [onSide, key] of sides) {
    const ids = pool.points
      .map((_, i) => i)
      .filter((i) => onSide(pool.points[i]))
      .sort((i, j) => key(pool.points[i]) - key(pool.points[j]));
    for (let k = 0; k + 1 < ids.length; k++) edges.push({ v: [ids[k], ids[k + 1]], kind: "B", faces: [-1, -1] });
  }

  const vertices = pool.points;
  const vertexEdges: number[][] = vertices.map(() => []);
  edges.forEach((e, i) => {
    vertexEdges[e.v[0]].push(i);
    vertexEdges[e.v[1]].push(i);
  });
  const other = (e: number, v: number) => (edges[e].v[0] === v ? edges[e].v[1] : edges[e].v[0]);
  vertexEdges.forEach((list, v) =>
    list.sort((e1, e2) => angle(sub(vertices[other(e1, v)], vertices[v])) - angle(sub(vertices[other(e2, v)], vertices[v]))),
  );

  // Trace faces. A half-edge is (edge, direction); from u→v the next half-edge
  // leaves v along the edge just before v→u in angular order. This keeps the
  // face on a consistent side, so bounded faces come out positively oriented
  // and the single outer face negatively.
  const faces: number[][] = [];
  const faceEdges: number[][] = [];
  const visited = new Set<string>();
  for (let start = 0; start < edges.length; start++) {
    for (const dir of [0, 1]) {
      if (visited.has(`${start},${dir}`)) continue;
      const loop: number[] = [];
      const loopEdges: number[] = [];
      let e = start;
      let d = dir;
      while (!visited.has(`${e},${d}`)) {
        visited.add(`${e},${d}`);
        const u = edges[e].v[d];
        const v = edges[e].v[1 - d];
        loop.push(u);
        loopEdges.push(e);
        const around = vertexEdges[v];
        const i = around.indexOf(e);
        e = around[(i - 1 + around.length) % around.length];
        d = edges[e].v[0] === v ? 0 : 1;
      }
      if (signedArea(loop.map((i) => vertices[i])) > EPS * EPS) {
        const f = faces.length;
        faces.push(loop);
        faceEdges.push(loopEdges);
        loopEdges.forEach((edge, k) => {
          // Record f on the side the face lies on (0 = left of v[0]→v[1]).
          edges[edge].faces[edges[edge].v[0] === loop[k] ? 0 : 1] = f;
        });
      }
    }
  }

  return { vertices, edges, faces, faceEdges, vertexEdges };
}

export function isInteriorVertex(g: Graph, v: number): boolean {
  return !onBoundary(g.vertices[v]);
}
