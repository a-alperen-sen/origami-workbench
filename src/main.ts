import "./style.css";
import { type Crease, normalize } from "./core/cp";
import { EXAMPLES } from "./core/examples";
import { fromFold, toFold } from "./core/fold-format";
import { type Analysis, analyze } from "./core/pipeline";
import { CreaseEditor, type Tool } from "./ui/editor";
import { FoldedView } from "./ui/folded-view";

const STORAGE_KEY = "origami.creases";
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

// --- state ------------------------------------------------------------------
// The crease list is the single source of truth; everything else is derived.

let creases: Crease[] = exampleFromUrl() ?? loadCreases();
let analysis: Analysis = analyze(creases);
const undoStack: Crease[][] = [];
const redoStack: Crease[][] = [];

function setCreases(next: Crease[], { record = true } = {}): void {
  if (record) {
    undoStack.push(creases);
    redoStack.length = 0;
  }
  creases = normalize(next);
  analysis = analyze(creases);
  saveCreases();
  render();
}

function undo(): void {
  const prev = undoStack.pop();
  if (!prev) return;
  redoStack.push(creases);
  setCreases(prev, { record: false });
}

function redo(): void {
  const next = redoStack.pop();
  if (!next) return;
  undoStack.push(creases);
  setCreases(next, { record: false });
}

/** `?example=N` opens example N, e.g. for sharing a link. */
function exampleFromUrl(): Crease[] | null {
  const n = new URLSearchParams(location.search).get("example");
  const ex = n === null ? undefined : EXAMPLES[Number(n)];
  return ex ? normalize(ex.creases()) : null;
}

// Storage can be unavailable (private windows, blocked site data); the app works without it.
function loadCreases(): Crease[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch {
    /* fall through to the default */
  }
  return normalize(EXAMPLES[1].creases());
}

function saveCreases(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(creases));
  } catch {
    /* not persisted; fine */
  }
}

// --- views ------------------------------------------------------------------

function setHoverFace(face: number | null): void {
  if (editor.highlightFace === face) return;
  editor.highlightFace = face;
  folded.highlightFace = face;
  editor.update(creases, analysis);
  folded.render();
}

const editor = new CreaseEditor($("#editor"), {
  addCrease: (c) => setCreases([...creases, c]),
  deleteCrease: (i) => setCreases(creases.filter((_, k) => k !== i)),
  toggleCrease: (i) => {
    const c = creases[i];
    if (c.kind === "F") return;
    setCreases(creases.map((d, k) => (k === i ? { ...d, kind: c.kind === "M" ? "V" : "M" } : d)));
  },
  hoverFace: setHoverFace,
});

const folded = new FoldedView($("#folded"), setHoverFace);

function render(): void {
  editor.update(creases, analysis);
  folded.update(analysis, creases);
  renderStatus();
  $<HTMLButtonElement>("#undo").disabled = undoStack.length === 0;
  $<HTMLButtonElement>("#redo").disabled = redoStack.length === 0;
  document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.tool === editor.tool));
  });
}

function renderStatus(): void {
  const a = analysis;
  const parts = [`${creases.filter((c) => c.kind !== "F").length} creases`, `${a.graph.faces.length} faces`];
  if (a.layers) parts.push(`${a.layers.pairs.length} overlapping pairs`, `${a.layers.stats.clauses} constraints`);
  const status = $("#status");
  status.textContent = parts.join(" · ") + " · ";
  const verdict = document.createElement("span");
  if (a.problem) verdict.className = "bad";
  verdict.textContent = a.problem ?? "flat-foldable ✓";
  status.appendChild(verdict);
}

// --- toolbar ----------------------------------------------------------------

function setTool(tool: Tool): void {
  editor.tool = tool;
  render();
}

document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((b) => {
  b.addEventListener("click", () => setTool(b.dataset.tool as Tool));
});

$<HTMLSelectElement>("#grid").addEventListener("change", (e) => {
  editor.grid = Number((e.target as HTMLSelectElement).value);
  render();
});

const exampleSelect = $<HTMLSelectElement>("#example");
EXAMPLES.forEach((ex, i) => exampleSelect.add(new Option(ex.name, String(i))));
exampleSelect.addEventListener("change", () => {
  if (exampleSelect.value === "") return;
  setCreases(EXAMPLES[Number(exampleSelect.value)].creases());
  exampleSelect.value = "";
});

$("#undo").addEventListener("click", undo);
$("#redo").addEventListener("click", redo);
$("#clear").addEventListener("click", () => setCreases([]));
$("#flip").addEventListener("click", () => {
  folded.turnedOver = !folded.turnedOver;
  folded.render();
});

$("#export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(toFold(creases), null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "crease-pattern.fold";
  a.click();
  URL.revokeObjectURL(a.href);
});

const fileInput = $<HTMLInputElement>("#file");
$("#import").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  fileInput.value = "";
  if (!file) return;
  try {
    setCreases(fromFold(JSON.parse(await file.text())));
  } catch (err) {
    alert(`Could not import: ${(err as Error).message}`);
  }
});

window.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  const key = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && key === "z") {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && key === "y") {
    e.preventDefault();
    redo();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const tools: Record<string, Tool> = { m: "M", v: "V", a: "F", d: "delete", t: "toggle" };
  if (tools[key]) setTool(tools[key]);
  if (key === "f") $("#flip").click();
});

render();
