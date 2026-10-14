// A small DPLL SAT solver: unit propagation plus chronological backtracking.
// Variables are 1..n; a literal is +v (v true) or -v (v false); a clause is an
// array of literals, at least one of which must be true.

export type Clause = number[];

/** Returns value[v] ∈ {1, -1} for each variable (index 0 unused), or null if unsatisfiable. */
export function solveSat(numVars: number, clauses: Clause[]): Int8Array | null {
  const value = new Int8Array(numVars + 1); // 0 = unassigned
  const slot = (lit: number) => (lit > 0 ? 2 * lit : -2 * lit + 1);
  const occurs: number[][] = Array.from({ length: 2 * numVars + 2 }, () => []);
  clauses.forEach((c, ci) => c.forEach((lit) => occurs[slot(lit)].push(ci)));

  const trail: number[] = []; // literals made true, in assignment order
  const litValue = (lit: number) => (lit > 0 ? value[lit] : -value[-lit]);
  const assign = (lit: number) => {
    value[Math.abs(lit)] = lit > 0 ? 1 : -1;
    trail.push(lit);
  };
  const undo = (mark: number) => {
    while (trail.length > mark) value[Math.abs(trail.pop()!)] = 0;
  };

  /** Propagate consequences of trail[from..]; false on conflict. */
  const propagate = (from: number): boolean => {
    for (let qi = from; qi < trail.length; qi++) {
      // Only clauses containing the literal that just became false can become unit.
      for (const ci of occurs[slot(-trail[qi])]) {
        let open = 0;
        let lastOpen = 0;
        let satisfied = false;
        for (const lit of clauses[ci]) {
          const v = litValue(lit);
          if (v === 1) {
            satisfied = true;
            break;
          }
          if (v === 0) {
            open++;
            lastOpen = lit;
          }
        }
        if (satisfied) continue;
        if (open === 0) return false;
        if (open === 1) assign(lastOpen);
      }
    }
    return true;
  };

  for (const c of clauses) {
    if (c.length === 0) return null;
    if (c.length === 1) {
      const v = litValue(c[0]);
      if (v === -1) return null;
      if (v === 0) assign(c[0]);
    }
  }
  if (!propagate(0)) return null;

  // Explicit stack instead of recursion: each frame is a decision variable and
  // the trail length before it was decided; `tried` tracks whether its
  // negation has been attempted yet.
  const stack: { variable: number; mark: number; tried: boolean }[] = [];
  let next = 1;
  for (;;) {
    while (next <= numVars && value[next] !== 0) next++;
    if (next > numVars) return value;

    const frame = { variable: next, mark: trail.length, tried: false };
    stack.push(frame);
    assign(next);
    let ok = propagate(frame.mark);
    while (!ok) {
      // Backtrack to the most recent decision whose other branch is untried.
      let top = stack[stack.length - 1];
      while (top && top.tried) {
        undo(top.mark);
        stack.pop();
        top = stack[stack.length - 1];
      }
      if (!top) return null;
      undo(top.mark);
      top.tried = true;
      assign(-top.variable);
      ok = propagate(top.mark);
    }
    next = 1;
  }
}
