# origami

Digital origami workbench. Goal: cover the full pipeline — designing the crease
pattern, collapsing it, shaping folds, and generating tutorial diagrams
automatically from the shaping folds.

## Status

Milestone 1 (done): crease pattern editor and flat-folded state.

- Draw mountain / valley / auxiliary creases with grid and vertex snapping.
- Live Maekawa and Kawasaki checks; failing vertices are circled.
- Computes the flat-folded state and a valid layer order, or says why none exists.
- Hovering a face highlights it in both views. FOLD import/export. Undo/redo.

Next: shaping folds on the folded state (fold selected layers along a line),
recorded as steps; then diagram rendering from those steps.

## Running

```sh
npm install
npm run dev      # http://localhost:5173, ?example=N opens example N
npm test
```

Keys: `M` mountain, `V` valley, `A` auxiliary, `T` swap M/V, `D` delete,
`F` turn the model over, `Ctrl+Z` / `Ctrl+Shift+Z` undo/redo.

## How it works

`src/core` is UI-free and tested; `src/ui` renders it as SVG.

1. `cp.ts` — creases are normalized into a planar graph: split at
   intersections, deduplicated (newest wins), collinear pieces re-merged.
2. `graph.ts` — faces by half-edge traversal. Auxiliary lines are excluded,
   since they never fold.
3. `checks.ts` — Maekawa (#M − #V = ±2) and Kawasaki (alternating angle sum 0)
   at every interior vertex.
4. `fold.ts` — each face's position is a composition of reflections across the
   creases crossed on a path from a root face.
5. `layers.ts` + `sat.ts` — each overlapping face pair is a boolean ("i above
   j"); crease, taco-tortilla, taco-taco and transitivity constraints become
   SAT clauses solved by a small DPLL solver (constraints as in Akitaya–Demaine–Ku,
   *Computing Flat-Folded States*, OSME 2024). Deciding flat-foldability is
   NP-hard in general, but real patterns solve fast: the traditional crane
   (59 faces, ~18k clauses) takes ~30 ms.

Conventions: paper is the unit square with y pointing down (like SVG). M/V are
as seen from the front of the paper; in the folded view, faces showing the
back of the paper are colored.

Known limits: the painter's algorithm can misdraw a layer cycle among faces
that overlap pairwise but share no common point; the solver runs on the main
thread, so very large patterns will block the UI.
