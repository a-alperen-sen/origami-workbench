// The crease pattern editor: draw creases by dragging between snap points,
// click creases to delete or swap them. It owns no state of its own beyond
// the current gesture; changes go out through callbacks.

import { type Assignment, type Crease, nearestCrease } from "../core/cp";
import { type Vec, dist, strictlyInsideConvex, vec } from "../core/geom";
import type { Analysis } from "../core/pipeline";
import { clientToSvg, pointsAttr, svgEl, unitsPerPixel } from "./svg";

export type Tool = Assignment | "delete" | "toggle";

export interface EditorCallbacks {
  addCrease(c: Crease): void;
  deleteCrease(index: number): void;
  toggleCrease(index: number): void;
  hoverFace(face: number | null): void;
}

const SNAP_PX = 14;
const PICK_PX = 8;

export class CreaseEditor {
  tool: Tool = "V";
  grid = 8;
  highlightFace: number | null = null;

  private svg: SVGSVGElement;
  private creases: Crease[] = [];
  private analysis: Analysis | null = null;
  private dragStart: Vec | null = null;
  private pointer: Vec | null = null;

  constructor(host: HTMLElement, private cb: EditorCallbacks) {
    const pad = 0.04;
    this.svg = svgEl("svg", { viewBox: `${-pad} ${-pad} ${1 + 2 * pad} ${1 + 2 * pad}` }, host);
    this.svg.addEventListener("pointerdown", (e) => this.onDown(e));
    this.svg.addEventListener("pointermove", (e) => this.onMove(e));
    this.svg.addEventListener("pointerup", (e) => this.onUp(e));
    this.svg.addEventListener("pointerleave", () => {
      this.pointer = null;
      this.cb.hoverFace(null);
      this.render();
    });
  }

  update(creases: Crease[], analysis: Analysis): void {
    this.creases = creases;
    this.analysis = analysis;
    this.render();
  }

  // --- gestures -------------------------------------------------------------

  private isDrawTool(): boolean {
    return this.tool === "M" || this.tool === "V" || this.tool === "F";
  }

  private paperPoint(e: PointerEvent): Vec {
    return clientToSvg(this.svg, e.clientX, e.clientY);
  }

  /** Grid points plus every crease endpoint (which includes all intersections). */
  private snapCandidates(): Vec[] {
    const pts: Vec[] = [];
    for (let i = 0; i <= this.grid; i++) for (let j = 0; j <= this.grid; j++) pts.push(vec(i / this.grid, j / this.grid));
    for (const c of this.creases) pts.push(c.a, c.b);
    return pts;
  }

  private snap(p: Vec): Vec | null {
    const radius = SNAP_PX * unitsPerPixel(this.svg);
    let best: Vec | null = null;
    let bestDist = radius;
    for (const q of this.snapCandidates()) {
      const d = dist(p, q);
      if (d < bestDist) {
        bestDist = d;
        best = q;
      }
    }
    return best;
  }

  private hotCrease(): number {
    if (!this.pointer || this.isDrawTool()) return -1;
    return nearestCrease(this.creases, this.pointer, PICK_PX * unitsPerPixel(this.svg));
  }

  private onDown(e: PointerEvent): void {
    const p = this.paperPoint(e);
    if (this.isDrawTool()) {
      this.dragStart = this.snap(p) ?? p;
      this.svg.setPointerCapture(e.pointerId);
      return;
    }
    const i = nearestCrease(this.creases, p, PICK_PX * unitsPerPixel(this.svg));
    if (i < 0) return;
    if (this.tool === "delete") this.cb.deleteCrease(i);
    else this.cb.toggleCrease(i);
  }

  private onMove(e: PointerEvent): void {
    this.pointer = this.paperPoint(e);
    const g = this.analysis?.graph;
    const p = this.pointer;
    const face = g ? g.faces.findIndex((f) => strictlyInsideConvex(p, f.map((v) => g.vertices[v]), 0)) : -1;
    this.cb.hoverFace(face >= 0 && !this.dragStart ? face : null);
    this.render();
  }

  private onUp(e: PointerEvent): void {
    if (!this.dragStart) return;
    const start = this.dragStart;
    this.dragStart = null;
    const p = this.paperPoint(e);
    const end = this.snap(p) ?? p;
    if (dist(start, end) > 4 * unitsPerPixel(this.svg)) this.cb.addCrease({ a: start, b: end, kind: this.tool as Assignment });
    else this.render();
  }

  // --- drawing --------------------------------------------------------------

  private render(): void {
    const svg = this.svg;
    svg.replaceChildren();

    svgEl("rect", { class: "paper", x: 0, y: 0, width: 1, height: 1 }, svg);
    for (let i = 1; i < this.grid; i++) {
      const t = i / this.grid;
      svgEl("line", { class: "grid-line", x1: t, y1: 0, x2: t, y2: 1 }, svg);
      svgEl("line", { class: "grid-line", x1: 0, y1: t, x2: 1, y2: t }, svg);
    }

    const g = this.analysis?.graph;
    if (g && this.highlightFace !== null && g.faces[this.highlightFace]) {
      const poly = g.faces[this.highlightFace].map((v) => g.vertices[v]);
      svgEl("polygon", { class: "face-highlight", points: pointsAttr(poly) }, svg);
    }

    const hot = this.hotCrease();
    // Draw auxiliary lines first so real creases sit on top.
    const order = this.creases.map((_, i) => i).sort((i, j) => Number(this.creases[j].kind === "F") - Number(this.creases[i].kind === "F"));
    for (const i of order) {
      const c = this.creases[i];
      svgEl("line", { class: `crease ${c.kind}${i === hot ? " hot" : ""}`, x1: c.a.x, y1: c.a.y, x2: c.b.x, y2: c.b.y }, svg);
    }

    if (g && this.analysis) {
      const r = 7 * unitsPerPixel(svg);
      for (const check of this.analysis.checks) {
        if (check.maekawa && check.kawasaki) continue;
        const p = g.vertices[check.vertex];
        const why = [!check.maekawa && "Maekawa", !check.kawasaki && "Kawasaki"].filter(Boolean).join(" + ");
        const circle = svgEl("circle", { class: "violation", cx: p.x, cy: p.y, r }, svg);
        svgEl("title", {}, circle).textContent = `Fails ${why}`;
      }
    }

    if (this.pointer && this.isDrawTool()) {
      const end = this.snap(this.pointer);
      if (this.dragStart) {
        const to = end ?? this.pointer;
        svgEl("line", { class: "preview", x1: this.dragStart.x, y1: this.dragStart.y, x2: to.x, y2: to.y }, svg);
      }
      if (end) svgEl("circle", { class: "snap", cx: end.x, cy: end.y, r: 4 * unitsPerPixel(svg) }, svg);
    }
  }
}
