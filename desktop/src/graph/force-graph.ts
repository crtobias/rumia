import { colors, onThemeChange } from "../shared/theme";
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Simulation, type SimulationLinkDatum, type SimulationNodeDatum } from "d3-force";
import type { DocumentLink, RagMap } from "../shared/api";
import { colorForDocument, LIVE_COLOR } from "../shared/colors";

type GraphNode = SimulationNodeDatum & { key: string; kind: "document" | "chunk"; documentId: number; chunkId?: number; label: string; radius: number };
type GraphLink = SimulationLinkDatum<GraphNode> & { kind: "contains" | "similar" | "link"; similarity: number };

const MAX_CHUNK_NODES = 2500;
const MIN_SCALE = 0.05;
const MAX_LABEL_CHARS = 26;
const CROWDED_NODES = 150;

function shortName(path: string) {
  const name = (path.split("/").pop() ?? path).replace(/\.(md|markdown|txt|pdf)$/i, "");
  return name.length > MAX_LABEL_CHARS ? `${name.slice(0, MAX_LABEL_CHARS - 1)}…` : name;
}

export type GraphFilters = { showChunks: boolean; showLabels: boolean; minSimilarity: number; focusDocument: number | null };
import { loadForces, onForcesChange, type GraphForces } from "./forces";

const COMPACT_SPREAD = 1.35;
const LABEL_GAP = 3;

export type GraphOptions = { compact: boolean; onPickDocument?: (documentId: number) => void };


export class ForceGraph {
  private canvas = document.createElement("canvas");
  private context = this.canvas.getContext("2d")!;
  private nodes: GraphNode[] = [];
  private links: GraphLink[] = [];
  private simulation?: Simulation<GraphNode, GraphLink>;
  private map: RagMap = { documents: [], chunks: [], links: [] };
  private filters: GraphFilters = { showChunks: true, showLabels: true, minSimilarity: 0.5, focusDocument: null };
  private selected: number | null = null;
  private hits = new Set<number>();
  private hover: GraphNode | null = null;
  private view = { x: 0, y: 0, scale: 1 };
  private userMovedView = false;
  private frame = 0;
  private drag: { x: number; y: number; moved: number } | null = null;
  private resizeObserver: ResizeObserver;
  private forces: GraphForces = loadForces();

  constructor(private host: HTMLElement, private options: GraphOptions) {
    host.classList.add("canvas-host");
    host.append(this.canvas);
    this.bindPointer();
    onThemeChange(() => this.requestRender());
    onForcesChange((forces) => {
      this.forces = forces;
      this.applyForces();
      this.simulation?.alpha(0.7).restart();
    });
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
  }

  setData(map: RagMap, filters?: Partial<GraphFilters>) {
    this.map = map;
    if (filters) this.filters = { ...this.filters, ...filters };
    this.rebuild();
  }

  setFilters(filters: Partial<GraphFilters>) {
    this.filters = { ...this.filters, ...filters };
    this.rebuild();
  }

  selectDocument(documentId: number | null) {
    this.selected = documentId;
    this.requestRender();
  }

  showHits(chunkIds: number[]) {
    this.hits = new Set(chunkIds);
    this.requestRender();
  }

  dispose() {
    this.simulation?.stop();
    this.resizeObserver.disconnect();
    cancelAnimationFrame(this.frame);
    this.host.innerHTML = "";
  }

  private keepsLink(link: DocumentLink): boolean {
    return link.kind === "link" || link.similarity >= this.filters.minSimilarity;
  }

  private visibleDocuments(): Set<number> {
    const all = new Set(this.map.documents.filter((document) => document.chunks > 0).map((document) => document.id));
    const focus = this.filters.focusDocument;
    if (focus === null) return all;
    const near = new Set([focus]);
    this.map.links.filter((link) => this.keepsLink(link)).forEach((link) => {
      if (link.source === focus) near.add(link.target);
      if (link.target === focus) near.add(link.source);
    });
    return near;
  }

  private rebuild() {
    const previous = new Map(this.nodes.map((node) => [node.key, node]));
    const visible = this.visibleDocuments();
    const documents = this.map.documents.filter((document) => visible.has(document.id));
    const nodes: GraphNode[] = documents.map((document) => ({
      key: `d${document.id}`, kind: "document", documentId: document.id, label: shortName(document.name),
      radius: 4 + Math.sqrt(document.chunks) * 2.2,
    }));
    const links: GraphLink[] = [];
    const tooManyChunks = this.map.chunks.length > MAX_CHUNK_NODES && this.filters.focusDocument === null;
    const showChunks = this.filters.showChunks && !tooManyChunks && (!this.options.compact || this.filters.focusDocument !== null);
    if (showChunks) {
      this.map.chunks.filter((chunk) => visible.has(chunk.document_id) && (!this.options.compact || chunk.document_id === this.filters.focusDocument)).forEach((chunk) => {
        nodes.push({ key: `c${chunk.id}`, kind: "chunk", documentId: chunk.document_id, chunkId: chunk.id, label: `#${chunk.position + 1}`, radius: 2.6 });
        links.push({ source: `d${chunk.document_id}`, target: `c${chunk.id}`, kind: "contains", similarity: 1 } as unknown as GraphLink);
      });
    }
    this.map.links.filter((link) => this.keepsLink(link) && visible.has(link.source) && visible.has(link.target)).forEach((link) => {
      links.push({ source: `d${link.source}`, target: `d${link.target}`, kind: link.kind ?? "similar", similarity: link.similarity } as unknown as GraphLink);
    });
    nodes.forEach((node) => {
      const old = previous.get(node.key);
      if (old) Object.assign(node, { x: old.x, y: old.y, vx: old.vx, vy: old.vy });
    });
    this.nodes = nodes;
    this.links = links;
    this.simulation?.stop();
    this.simulation = forceSimulation(nodes).on("tick", () => {
      if (!this.userMovedView) this.fitToNodes();
      this.requestRender();
    });
    this.applyForces();
    if (previous.size) this.simulation.alpha(0.4);
  }

  private applyForces() {
    if (!this.simulation) return;
    const { center, repel, link, distance } = this.forces;
    const spread = this.options.compact ? COMPACT_SPREAD : 1;
    const documentCount = this.nodes.filter((node) => node.kind === "document").length;
    const crowd = Math.min(1, Math.max(0.25, Math.sqrt(80 / Math.max(1, documentCount))));
    this.simulation
      .force("link", forceLink<GraphNode, GraphLink>(this.links).id((node) => node.key)
        .distance((item) => (item.kind === "contains" ? 22 : (distance * 0.5 + (1 - item.similarity) * distance) * spread))
        .strength((item) => (item.kind === "contains" ? 0.9 : link * 0.4)))
      .force("charge", forceManyBody<GraphNode>().strength((node) => (node.kind === "document" ? -repel * 18 * crowd * spread : -18)))
      .force("collide", forceCollide<GraphNode>((node) => node.radius + 3 * spread))
      .force("x", forceX<GraphNode>(0).strength(center))
      .force("y", forceY<GraphNode>(0).strength(center));
  }

  private resize() {
    const ratio = Math.min(window.devicePixelRatio, 2);
    this.canvas.width = Math.max(1, this.host.clientWidth * ratio);
    this.canvas.height = Math.max(1, this.host.clientHeight * ratio);
    this.canvas.style.width = `${this.host.clientWidth}px`;
    this.canvas.style.height = `${this.host.clientHeight}px`;
    this.requestRender();
  }

  private requestRender() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  private neighbors(documentId: number | null): Set<number> {
    const set = new Set<number>();
    if (documentId === null) return set;
    set.add(documentId);
    this.links.forEach((link) => {
      if (link.kind === "contains") return;
      const source = (link.source as GraphNode).documentId;
      const target = (link.target as GraphNode).documentId;
      if (source === documentId) set.add(target);
      if (target === documentId) set.add(source);
    });
    return set;
  }

  private get chunkNodesShown() {
    return this.nodes.some((node) => node.kind === "chunk");
  }

  private hitDocuments() {
    return new Set(this.map.chunks.filter((chunk) => this.hits.has(chunk.id)).map((chunk) => chunk.document_id));
  }

  private draw() {
    const ratio = Math.min(window.devicePixelRatio, 2);
    const { context: c, view } = this;
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, width, height);
    const palette = colors();
    c.fillStyle = palette.bg;
    c.fillRect(0, 0, width, height);
    c.translate(width / 2 + view.x, height / 2 + view.y);
    c.scale(view.scale, view.scale);
    const focus = this.hover?.documentId ?? this.selected;
    const near = this.neighbors(focus);
    const hitDocuments = this.hitDocuments();
    const crowded = this.nodes.length > CROWDED_NODES;

    this.links.forEach((link) => {
      const source = link.source as GraphNode;
      const target = link.target as GraphNode;
      const hot = link.kind !== "contains" && near.has(source.documentId) && near.has(target.documentId) && focus !== null;
      const hit = link.kind === "contains" && target.chunkId !== undefined && this.hits.has(target.chunkId);
      c.strokeStyle = hit ? LIVE_COLOR : hot ? palette.accentText : link.kind === "link" ? palette.graphLink : link.kind === "contains" ? palette.graphContains : palette.graphSimilar;
      c.setLineDash(link.kind === "similar" ? [4 / view.scale, 4 / view.scale] : []);
      c.lineWidth = (hot || hit ? 1.6 : 1) / view.scale;
      c.globalAlpha = focus !== null && !hot && !near.has(source.documentId) ? 0.35 : 1;
      c.beginPath();
      c.moveTo(source.x!, source.y!);
      c.lineTo(target.x!, target.y!);
      c.stroke();
    });
    c.setLineDash([]);

    this.nodes.forEach((node) => {
      const hit = node.chunkId !== undefined && this.hits.has(node.chunkId);
      const active = node.documentId === this.selected || node === this.hover;
      c.globalAlpha = focus !== null && !near.has(node.documentId) ? 0.4 : 1;
      const holdsHit = node.kind === "document" && !this.chunkNodesShown && hitDocuments.has(node.documentId);
      c.fillStyle = hit || holdsHit ? LIVE_COLOR : node.kind === "document" ? colorForDocument(node.documentId) : palette.muted;
      c.beginPath();
      const radius = Math.max(node.radius, (node.kind === "document" ? 2.4 : 1.4) / view.scale);
      c.arc(node.x!, node.y!, hit ? radius * 1.6 : radius, 0, Math.PI * 2);
      c.fill();
      if (active && node.kind === "document") {
        c.strokeStyle = palette.accentText;
        c.lineWidth = 2 / view.scale;
        c.beginPath();
        c.arc(node.x!, node.y!, node.radius + 4 / view.scale, 0, Math.PI * 2);
        c.stroke();
      }
    });

    c.globalAlpha = 1;
    c.textAlign = "center";
    c.textBaseline = "top";
    c.font = `${(this.options.compact ? 10.5 : 12) / view.scale}px -apple-system, "Segoe UI", sans-serif`;
    const placed: [number, number, number, number][] = [];
    const overlaps = (box: [number, number, number, number]) => placed.some(([x, y, w, h]) => box[0] < x + w && x < box[0] + box[2] && box[1] < y + h && y < box[1] + box[3]);
    const lineHeight = (this.options.compact ? 13 : 15) / view.scale;
    const priority = (node: GraphNode) => (node.documentId === this.selected || node === this.hover ? 3 : hitDocuments.has(node.documentId) ? 2 : near.has(node.documentId) ? 1 : 0) * 1000 + node.radius;
    this.nodes
      .filter((node) => node.kind === "document")
      .filter((node) => this.filters.showLabels && (view.scale > (crowded ? 1.4 : 0.55) || (focus !== null && near.has(node.documentId)) || hitDocuments.has(node.documentId)))
      .sort((a, b) => priority(b) - priority(a))
      .forEach((node) => {
        const width = c.measureText(node.label).width;
        const top = node.y! + node.radius + LABEL_GAP / view.scale;
        const box: [number, number, number, number] = [node.x! - width / 2, top, width, lineHeight];
        if (priority(node) < 3000 && overlaps(box)) return;
        placed.push(box);
        c.fillStyle = near.has(node.documentId) || hitDocuments.has(node.documentId) ? palette.textStrong : palette.text2;
        c.fillText(node.label, node.x!, top);
      });
  }

  private toWorld(clientX: number, clientY: number): [number, number] {
    const bounds = this.host.getBoundingClientRect();
    return [
      (clientX - bounds.left - bounds.width / 2 - this.view.x) / this.view.scale,
      (clientY - bounds.top - bounds.height / 2 - this.view.y) / this.view.scale,
    ];
  }

  private nodeAt(clientX: number, clientY: number): GraphNode | null {
    const [x, y] = this.toWorld(clientX, clientY);
    let best: GraphNode | null = null;
    let bestDistance = 8 / this.view.scale;
    this.nodes.forEach((node) => {
      const distance = Math.hypot(node.x! - x, node.y! - y) - node.radius;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = node;
      }
    });
    return best;
  }

  private fitToNodes() {
    if (!this.nodes.length || !this.host.clientWidth) return;
    const xs = this.nodes.map((node) => node.x ?? 0);
    const ys = this.nodes.map((node) => node.y ?? 0);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const padding = this.options.compact ? 28 : 60;
    const scale = Math.min(
      (this.host.clientWidth - padding * 2) / Math.max(1, maxX - minX),
      (this.host.clientHeight - padding * 2) / Math.max(1, maxY - minY),
      this.options.compact ? 1.4 : 1.8,
    );
    this.view.scale = Math.max(MIN_SCALE, scale);
    this.view.x = -((minX + maxX) / 2) * this.view.scale;
    this.view.y = -((minY + maxY) / 2) * this.view.scale;
  }

  private bindPointer() {
    const canvas = this.canvas;
    canvas.style.touchAction = "none";
    canvas.addEventListener("pointerdown", (event) => {
      this.drag = { x: event.clientX, y: event.clientY, moved: 0 };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointermove", (event) => {
      if (this.drag) {
        const dx = event.clientX - this.drag.x;
        const dy = event.clientY - this.drag.y;
        this.drag = { x: event.clientX, y: event.clientY, moved: this.drag.moved + Math.abs(dx) + Math.abs(dy) };
        this.view.x += dx;
        this.view.y += dy;
        if (this.drag.moved > 4) this.userMovedView = true;
        this.requestRender();
        return;
      }
      const node = this.nodeAt(event.clientX, event.clientY);
      if (node !== this.hover) {
        this.hover = node;
        canvas.style.cursor = node ? "pointer" : "default";
        this.requestRender();
      }
    });
    canvas.addEventListener("pointerup", (event) => {
      const click = this.drag && this.drag.moved < 4;
      this.drag = null;
      if (!click) return;
      const node = this.nodeAt(event.clientX, event.clientY);
      if (node) this.options.onPickDocument?.(node.documentId);
    });
    canvas.addEventListener("pointerleave", () => {
      this.hover = null;
      this.requestRender();
    });
    canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      this.userMovedView = true;
      this.view.scale = Math.max(MIN_SCALE, Math.min(4, this.view.scale * (event.deltaY > 0 ? 0.9 : 1.1)));
      this.requestRender();
    }, { passive: false });
  }
}
