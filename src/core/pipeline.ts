// Crease list → everything the UI shows. Each stage only runs if the previous
// one succeeded, and `problem` says where it stopped.

import { type VertexCheck, checkVertices } from "./checks";
import type { Crease } from "./cp";
import { type FoldedState, foldGraph } from "./fold";
import { type Graph, buildGraph } from "./graph";
import { type LayerResult, solveLayers } from "./layers";

export interface Analysis {
  graph: Graph;
  checks: VertexCheck[];
  folded: FoldedState | null;
  layers: LayerResult | null;
  problem: string | null;
}

export function analyze(creases: Crease[]): Analysis {
  const graph = buildGraph(creases);
  const checks = checkVertices(graph);
  const bad = checks.filter((c) => !c.maekawa || !c.kawasaki);
  if (bad.length > 0) {
    const s = bad.length === 1 ? "" : "es";
    return { graph, checks, folded: null, layers: null, problem: `${bad.length} vertex${s} not locally flat-foldable` };
  }
  const folded = foldGraph(graph);
  if (!folded.consistent) {
    return { graph, checks, folded: null, layers: null, problem: "faces disagree about the folded position" };
  }
  const layers = solveLayers(graph, folded);
  if (!layers.above) return { graph, checks, folded, layers, problem: "no valid layer order (paper would self-intersect)" };
  return { graph, checks, folded, layers, problem: null };
}
