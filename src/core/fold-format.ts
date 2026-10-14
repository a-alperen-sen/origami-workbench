// Import/export in the FOLD format (https://github.com/edemaine/fold), the
// common interchange format of origami software.

import { type Crease, normalize } from "./cp";
import { buildGraph } from "./graph";
import { vec } from "./geom";

interface FoldFile {
  file_spec?: number;
  file_creator?: string;
  vertices_coords: number[][];
  edges_vertices: number[][];
  edges_assignment?: string[];
}

export function toFold(creases: Crease[]): FoldFile {
  // Export the full graph, auxiliary lines included, as FOLD expects.
  const folding = buildGraph(creases);
  const vertices = [...folding.vertices];
  const index = (p: { x: number; y: number }) => {
    let i = vertices.findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1e-8);
    if (i < 0) i = vertices.push(p) - 1;
    return i;
  };
  const edges = folding.edges.map((e) => ({ v: e.v, kind: e.kind as string }));
  for (const c of creases) if (c.kind === "F") edges.push({ v: [index(c.a), index(c.b)], kind: "F" });
  return {
    file_spec: 1.1,
    file_creator: "origami",
    vertices_coords: vertices.map((p) => [p.x, p.y]),
    edges_vertices: edges.map((e) => [...e.v]),
    edges_assignment: edges.map((e) => e.kind),
  };
}

/** Reads M/V/F/U edges (boundary edges are implied), rescaling the pattern into the unit square. */
export function fromFold(json: unknown): Crease[] {
  const f = json as FoldFile;
  if (!Array.isArray(f.vertices_coords) || !Array.isArray(f.edges_vertices)) throw new Error("not a FOLD file");
  const xs = f.vertices_coords.map((c) => c[0]);
  const ys = f.vertices_coords.map((c) => c[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const size = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY) || 1;
  const p = (i: number) => vec((f.vertices_coords[i][0] - minX) / size, (f.vertices_coords[i][1] - minY) / size);

  const creases: Crease[] = [];
  f.edges_vertices.forEach(([i, j], k) => {
    const a = (f.edges_assignment?.[k] ?? "U").toUpperCase();
    if (a === "M" || a === "V") creases.push({ a: p(i), b: p(j), kind: a });
    else if (a === "F" || a === "U") creases.push({ a: p(i), b: p(j), kind: "F" });
  });
  return normalize(creases);
}
