import type { Vec } from "../core/geom";

const NS = "http://www.w3.org/2000/svg";

/** Create an SVG element with attributes, optionally appending it to a parent. */
export function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
  parent?: Element,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  parent?.appendChild(el);
  return el;
}

export const pointsAttr = (poly: Vec[]): string => poly.map((p) => `${p.x},${p.y}`).join(" ");

/** Client (mouse) coordinates → the SVG's user coordinates. */
export function clientToSvg(svg: SVGSVGElement, clientX: number, clientY: number): Vec {
  const m = svg.getScreenCTM()!.inverse();
  return { x: m.a * clientX + m.c * clientY + m.e, y: m.b * clientX + m.d * clientY + m.f };
}

/** How many SVG units one screen pixel spans. */
export function unitsPerPixel(svg: SVGSVGElement): number {
  return 1 / svg.getScreenCTM()!.a;
}
