import * as THREE from "three";
import type { MapChunk, RagMap } from "../shared/api";
import { colorForDocument, LIVE_COLOR, shortName } from "../shared/colors";
import { escapeHtml, h, plainText, prefersReducedMotion } from "../shared/dom";
import { colors, onThemeChange } from "../shared/theme";

const DEFAULT_YAW = Math.PI / 4;
const DEFAULT_PITCH = 0.615;
const VIEW_SIZE = 3.3;
const RAY_GROW_MS = 700;
const PULSE_MS = 6000;
const PICK_RADIUS_PX = 10;
const HOVER_CARD_WIDTH = 260;
const HOVER_PREVIEW_CHARS = 140;

type Wall = { group: THREE.Group; normal: THREE.Vector3 };
type Highlight = { ids: Set<number>; ranks: Map<number, number>; query: [number, number, number] | null; startedAt: number };
const MAX_NAMED_DOCUMENTS = 40;
const MAX_RANK_LABELS = 8;
const DENSE_POINTS = 400;
const MAX_LABEL_CHARS = 24;

const VERTEX_SHADER = `
attribute float size;
attribute float alpha;
attribute vec3 tint;
varying vec3 vTint;
varying float vAlpha;
uniform float pixelRatio;
void main() {
  vTint = tint;
  vAlpha = alpha;
  gl_PointSize = size * pixelRatio;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT_SHADER = `
varying vec3 vTint;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - vec2(0.5));
  if (d > 0.5) discard;
  float edge = smoothstep(0.5, 0.38, d);
  gl_FragColor = vec4(vTint, vAlpha * edge);
}`;

function faceGroup(corners: THREE.Vector3[], gridLines: [THREE.Vector3, THREE.Vector3][], opacity: number): THREE.Group {
  const palette = colors();
  const group = new THREE.Group();
  const geometry = new THREE.BufferGeometry().setFromPoints([corners[0], corners[1], corners[2], corners[0], corners[2], corners[3]]);
  group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.cubeWall), transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false })));
  const outline = [0, 1, 2, 3].flatMap((i) => [corners[i], corners[(i + 1) % 4]]);
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(outline), new THREE.LineBasicMaterial({ color: new THREE.Color(palette.cubeEdge) })));
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(gridLines.flat()), new THREE.LineBasicMaterial({ color: new THREE.Color(palette.cubeGrid) })));
  return group;
}

function vec(x: number, y: number, z: number) {
  return new THREE.Vector3(x, y, z);
}

export type CubeOptions = { compact: boolean; onPick?: (chunk: MapChunk) => void };

export class Cube {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  private walls: Wall[] = [];
  private points?: THREE.Points;
  private rayLayer: SVGSVGElement;
  private queryOrigin: THREE.Vector3 | null = null;
  private labelLayer: HTMLDivElement;
  private chunks: MapChunk[] = [];
  private documentNames = new Map<number, string>();
  private firstChunkByDocument = new Map<number, MapChunk>();
  private hitChunks: MapChunk[] = [];
  private dimsLabel: HTMLDivElement;
  private selectedDocument: number | null = null;
  private highlight: Highlight | null = null;
  private yaw = DEFAULT_YAW;
  private pitch = DEFAULT_PITCH;
  private spinning = false;
  private frame = 0;
  private dragFrom: [number, number] | null = null;
  private dragDistance = 0;
  private resizeObserver: ResizeObserver;
  private spinButton: HTMLButtonElement;
  private hoverLayer: HTMLDivElement;
  private hoverAt: [number, number] | null = null;
  private hovered: MapChunk | null = null;

  constructor(private host: HTMLElement, private options: CubeOptions) {
    host.classList.add("canvas-host");
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(new THREE.Color(colors().bg), 1);
    host.append(this.renderer.domElement);
    this.rayLayer = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.rayLayer.setAttribute("class", "rays");
    this.rayLayer.setAttribute("aria-hidden", "true");
    host.append(this.rayLayer);
    this.labelLayer = h("div", "labels");
    host.append(this.labelLayer);
    this.hoverLayer = h("div", "cube-hover");
    this.hoverLayer.setAttribute("aria-hidden", "true");
    host.append(this.hoverLayer);
    this.dimsLabel = h("div", "cube-dims", "");
    if (!options.compact) host.append(this.dimsLabel);
    const tools = h("div", "cube-tools");
    const reset = h("button", "pill-btn", "Vista inicial");
    this.spinButton = h("button", "pill-btn", "Girar");
    reset.addEventListener("click", () => this.resetView());
    this.spinButton.addEventListener("click", () => this.toggleSpin());
    tools.append(reset, this.spinButton);
    host.append(tools);
    this.buildBox();
    this.bindPointer();
    onThemeChange(() => this.applyTheme());
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
  }

  setData(map: RagMap) {
    this.chunks = map.chunks;
    this.dimsLabel.textContent = map.dims ? `${map.dims} dim → 3D (PCA)` : "";
    this.firstChunkByDocument = new Map();
    map.chunks.forEach((chunk) => { if (!this.firstChunkByDocument.has(chunk.document_id)) this.firstChunkByDocument.set(chunk.document_id, chunk); });
    this.hitChunks = this.highlight ? this.chunks.filter((chunk) => this.highlight!.ids.has(chunk.id)) : [];
    this.documentNames = new Map(map.documents.map((document) => [document.id, document.name.split("/").pop() ?? document.name]));
    this.rebuildPoints();
    this.requestRender();
  }

  selectDocument(documentId: number | null) {
    this.selectedDocument = documentId;
    this.paintPoints(performance.now());
    this.requestRender();
  }

  showHits(chunkIds: number[], query: [number, number, number] | null) {
    this.highlight = chunkIds.length
      ? { ids: new Set(chunkIds), ranks: new Map(chunkIds.map((id, index) => [id, index + 1])), query, startedAt: performance.now() }
      : null;
    this.hitChunks = this.highlight ? this.chunks.filter((chunk) => this.highlight!.ids.has(chunk.id)) : [];
    this.rebuildRays();
    this.requestRender();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.renderer.dispose();
    this.host.innerHTML = "";
  }

  private floor?: THREE.Group;

  private applyTheme() {
    if (this.floor) this.scene.remove(this.floor);
    this.walls.forEach((wall) => this.scene.remove(wall.group));
    this.buildBox();
    this.renderer.setClearColor(new THREE.Color(colors().bg), 1);
    this.requestRender();
  }

  private buildBox() {
    const ticks = [-0.5, 0, 0.5];
    const floor = faceGroup(
      [vec(-1, -1, -1), vec(1, -1, -1), vec(1, -1, 1), vec(-1, -1, 1)],
      ticks.flatMap((t) => [[vec(t, -1, -1), vec(t, -1, 1)], [vec(-1, -1, t), vec(1, -1, t)]] as [THREE.Vector3, THREE.Vector3][]),
      0.1,
    );
    this.floor = floor;
    this.scene.add(floor);
    const sides: [THREE.Vector3, THREE.Vector3[], (t: number) => [THREE.Vector3, THREE.Vector3][]][] = [
      [vec(-1, 0, 0), [vec(-1, -1, -1), vec(-1, 1, -1), vec(-1, 1, 1), vec(-1, -1, 1)], (t) => [[vec(-1, t, -1), vec(-1, t, 1)], [vec(-1, -1, t), vec(-1, 1, t)]]],
      [vec(1, 0, 0), [vec(1, -1, -1), vec(1, 1, -1), vec(1, 1, 1), vec(1, -1, 1)], (t) => [[vec(1, t, -1), vec(1, t, 1)], [vec(1, -1, t), vec(1, 1, t)]]],
      [vec(0, 0, -1), [vec(-1, -1, -1), vec(1, -1, -1), vec(1, 1, -1), vec(-1, 1, -1)], (t) => [[vec(-1, t, -1), vec(1, t, -1)], [vec(t, -1, -1), vec(t, 1, -1)]]],
      [vec(0, 0, 1), [vec(-1, -1, 1), vec(1, -1, 1), vec(1, 1, 1), vec(-1, 1, 1)], (t) => [[vec(-1, t, 1), vec(1, t, 1)], [vec(t, -1, 1), vec(t, 1, 1)]]],
    ];
    this.walls = sides.map(([normal, corners, lines]) => {
      const group = faceGroup(corners, ticks.flatMap(lines), 0.06);
      this.scene.add(group);
      return { group, normal };
    });
  }

  private rebuildPoints() {
    if (this.points) {
      this.scene.remove(this.points);
      this.points.geometry.dispose();
    }
    const count = this.chunks.length;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.chunks.flatMap((chunk) => chunk.xyz), 3));
    geometry.setAttribute("tint", new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute("size", new THREE.Float32BufferAttribute(new Float32Array(count), 1));
    geometry.setAttribute("alpha", new THREE.Float32BufferAttribute(new Float32Array(count), 1));
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: { pixelRatio: { value: this.renderer.getPixelRatio() } },
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.renderOrder = 5;
    this.scene.add(this.points);
    this.paintPoints(performance.now());
    this.rebuildRays();
  }

  private paintPoints(now: number) {
    if (!this.points) return;
    const tint = this.points.geometry.getAttribute("tint") as THREE.BufferAttribute;
    const size = this.points.geometry.getAttribute("size") as THREE.BufferAttribute;
    const alpha = this.points.geometry.getAttribute("alpha") as THREE.BufferAttribute;
    const density = Math.min(1, Math.max(0.35, Math.sqrt(DENSE_POINTS / Math.max(1, this.chunks.length))));
    const base = (this.options.compact ? 7 : 11) * density;
    const hitSize = this.options.compact ? 11 : 17;
    const restAlpha = 0.35 + 0.6 * density;
    const pulse = this.highlight ? 1 + 0.35 * Math.max(0, Math.sin((now - this.highlight.startedAt) / 160)) * this.fade(now) : 1;
    const color = new THREE.Color();
    this.chunks.forEach((chunk, index) => {
      const hit = this.highlight?.ids.has(chunk.id);
      const selected = this.selectedDocument === chunk.document_id;
      const dimmed = (this.highlight && !hit) || (this.selectedDocument !== null && !selected && !this.highlight);
      color.set(hit ? LIVE_COLOR : colorForDocument(chunk.document_id));
      tint.setXYZ(index, color.r, color.g, color.b);
      size.setX(index, hit ? hitSize * pulse : selected ? base * 1.4 : base);
      alpha.setX(index, hit ? 1 : dimmed ? 0.18 : restAlpha);
    });
    tint.needsUpdate = size.needsUpdate = alpha.needsUpdate = true;
  }

  private queryPoint(): THREE.Vector3 | null {
    const query = this.highlight?.query;
    return query ? vec(...query) : null;
  }

  private rebuildRays() {
    this.queryOrigin = this.queryPoint();
  }

  private drawRays(now: number) {
    const origin = this.queryOrigin;
    if (!origin || !this.highlight) {
      this.rayLayer.innerHTML = "";
      this.rayLayer.dataset.markup = "";
      return;
    }
    const progress = prefersReducedMotion() ? 1 : Math.min(1, (now - this.highlight.startedAt) / RAY_GROW_MS);
    const eased = 1 - Math.pow(1 - progress, 3);
    const [ox, oy] = this.screenOf([origin.x, origin.y, origin.z]).map(Math.round);
    const hits = this.hitChunks;
    const rays = hits.map((chunk) => {
      const [tx, ty] = this.screenOf(chunk.xyz).map(Math.round);
      const rank = this.highlight!.ranks.get(chunk.id) ?? 1;
      const width = Math.max(1.2, 3 - rank * 0.4);
      return `<line x1="${ox}" y1="${oy}" x2="${ox + (tx - ox) * eased}" y2="${oy + (ty - oy) * eased}" stroke="${LIVE_COLOR}" stroke-width="${width}" stroke-linecap="round" class="ray"/>`;
    }).join("");
    const star = `<path transform="translate(${ox} ${oy}) scale(${this.options.compact ? 0.55 : 0.85})" d="M0-14 4-5 14-4 6 3 9 13 0 8-9 13-6 3-14-4-4-5Z" fill="${LIVE_COLOR}" stroke="#1e1e1e" stroke-width="2"/>`;
    const markup = rays + star;
    if (markup !== this.rayLayer.dataset.markup) {
      this.rayLayer.innerHTML = markup;
      this.rayLayer.dataset.markup = markup;
    }
  }

  private fade(now: number): number {
    if (!this.highlight) return 0;
    return Math.max(0, 1 - (now - this.highlight.startedAt) / PULSE_MS);
  }

  private isAnimating(now: number): boolean {
    if (prefersReducedMotion()) return false;
    return this.spinning || (!!this.highlight && now - this.highlight.startedAt < PULSE_MS);
  }

  private placeCamera() {
    const distance = 10;
    this.camera.position.set(
      Math.sin(this.yaw) * Math.cos(this.pitch) * distance,
      Math.sin(this.pitch) * distance,
      Math.cos(this.yaw) * Math.cos(this.pitch) * distance,
    );
    this.camera.lookAt(0, -0.1, 0);
    const toCamera = this.camera.position.clone().normalize();
    this.walls.forEach((wall) => { wall.group.visible = wall.normal.dot(toCamera) < 0; });
  }

  private resize() {
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = `${width}px`;
    this.renderer.domElement.style.height = `${height}px`;
    const aspect = width / height;
    const half = VIEW_SIZE / 2;
    const [w, hh] = aspect >= 1 ? [half * aspect, half] : [half, half / aspect];
    Object.assign(this.camera, { left: -w, right: w, top: hh, bottom: -hh });
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  private requestRender() {
    if (this.frame) return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0;
      this.draw(now);
      if (this.isAnimating(now)) this.requestRender();
    });
  }

  private draw(now: number) {
    if (this.spinning && !prefersReducedMotion()) this.yaw += 0.004;
    this.placeCamera();
    this.paintPoints(now);
    this.renderer.render(this.scene, this.camera);
    this.drawLabels();
    this.drawRays(now);
    this.drawHover();
  }

  private nearestChunk(x: number, y: number): MapChunk | null {
    let best: MapChunk | null = null;
    let bestDistance = PICK_RADIUS_PX;
    this.chunks.forEach((chunk) => {
      const [px, py] = this.screenOf(chunk.xyz);
      const distance = Math.hypot(px - x, py - y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = chunk;
      }
    });
    return best;
  }

  private hoverCard(chunk: MapChunk): string {
    const rank = this.highlight?.ranks.get(chunk.id);
    const name = this.documentNames.get(chunk.document_id) ?? "";
    const title = `<div class="cube-hover-title"><span class="dot" style="background:${colorForDocument(chunk.document_id)}"></span>
        <span class="name">${escapeHtml(shortName(name))}</span><span class="meta">#${chunk.position + 1}</span></div>`;
    if (this.options.compact) return title + (rank ? `<div class="cube-hover-rank">resultado #${rank}</div>` : "");
    const preview = plainText(chunk.preview).replace(/\s+/g, " ").trim().slice(0, HOVER_PREVIEW_CHARS);
    return `
      <div class="cube-hover-title"><span class="dot" style="background:${colorForDocument(chunk.document_id)}"></span>
        <span class="name">${escapeHtml(shortName(name))}</span><span class="meta">#${chunk.position + 1}</span></div>
      ${rank ? `<div class="cube-hover-rank">resultado #${rank}</div>` : ""}
      <div class="cube-hover-text">${escapeHtml(preview)}…</div>
      <div class="cube-hover-hint">clic para abrir</div>`;
  }

  private drawHover() {
    const chunk = this.hoverAt && !this.dragFrom ? this.nearestChunk(...this.hoverAt) : null;
    this.renderer.domElement.style.cursor = this.dragFrom ? "grabbing" : chunk && this.options.onPick ? "pointer" : "grab";
    if (!chunk) {
      this.hovered = null;
      this.hoverLayer.innerHTML = "";
      return;
    }
    const [x, y] = this.screenOf(chunk.xyz);
    if (chunk !== this.hovered) {
      this.hovered = chunk;
      this.hoverLayer.innerHTML = `<span class="cube-hover-ring"></span><div class="cube-hover-card${this.options.compact ? " compact" : ""}">${this.hoverCard(chunk)}</div>`;
    }
    const ring = this.hoverLayer.querySelector<HTMLElement>(".cube-hover-ring")!;
    const card = this.hoverLayer.querySelector<HTMLElement>(".cube-hover-card")!;
    ring.style.transform = `translate(${x}px, ${y}px)`;
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    const cardWidth = this.options.compact ? Math.min(card.scrollWidth, width - 16) : Math.min(HOVER_CARD_WIDTH, width - 16);
    card.style.width = this.options.compact ? "" : `${cardWidth}px`;
    card.style.maxWidth = `${width - 16}px`;
    const left = this.options.compact ? Math.max(8, Math.min(width - cardWidth - 8, x - cardWidth / 2)) : x + 14 + cardWidth > width - 8 ? Math.max(8, x - 14 - cardWidth) : x + 14;
    const top = this.options.compact
      ? (y - card.offsetHeight - 12 < 8 ? y + 12 : y - card.offsetHeight - 12)
      : Math.max(8, Math.min(height - card.offsetHeight - 8, y - card.offsetHeight / 2));
    card.style.transform = `translate(${left}px, ${top}px)`;
  }

  private screenOf(xyz: [number, number, number]): [number, number] {
    const projected = vec(...xyz).project(this.camera);
    return [(projected.x + 1) / 2 * this.host.clientWidth, (1 - projected.y) / 2 * this.host.clientHeight];
  }

  private labeledChunks(): { chunk: MapChunk; rank?: number; name: boolean }[] {
    const fewDocuments = this.documentNames.size <= MAX_NAMED_DOCUMENTS;
    const named = new Set<number>();
    const picked: { chunk: MapChunk; rank?: number; name: boolean }[] = [];
    const nameFor = (chunk: MapChunk) => {
      if (named.has(chunk.document_id)) return false;
      named.add(chunk.document_id);
      return true;
    };
    this.hitChunks.forEach((chunk) => {
      const rank = this.highlight!.ranks.get(chunk.id);
      if (rank === undefined || rank > MAX_RANK_LABELS) return;
      picked.push({ chunk, rank, name: !this.options.compact && !fewDocuments && nameFor(chunk) });
    });
    const namedDocuments = !this.options.compact && fewDocuments
      ? [...this.firstChunkByDocument.values()]
      : this.selectedDocument !== null && this.firstChunkByDocument.has(this.selectedDocument) ? [this.firstChunkByDocument.get(this.selectedDocument)!] : [];
    namedDocuments.forEach((chunk) => { if (nameFor(chunk)) picked.push({ chunk, name: true }); });
    return picked;
  }

  private drawLabels() {
    const labels = this.labeledChunks().map(({ chunk, rank, name }) => {
      const [x, y] = this.screenOf(chunk.xyz);
      const rankLabel = rank ? `<span class="label hit" style="left:${x}px;top:${y}px">#${rank}</span>` : "";
      const full = this.documentNames.get(chunk.document_id) ?? "";
      const text = full.length > MAX_LABEL_CHARS ? `${full.slice(0, MAX_LABEL_CHARS - 1)}…` : full;
      const nameLabel = name ? `<span class="label" style="left:${x}px;top:${y}px">${text.replace(/[&<>"]/g, "")}</span>` : "";
      return rankLabel + nameLabel;
    });
    const markup = labels.join("");
    if (markup !== this.labelLayer.dataset.markup) {
      this.labelLayer.innerHTML = markup;
      this.labelLayer.dataset.markup = markup;
    }
  }

  private resetView() {
    this.yaw = DEFAULT_YAW;
    this.pitch = DEFAULT_PITCH;
    this.camera.zoom = 1;
    this.camera.updateProjectionMatrix();
    this.spinning = false;
    this.spinButton.textContent = "Girar";
    this.requestRender();
  }

  private toggleSpin() {
    this.spinning = !this.spinning;
    this.spinButton.textContent = this.spinning ? "Pausar giro" : "Girar";
    this.requestRender();
  }

  private bindPointer() {
    const canvas = this.renderer.domElement;
    canvas.style.cursor = "grab";
    canvas.style.touchAction = "none";
    canvas.addEventListener("pointerdown", (event) => {
      this.dragFrom = [event.clientX, event.clientY];
      this.dragDistance = 0;
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor = "grabbing";
    });
    canvas.addEventListener("pointermove", (event) => {
      const bounds = this.host.getBoundingClientRect();
      this.hoverAt = [event.clientX - bounds.left, event.clientY - bounds.top];
      if (!this.dragFrom) return this.requestRender();
      const dx = event.clientX - this.dragFrom[0];
      const dy = event.clientY - this.dragFrom[1];
      this.dragFrom = [event.clientX, event.clientY];
      this.dragDistance += Math.abs(dx) + Math.abs(dy);
      this.yaw -= dx * 0.01;
      this.pitch = Math.max(0.15, Math.min(1.35, this.pitch + dy * 0.008));
      this.requestRender();
    });
    canvas.addEventListener("pointerup", (event) => {
      const wasClick = this.dragDistance < 4;
      this.dragFrom = null;
      if (wasClick) this.pick(event);
      this.requestRender();
    });
    canvas.addEventListener("pointerleave", () => {
      this.hoverAt = null;
      this.requestRender();
    });
    canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      this.camera.zoom = Math.max(0.6, Math.min(5, this.camera.zoom * (event.deltaY > 0 ? 0.9 : 1.1)));
      this.camera.updateProjectionMatrix();
      this.requestRender();
    }, { passive: false });
  }

  private pick(event: PointerEvent) {
    if (!this.options.onPick) return;
    const bounds = this.host.getBoundingClientRect();
    const best = this.nearestChunk(event.clientX - bounds.left, event.clientY - bounds.top);
    if (best) this.options.onPick(best);
  }
}
