// The flat-folded model, painted bottom layer first. Faces showing the back
// of the paper get the "colored side" fill, like real origami paper.

import type { Crease } from "../core/cp";
import { apply } from "../core/fold";
import { type Vec, boundingBox, lerp, strictlyInsideConvex, vec } from "../core/geom";
import type { Analysis } from "../core/pipeline";
import { pointsAttr, svgEl } from "./svg";

export class FoldedView {
  /** View the model from behind: mirror it and paint in reverse order. */
  turnedOver = false;
  highlightFace: number | null = null;

  private svg: SVGSVGElement;
  private message: HTMLDivElement;
  private analysis: Analysis | null = null;
  private creases: Crease[] = [];

  constructor(host: HTMLElement, private onHoverFace: (face: number | null) => void) {
    this.svg = svgEl("svg", {}, host);
    this.message = document.createElement("div");
    this.message.className = "message";
    host.appendChild(this.message);
    this.svg.addEventListener("pointerleave", () => this.onHoverFace(null));
  }

  update(analysis: Analysis, creases: Crease[]): void {
    this.analysis = analysis;
    this.creases = creases;
    this.render();
  }

  render(): void {
    const a = this.analysis;
    this.svg.replaceChildren();
    this.message.textContent = "";
    if (!a) return;
    if (!a.folded) {
      this.message.textContent = a.problem ?? "";
      return;
    }

    const folded = a.folded;
    const mirror = (p: Vec) => (this.turnedOver ? vec(-p.x, p.y) : p);
    const polys = folded.polygons.map((poly) => poly.map(mirror));
    const box = boundingBox(polys.flat());
    const pad = 0.06 * Math.max(box.maxX - box.minX, box.maxY - box.minY, 0.01);
    this.svg.setAttribute("viewBox", `${box.minX - pad} ${box.minY - pad} ${box.maxX - box.minX + 2 * pad} ${box.maxY - box.minY + 2 * pad}`);

    // Auxiliary lines (precreases) lie inside faces; find each one's face so
    // it can be drawn right after that face and get covered by the layers above.
    const g = a.graph;
    const auxByFace = new Map<number, Crease[]>();
    for (const c of this.creases) {
      if (c.kind !== "F") continue;
      const mid = lerp(c.a, c.b, 0.5);
      const f = g.faces.findIndex((face) => strictlyInsideConvex(mid, face.map((v) => g.vertices[v]), 0));
      if (f >= 0) auxByFace.set(f, [...(auxByFace.get(f) ?? []), c]);
    }

    const solved = a.layers?.above != null;
    let order = solved ? a.layers!.drawOrder : polys.map((_, i) => i);
    if (this.turnedOver) order = [...order].reverse();
    for (const f of order) {
      const showsBack = folded.flipped[f] !== this.turnedOver;
      const cls = solved ? `face ${showsBack ? "back" : "front"}` : "face unsolved";
      const poly = svgEl("polygon", { class: cls + (f === this.highlightFace ? " hot" : ""), points: pointsAttr(polys[f]) }, this.svg);
      poly.addEventListener("pointerenter", () => this.onHoverFace(f));
      if (!solved) continue;
      for (const c of auxByFace.get(f) ?? []) {
        const [p, q] = [c.a, c.b].map((pt) => mirror(apply(folded.transforms[f], pt)));
        svgEl("line", { class: "crease F", x1: p.x, y1: p.y, x2: q.x, y2: q.y }, this.svg);
      }
    }
    // Draw the highlight outline again on top so it is never hidden by upper layers.
    if (this.highlightFace !== null && polys[this.highlightFace]) {
      svgEl("polygon", { class: "face unsolved hot", points: pointsAttr(polys[this.highlightFace]) }, this.svg);
    }
    if (!solved) this.message.textContent = a.problem ?? "";
  }
}
