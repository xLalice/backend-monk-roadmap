import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BossRaidDefinition,
  NodeUnlockState,
  PlayerSaveState,
  RealmDefinition,
  SkillNode,
} from '../types/game';
import {
  canChallengeBoss,
  getNodeState,
  isNodeDimEdgeOfFog,
} from '../engine/store';
import { extractSvgPathStrings, getGameIconBody } from '../engine/iconRegistry';

export interface SkillTreeCanvasProps {
  realm: RealmDefinition;
  nodes: SkillNode[]; // The 14 nodes belonging to this realm
  boss: BossRaidDefinition;
  save: PlayerSaveState;
  selectedId: string; // Either a SkillNode.id or boss.id
  onSelectNode: (nodeId: string) => void;
  onSelectBoss: (bossId: string) => void;
  onDoubleClickTarget?: (id: string, isBoss: boolean) => void;
  onHoverSound?: () => void;
}

interface CameraState {
  x: number;
  y: number;
  scale: number;
  targetX: number;
  targetY: number;
  targetScale: number;
}

interface Point2D {
  x: number;
  y: number;
}

interface PolylineConduit {
  key: string;
  fromId: string;
  toId: string;
  isBossLink: boolean;
  points: Point2D[];
  segLengths: number[];
  totalLength: number;
  junctions: Point2D[];
}

interface EmberParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  spin: number;
  burst: boolean;
  hue: 'gold' | 'white-gold' | 'crimson';
}

interface FogWisp {
  baseX: number;
  baseY: number;
  radius: number;
  speedX: number;
  speedY: number;
  phase: number;
  alpha: number;
}

interface CachedImageEntry {
  img: HTMLImageElement | null;
  ready: boolean;
  failed: boolean;
  triedFallbackExt: boolean;
}

interface NavCandidate {
  id: string;
  x: number;
  y: number;
  isBoss: boolean;
}

const WORLD_W = 1000;
const WORLD_H = 1180;
const BOSS_X = 500;
const BOSS_Y = 1085;
const BRANCH_X: [number, number, number] = [200, 500, 800];
const BRANCH_Y = 48;

const NODE_R = 36;
const KEYSTONE_R = 42;
const BOSS_R = 54;

const MIN_ZOOM_CAP = 0.55;
const MAX_ZOOM = 1.85;

const FOG_SCALE = 0.5;
const FOG_W = WORLD_W * FOG_SCALE;
const FOG_H = WORLD_H * FOG_SCALE;

const AMBIENT_EMBER_COUNT = 26;
const UNLOCK_BURST_COUNT = 45;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getNodeRadius(node: SkillNode): number {
  return node.tier === 5 ? KEYSTONE_R : NODE_R;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(212, 162, 76, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function buildConduitPolyline(
  x1: number,
  y1: number,
  r1: number,
  x2: number,
  y2: number,
  r2: number,
  isBossLink: boolean
): { points: Point2D[]; junctions: Point2D[] } {
  const startY = y1 + r1 - 2;
  const endY = y2 - r2 + 2;
  const dx = x2 - x1;

  if (Math.abs(dx) < 4) {
    return {
      points: [
        { x: x1, y: startY },
        { x: x2, y: endY },
      ],
      junctions: [],
    };
  }

  const sign = dx > 0 ? 1 : -1;
  const absDx = Math.abs(dx);

  if (isBossLink) {
    const bendY = startY + (endY - startY) * 0.44;
    const chamfer = Math.min(28, absDx * 0.3);
    const p1 = { x: x1, y: startY };
    const p2 = { x: x1, y: bendY - chamfer };
    const p3 = { x: x1 + sign * chamfer, y: bendY };
    const p4 = { x: x2 - sign * chamfer, y: bendY };
    const p5 = { x: x2, y: bendY + chamfer };
    const p6 = { x: x2, y: endY };
    return { points: [p1, p2, p3, p4, p5, p6], junctions: [p3, p4] };
  }

  const midY = (startY + endY) * 0.5;
  const chamfer = Math.min(34, absDx * 0.25, Math.abs(endY - startY) * 0.3);

  const p1 = { x: x1, y: startY };
  const p2 = { x: x1, y: midY - chamfer };
  const p3 = { x: x1 + sign * chamfer, y: midY };
  const p4 = { x: x2 - sign * chamfer, y: midY };
  const p5 = { x: x2, y: midY + chamfer };
  const p6 = { x: x2, y: endY };

  return {
    points: [p1, p2, p3, p4, p5, p6],
    junctions: [p3, p4],
  };
}

function measurePolyline(points: Point2D[]): { segLengths: number[]; totalLength: number } {
  const segLengths: number[] = [];
  let totalLength = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    segLengths.push(len);
    totalLength += len;
  }
  return { segLengths, totalLength };
}

function samplePolyline(conduit: PolylineConduit, t: number): Point2D {
  const target = clamp(t, 0, 1) * conduit.totalLength;
  let acc = 0;
  for (let i = 0; i < conduit.segLengths.length; i++) {
    const len = conduit.segLengths[i];
    if (acc + len >= target || i === conduit.segLengths.length - 1) {
      const localT = len > 0.001 ? (target - acc) / len : 0;
      const a = conduit.points[i];
      const b = conduit.points[i + 1];
      return {
        x: a.x + (b.x - a.x) * localT,
        y: a.y + (b.y - a.y) * localT,
      };
    }
    acc += len;
  }
  return conduit.points[0];
}

function tracePoints(ctx: CanvasRenderingContext2D, points: Point2D[]): void {
  if (points.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i].x, points[i].y);
  }
}

function drawDiamond(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 3 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out.trimEnd()}…`;
}

function spawnAmbientEmber(rand: () => number, initial = false): EmberParticle {
  return {
    x: 50 + rand() * (WORLD_W - 100),
    y: initial ? rand() * WORLD_H : WORLD_H + 10 + rand() * 40,
    vx: (rand() - 0.5) * 14,
    vy: -(12 + rand() * 24),
    life: initial ? rand() * 8 : 0,
    maxLife: 6 + rand() * 7,
    size: 1.2 + rand() * 2.1,
    spin: rand() * Math.PI * 2,
    burst: false,
    hue: rand() > 0.72 ? 'white-gold' : 'gold',
  };
}

function spawnUnlockBurst(x: number, y: number, count = UNLOCK_BURST_COUNT): EmberParticle[] {
  const out: EmberParticle[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const speed = 55 + Math.random() * 195;
    out.push({
      x: x + Math.cos(angle) * (10 + Math.random() * 16),
      y: y + Math.sin(angle) * (10 + Math.random() * 16),
      vx: Math.cos(angle) * speed * 0.85,
      vy: Math.sin(angle) * speed - 65 - Math.random() * 80,
      life: 0,
      maxLife: 0.9 + Math.random() * 1.1,
      size: 1.8 + Math.random() * 3.4,
      spin: Math.random() * Math.PI * 2,
      burst: true,
      hue: i % 5 === 0 ? 'white-gold' : i % 7 === 0 ? 'crimson' : 'gold',
    });
  }
  return out;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const cr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + cr, y);
  ctx.lineTo(x + w - cr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
  ctx.lineTo(x + w, y + h - cr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
  ctx.lineTo(x + cr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
  ctx.lineTo(x, y + cr);
  ctx.quadraticCurveTo(x, y, x + cr, y);
  ctx.closePath();
}

function drawPadlockGlyph(ctx: CanvasRenderingContext2D, cx: number, cy: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy - 2.6, 3.3, Math.PI, 0, false);
  ctx.stroke();
  drawRoundedRect(ctx, cx - 4.4, cy - 2.2, 8.8, 7.2, 1.4);
  ctx.fill();
  ctx.fillStyle = '#0c0d11';
  ctx.beginPath();
  ctx.arc(cx, cy + 1.0, 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCrownBadge(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.save();
  // Outer embossed medallion seal
  ctx.shadowColor = 'rgba(255, 204, 92, 0.85)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#1d1408';
  ctx.beginPath();
  ctx.arc(cx, cy, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = '#f8d275';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.stroke();

  // Fleur-de-lis / crown icon silhouette
  ctx.fillStyle = '#ffe59c';
  ctx.font = '700 13px "Cinzel", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('⚜', cx, cy + 0.8);
  ctx.restore();
}

function drawLaurelWreath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.save();
  ctx.strokeStyle = '#f4c762';
  ctx.fillStyle = '#f7d584';
  const leafCount = 9;
  for (const side of [-1, 1]) {
    for (let i = 0; i < leafCount; i++) {
      const t = i / (leafCount - 1);
      const ang = side === -1 ? Math.PI * 0.62 + t * Math.PI * 0.62 : Math.PI * 0.38 - t * Math.PI * 0.62;
      const lx = cx + Math.cos(ang) * (r + 12);
      const ly = cy + Math.sin(ang) * (r + 12);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(ang + Math.PI * 0.5 + side * 0.35);
      ctx.beginPath();
      ctx.ellipse(0, 0, 3.2, 7.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}

export const SkillTreeCanvas: React.FC<SkillTreeCanvasProps> = ({
  realm,
  nodes,
  boss,
  save,
  selectedId,
  onSelectNode,
  onSelectBoss,
  onDoubleClickTarget,
  onHoverSound,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fogCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [zoomPct, setZoomPct] = useState<number>(65);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const viewportRef = useRef<{ w: number; h: number; dpr: number }>({ w: 960, h: 720, dpr: 1 });
  const camRef = useRef<CameraState>({
    x: 0,
    y: 0,
    scale: 0.65,
    targetX: 0,
    targetY: 0,
    targetScale: 0.65,
  });
  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    camStartX: number;
    camStartY: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    camStartX: 0,
    camStartY: 0,
    moved: false,
  });

  const hoveredIdRef = useRef<string | null>(null);
  const reducedMotionRef = useRef<boolean>(false);

  // Offscreen caches
  const pathCacheRef = useRef<Map<string, Path2D[]>>(new Map());
  const stoneEntryRef = useRef<{ img: HTMLImageElement | null; ready: boolean; pattern: CanvasPattern | null }>({
    img: null,
    ready: false,
    pattern: null,
  });
  const bossImgMapRef = useRef<Map<string, CachedImageEntry>>(new Map());
  const particlesRef = useRef<EmberParticle[]>([]);
  const prevUnlockedRef = useRef<{ realmId: string; map: Record<string, 'bronze' | 'gold'> } | null>(null);
  const randRef = useRef<() => number>(createSeededRandom(70419));
  const lastZoomDisplayRef = useRef<number>(65);
  const hasFittedRef = useRef<boolean>(false);

  // Live props refs for 60fps rAF loop without re-subscribing
  const liveRef = useRef({
    realm,
    nodes,
    boss,
    save,
    selectedId,
    onSelectNode,
    onSelectBoss,
    onDoubleClickTarget,
    onHoverSound,
  });
  liveRef.current = {
    realm,
    nodes,
    boss,
    save,
    selectedId,
    onSelectNode,
    onSelectBoss,
    onDoubleClickTarget,
    onHoverSound,
  };

  // Pre-build deterministic volumetric fog cloud wisps
  const fogWisps = useMemo<FogWisp[]>(() => {
    const r = createSeededRandom(91337);
    const list: FogWisp[] = [];
    for (let i = 0; i < 42; i++) {
      list.push({
        baseX: r() * WORLD_W,
        baseY: 60 + r() * (WORLD_H - 60),
        radius: 130 + r() * 170,
        speedX: (r() - 0.5) * 14,
        speedY: (r() - 0.5) * 6,
        phase: r() * Math.PI * 2,
        alpha: 0.14 + r() * 0.22,
      });
    }
    return list;
  }, []);

  // Pre-compute conduit polylines whenever nodes or boss change
  const conduits = useMemo<PolylineConduit[]>(() => {
    const byId = new Map<string, SkillNode>();
    for (const n of nodes) byId.set(n.id, n);

    const list: PolylineConduit[] = [];
    for (const child of nodes) {
      const childR = getNodeRadius(child);
      for (const reqId of child.requires) {
        const parent = byId.get(reqId);
        if (!parent) continue;
        const parentR = getNodeRadius(parent);
        const { points, junctions } = buildConduitPolyline(
          parent.x,
          parent.y,
          parentR,
          child.x,
          child.y,
          childR,
          false
        );
        const { segLengths, totalLength } = measurePolyline(points);
        list.push({
          key: `${parent.id}->${child.id}`,
          fromId: parent.id,
          toId: child.id,
          isBossLink: false,
          points,
          segLengths,
          totalLength,
          junctions,
        });
      }
    }

    // Converging conduits from every Tier-5 Keystone down to Apex Boss
    for (const node of nodes) {
      if (node.tier !== 5) continue;
      const { points, junctions } = buildConduitPolyline(
        node.x,
        node.y,
        getNodeRadius(node),
        BOSS_X,
        BOSS_Y,
        BOSS_R,
        true
      );
      const { segLengths, totalLength } = measurePolyline(points);
      list.push({
        key: `${node.id}->${boss.id}`,
        fromId: node.id,
        toId: boss.id,
        isBossLink: true,
        points,
        segLengths,
        totalLength,
        junctions,
      });
    }

    return list;
  }, [nodes, boss.id]);

  const conduitsRef = useRef<PolylineConduit[]>(conduits);
  conduitsRef.current = conduits;

  // Helper: cached Path2D vector glyph paths
  const getIconPaths = useCallback((iconKey: string): Path2D[] | null => {
    if (typeof Path2D === 'undefined') return null;
    const cached = pathCacheRef.current.get(iconKey);
    if (cached) return cached;
    try {
      const body = getGameIconBody(iconKey);
      const strings = extractSvgPathStrings(body);
      const paths = strings.map((d) => new Path2D(d));
      pathCacheRef.current.set(iconKey, paths);
      return paths;
    } catch {
      pathCacheRef.current.set(iconKey, []);
      return [];
    }
  }, []);

  // Compute min zoom allowing full fit even in compact viewports
  const getMinZoom = useCallback(() => {
    const { w, h } = viewportRef.current;
    const fitScale = Math.min((w - 40) / WORLD_W, (h - 24) / WORLD_H);
    return Math.min(MIN_ZOOM_CAP, Math.max(0.32, fitScale * 0.94));
  }, []);

  const clampCameraTargets = useCallback(
    (tx: number, ty: number, ts: number) => {
      const { w, h } = viewportRef.current;
      const minZ = getMinZoom();
      const s = clamp(ts, minZ, MAX_ZOOM);
      const scaledW = WORLD_W * s;
      const scaledH = WORLD_H * s;
      const marginX = Math.max(110, w * 0.25);
      const marginY = Math.max(90, h * 0.22);

      let nx = tx;
      let ny = ty;

      if (scaledW <= w) {
        nx = (w - scaledW) * 0.5;
      } else {
        nx = clamp(tx, w - scaledW - marginX, marginX);
      }

      if (scaledH <= h) {
        ny = (h - scaledH) * 0.5;
      } else {
        ny = clamp(ty, h - scaledH - marginY, marginY);
      }

      return { x: nx, y: ny, scale: s };
    },
    [getMinZoom]
  );

  const fitRealm = useCallback(
    (instant = false) => {
      const { w, h } = viewportRef.current;
      const padX = 36;
      const padY = 20;
      const rawFit = Math.min((w - padX * 2) / WORLD_W, (h - padY * 2) / WORLD_H);
      const targetScale = clamp(rawFit, Math.max(0.32, rawFit), MAX_ZOOM);
      const targetX = (w - WORLD_W * targetScale) * 0.5;
      const targetY = (h - WORLD_H * targetScale) * 0.5;

      const cam = camRef.current;
      cam.targetX = targetX;
      cam.targetY = targetY;
      cam.targetScale = targetScale;

      if (instant) {
        cam.x = targetX;
        cam.y = targetY;
        cam.scale = targetScale;
        const pct = Math.round(targetScale * 100);
        lastZoomDisplayRef.current = pct;
        setZoomPct(pct);
      }
    },
    []
  );

  const centerOnPoint = useCallback(
    (wx: number, wy: number, desiredScale?: number) => {
      const { w, h } = viewportRef.current;
      const cam = camRef.current;
      const nextScale = desiredScale !== undefined ? desiredScale : Math.max(cam.targetScale, 0.85);
      const clamped = clampCameraTargets(w * 0.5 - wx * nextScale, h * 0.5 - wy * nextScale, nextScale);
      cam.targetX = clamped.x;
      cam.targetY = clamped.y;
      cam.targetScale = clamped.scale;
    },
    [clampCameraTargets]
  );

  const centerActive = useCallback(() => {
    const { nodes: list, boss: b, selectedId: selId } = liveRef.current;
    if (selId === b.id) {
      centerOnPoint(BOSS_X, BOSS_Y, Math.max(camRef.current.targetScale, 0.88));
      return;
    }
    const found = list.find((n) => n.id === selId);
    if (found) {
      centerOnPoint(found.x, found.y, Math.max(camRef.current.targetScale, 0.88));
    } else {
      fitRealm(false);
    }
  }, [centerOnPoint, fitRealm]);

  const zoomBy = useCallback(
    (factor: number) => {
      const { w, h } = viewportRef.current;
      const cam = camRef.current;
      const cx = w * 0.5;
      const cy = h * 0.5;
      const wx = (cx - cam.targetX) / cam.targetScale;
      const wy = (cy - cam.targetY) / cam.targetScale;
      const clamped = clampCameraTargets(
        cx - wx * (cam.targetScale * factor),
        cy - wy * (cam.targetScale * factor),
        cam.targetScale * factor
      );
      cam.targetX = clamped.x;
      cam.targetY = clamped.y;
      cam.targetScale = clamped.scale;
    },
    [clampCameraTargets]
  );

  const hitTestWorld = useCallback((wx: number, wy: number): { id: string; isBoss: boolean } | null => {
    const { nodes: list, boss: b } = liveRef.current;
    const bossDist = Math.hypot(wx - BOSS_X, wy - BOSS_Y);
    if (bossDist <= BOSS_R + 10) {
      return { id: b.id, isBoss: true };
    }
    for (let i = list.length - 1; i >= 0; i--) {
      const n = list[i];
      const r = getNodeRadius(n);
      if (Math.hypot(wx - n.x, wy - n.y) <= r + 10) {
        return { id: n.id, isBoss: false };
      }
    }
    return null;
  }, []);

  const clientToWorld = useCallback((clientX: number, clientY: number): Point2D => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: -9999, y: -9999 };
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const cam = camRef.current;
    return {
      x: (px - cam.x) / cam.scale,
      y: (py - cam.y) / cam.scale,
    };
  }, []);

  // Load stone-slab background texture once
  useEffect(() => {
    if (typeof Image === 'undefined') return;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      stoneEntryRef.current.img = img;
      stoneEntryRef.current.ready = true;
      stoneEntryRef.current.pattern = null;
    };
    img.onerror = () => {
      stoneEntryRef.current.ready = false;
    };
    img.src = './assets/art/stone-slab.jpg';
  }, []);

  // Preload boss portrait art with automatic .png -> .jpg fallback for mismatched assets
  useEffect(() => {
    if (typeof Image === 'undefined') return;
    const key = boss.id;
    const existing = bossImgMapRef.current.get(key);
    if (existing) return;

    const entry: CachedImageEntry = {
      img: null,
      ready: false,
      failed: false,
      triedFallbackExt: false,
    };
    bossImgMapRef.current.set(key, entry);

    const img = new Image();
    img.decoding = 'async';
    entry.img = img;
    img.onload = () => {
      entry.ready = true;
      entry.failed = false;
    };
    img.onerror = () => {
      if (!entry.triedFallbackExt && /\.png$/i.test(boss.portraitArt)) {
        entry.triedFallbackExt = true;
        img.src = boss.portraitArt.replace(/\.png$/i, '.jpg');
      } else {
        entry.failed = true;
      }
    };
    img.src = boss.portraitArt;
  }, [boss.id, boss.portraitArt]);

  // Seed ambient particles & track reduced motion preference
  useEffect(() => {
    if (particlesRef.current.length === 0) {
      const rand = randRef.current;
      for (let i = 0; i < AMBIENT_EMBER_COUNT; i++) {
        particlesRef.current.push(spawnAmbientEmber(rand, true));
      }
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      reducedMotionRef.current = mq.matches;
      const listener = (ev: MediaQueryListEvent) => {
        reducedMotionRef.current = ev.matches;
      };
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', listener);
        return () => mq.removeEventListener('change', listener);
      }
    }
  }, []);

  // Watch save.unlockedNodes and trigger 45-particle golden forge ember burst on newly unlocked nodes!
  useEffect(() => {
    const prev = prevUnlockedRef.current;
    const currentMap: Record<string, 'bronze' | 'gold'> = {};
    for (const n of nodes) {
      const st = save.unlockedNodes[n.id];
      if (st === 'bronze' || st === 'gold') {
        currentMap[n.id] = st;
      }
    }

    if (prev && prev.realmId === realm.id) {
      for (const n of nodes) {
        const was = prev.map[n.id];
        const now = currentMap[n.id];
        if ((now === 'bronze' && !was) || (now === 'gold' && was !== 'gold')) {
          const burst = spawnUnlockBurst(n.x, n.y, UNLOCK_BURST_COUNT);
          particlesRef.current.push(...burst);
        }
      }
    }

    prevUnlockedRef.current = { realmId: realm.id, map: currentMap };
  }, [realm.id, nodes, save.unlockedNodes]);

  // Re-fit smoothly whenever realm switches
  useEffect(() => {
    if (hasFittedRef.current) {
      fitRealm(false);
    }
  }, [realm.id, fitRealm]);

  // Observe container resize & attach non-passive wheel listener
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(320, Math.round(rect.width || 960));
      const h = Math.max(360, Math.round(rect.height || 700));
      const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

      viewportRef.current = { w, h, dpr };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;

      if (!hasFittedRef.current) {
        hasFittedRef.current = true;
        fitRealm(true);
      } else {
        fitRealm(false);
      }
    };

    updateSize();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => updateSize());
      ro.observe(container);
    }

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const cam = camRef.current;
      const worldX = (mx - cam.targetX) / cam.targetScale;
      const worldY = (my - cam.targetY) / cam.targetScale;
      const zoomFactor = Math.exp(-e.deltaY * 0.00125);
      const clamped = clampCameraTargets(
        mx - worldX * (cam.targetScale * zoomFactor),
        my - worldY * (cam.targetScale * zoomFactor),
        cam.targetScale * zoomFactor
      );
      cam.targetX = clamped.x;
      cam.targetY = clamped.y;
      cam.targetScale = clamped.scale;
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      canvas.removeEventListener('wheel', onWheel);
      if (ro) ro.disconnect();
    };
  }, [fitRealm, clampCameraTargets]);

  // Main 60fps Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      return;
    }
    if (!ctx) return;

    // Offscreen low-res fog mask canvas for fast silky radial punch-outs
    let fogCanvas = fogCanvasRef.current;
    if (!fogCanvas && typeof document !== 'undefined') {
      fogCanvas = document.createElement('canvas');
      fogCanvas.width = FOG_W;
      fogCanvas.height = FOG_H;
      fogCanvasRef.current = fogCanvas;
    }
    let fogCtx: CanvasRenderingContext2D | null = null;
    if (fogCanvas) {
      try {
        fogCtx = fogCanvas.getContext('2d');
      } catch {
        fogCtx = null;
      }
    }

    let rafId = 0;
    let lastTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let elapsed = 0;

    const drawVectorGlyph = (
      context: CanvasRenderingContext2D,
      iconKey: string,
      cx: number,
      cy: number,
      drawSize: number,
      fillColor: string,
      alpha = 1
    ) => {
      const paths = getIconPaths(iconKey);
      context.save();
      context.globalAlpha *= alpha;
      context.translate(cx - drawSize / 2, cy - drawSize / 2);
      const s = drawSize / 512;
      context.scale(s, s);
      context.fillStyle = fillColor;
      if (paths && paths.length > 0) {
        for (let i = 0; i < paths.length; i++) {
          context.fill(paths[i]);
        }
      } else {
        // Minimal fallback diamond glyph if Path2D is unavailable
        context.translate(256, 256);
        context.beginPath();
        context.moveTo(0, -150);
        context.lineTo(130, 0);
        context.lineTo(0, 150);
        context.lineTo(-130, 0);
        context.closePath();
        context.fill();
      }
      context.restore();
    };

    const drawStoneBackdrop = (context: CanvasRenderingContext2D, currentRealm: RealmDefinition, t: number) => {
      // Deep obsidian base fill
      const baseGrad = context.createLinearGradient(0, 0, 0, WORLD_H);
      baseGrad.addColorStop(0, '#0c0d11');
      baseGrad.addColorStop(0.5, '#090a0e');
      baseGrad.addColorStop(1, '#0d090a');
      context.fillStyle = baseGrad;
      context.fillRect(0, 0, WORLD_W, WORLD_H);

      // Tiled carved Nordic stone slab texture
      const stone = stoneEntryRef.current;
      if (stone.ready && stone.img) {
        if (!stone.pattern) {
          stone.pattern = context.createPattern(stone.img, 'repeat');
        }
        context.save();
        context.globalAlpha = 0.34;
        if (stone.pattern) {
          const tileScale = 0.65;
          context.scale(tileScale, tileScale);
          context.fillStyle = stone.pattern;
          context.fillRect(0, 0, WORLD_W / tileScale, WORLD_H / tileScale);
        } else {
          context.drawImage(stone.img, 0, 0, WORLD_W, WORLD_H);
        }
        context.restore();
      } else {
        // Subtle procedural basalt striations while texture loads
        context.save();
        context.strokeStyle = 'rgba(255, 255, 255, 0.02)';
        context.lineWidth = 1;
        for (let y = 0; y < WORLD_H; y += 64) {
          context.beginPath();
          context.moveTo(0, y);
          context.lineTo(WORLD_W, y);
          context.stroke();
        }
        context.restore();
      }

      // Warm upper-forge & realm-accent ambient light pools
      const topGlow = context.createRadialGradient(500, 140, 20, 500, 260, 620);
      topGlow.addColorStop(0, hexToRgba(currentRealm.accentHex, 0.14));
      topGlow.addColorStop(0.5, 'rgba(212, 162, 76, 0.04)');
      topGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      context.fillStyle = topGlow;
      context.fillRect(0, 0, WORLD_W, WORLD_H);

      // Subtle crimson-ember boss hearth glow at bottom of stone tablet
      const bossHearth = context.createRadialGradient(BOSS_X, BOSS_Y, 18, BOSS_X, BOSS_Y, 310);
      bossHearth.addColorStop(0, `rgba(196, 62, 42, ${0.14 + 0.03 * Math.sin(t * 1.4)})`);
      bossHearth.addColorStop(0.6, 'rgba(92, 26, 20, 0.05)');
      bossHearth.addColorStop(1, 'rgba(0, 0, 0, 0)');
      context.fillStyle = bossHearth;
      context.fillRect(0, 0, WORLD_W, WORLD_H);

      // Subtle column stone pilasters etched vertically behind x=200, 500, 800
      for (let i = 0; i < 3; i++) {
        const bx = BRANCH_X[i];
        const colGrad = context.createLinearGradient(bx - 125, 0, bx + 125, 0);
        colGrad.addColorStop(0, 'rgba(0,0,0,0)');
        colGrad.addColorStop(0.5, 'rgba(214, 184, 128, 0.032)');
        colGrad.addColorStop(1, 'rgba(0,0,0,0)');
        context.fillStyle = colGrad;
        context.fillRect(bx - 125, 76, 250, 910);

        context.save();
        context.strokeStyle = 'rgba(184, 160, 118, 0.07)';
        context.lineWidth = 1;
        context.setLineDash([4, 10]);
        context.beginPath();
        context.moveTo(bx, 82);
        context.lineTo(bx, 910);
        context.stroke();
        context.restore();
      }

      // Faint engraved golden astrolabe rings & geometric Nordic compass etched on the stone
      context.save();
      context.translate(500, 530);
      const astrolabeRadii = [190, 295, 390, 465];
      for (let i = 0; i < astrolabeRadii.length; i++) {
        const rr = astrolabeRadii[i];
        context.strokeStyle =
          i === 1 ? 'rgba(212, 174, 106, 0.14)' : 'rgba(196, 158, 92, 0.08)';
        context.lineWidth = i === 1 ? 1.5 : 1;
        context.beginPath();
        context.arc(0, 0, rr, 0, Math.PI * 2);
        context.stroke();
      }

      // Delicate rotating outer degree tick marks
      context.save();
      context.rotate(t * 0.015);
      context.strokeStyle = 'rgba(214, 174, 104, 0.11)';
      context.lineWidth = 1;
      for (let deg = 0; deg < 72; deg++) {
        const ang = (deg * Math.PI * 2) / 72;
        const inner = deg % 6 === 0 ? 378 : 384;
        const outer = deg % 6 === 0 ? 399 : 394;
        context.beginPath();
        context.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
        context.lineTo(Math.cos(ang) * outer, Math.sin(ang) * outer);
        context.stroke();
      }
      context.restore();

      // Subtle compass rose diagonals & cardinal lines
      context.strokeStyle = 'rgba(196, 158, 92, 0.07)';
      context.lineWidth = 1;
      for (let k = 0; k < 8; k++) {
        const ang = (k * Math.PI) / 4;
        context.beginPath();
        context.moveTo(Math.cos(ang) * 90, Math.sin(ang) * 90);
        context.lineTo(Math.cos(ang) * 455, Math.sin(ang) * 455);
        context.stroke();
      }

      // Carved diamond enclosing the inner triad
      drawDiamond(context, 0, 0, 320);
      context.strokeStyle = 'rgba(196, 158, 92, 0.07)';
      context.stroke();
      context.restore();

      // Boss arena altar etched rings around (500, 1085)
      context.save();
      context.translate(BOSS_X, BOSS_Y);
      context.strokeStyle = 'rgba(196, 148, 86, 0.14)';
      context.lineWidth = 1.2;
      context.beginPath();
      context.arc(0, 0, 88, 0, Math.PI * 2);
      context.stroke();
      context.strokeStyle = 'rgba(196, 86, 62, 0.12)';
      context.setLineDash([8, 8]);
      context.beginPath();
      context.arc(0, 0, 108, 0, Math.PI * 2);
      context.stroke();
      context.restore();

      // Carved slab border frame & radial vignette
      const vig = context.createRadialGradient(500, 560, 260, 500, 560, 740);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(3,4,6,0.72)');
      context.fillStyle = vig;
      context.fillRect(0, 0, WORLD_W, WORLD_H);

      context.strokeStyle = 'rgba(192, 158, 96, 0.22)';
      context.lineWidth = 2;
      context.strokeRect(18, 12, WORLD_W - 36, WORLD_H - 24);
      context.strokeStyle = 'rgba(192, 158, 96, 0.08)';
      context.lineWidth = 1;
      context.strokeRect(25, 19, WORLD_W - 50, WORLD_H - 38);

      // Ornate corner diamond pins
      for (const [cx, cy] of [
        [18, 12],
        [WORLD_W - 18, 12],
        [18, WORLD_H - 12],
        [WORLD_W - 18, WORLD_H - 12],
      ]) {
        drawDiamond(context, cx, cy, 5.5);
        context.fillStyle = '#c4a163';
        context.fill();
      }
    };

    const drawConduits = (
      context: CanvasRenderingContext2D,
      nodeStates: Map<string, NodeUnlockState>,
      bossAllowed: boolean,
      bossDefeated: boolean,
      t: number
    ) => {
      const list = conduitsRef.current;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const parentSt = nodeStates.get(c.fromId) || 'fogged';
        const childSt = c.isBossLink
          ? bossDefeated
            ? 'gold'
            : bossAllowed
              ? 'bronze'
              : parentSt === 'bronze' || parentSt === 'gold'
                ? 'revealed'
                : 'fogged'
          : nodeStates.get(c.toId) || 'fogged';

        const isActive = parentSt === 'bronze' || parentSt === 'gold';
        const isGoldFlow = parentSt === 'gold' && (childSt === 'gold' || childSt === 'bronze');
        const isBossHot = c.isBossLink && isActive && bossAllowed;

        // Carved dark iron stone groove underneath every conduit
        context.save();
        context.lineCap = 'round';
        context.lineJoin = 'round';
        tracePoints(context, c.points);
        context.strokeStyle = 'rgba(4, 5, 7, 0.85)';
        context.lineWidth = c.isBossLink ? 10 : 8;
        context.stroke();

        // Recessed bevel edges
        tracePoints(context, c.points);
        context.strokeStyle = isActive
          ? isGoldFlow
            ? 'rgba(248, 206, 108, 0.42)'
            : isBossHot
              ? 'rgba(232, 104, 72, 0.45)'
              : 'rgba(218, 162, 74, 0.34)'
          : 'rgba(110, 104, 92, 0.22)';
        context.lineWidth = c.isBossLink ? 5 : 4;
        context.stroke();

        // Inner glowing molten filament when parent is unlocked
        if (isActive) {
          context.shadowColor = isGoldFlow
            ? 'rgba(255, 204, 88, 0.8)'
            : isBossHot
              ? 'rgba(236, 98, 62, 0.85)'
              : 'rgba(220, 152, 66, 0.65)';
          context.shadowBlur = isGoldFlow || isBossHot ? 14 : 9;
          tracePoints(context, c.points);
          context.strokeStyle = isGoldFlow
            ? '#f8d274'
            : isBossHot
              ? '#e88b55'
              : '#c99043';
          context.lineWidth = c.isBossLink ? 2.6 : 2.1;
          context.stroke();
          context.shadowBlur = 0;

          // Subtle junction rivets
          for (const j of c.junctions) {
            drawDiamond(context, j.x, j.y, 4);
            context.fillStyle = isGoldFlow ? '#ffe59f' : isBossHot ? '#ff9d6e' : '#dba456';
            context.fill();
          }

          // Animated travelling luminous golden energy motes flowing toward child
          if (!reducedMotionRef.current && c.totalLength > 8) {
            const moteCount = c.totalLength > 240 ? 3 : 2;
            const speed = isGoldFlow ? 0.55 : isBossHot ? 0.65 : 0.36;
            for (let m = 0; m < moteCount; m++) {
              const phase = ((t * speed) + m / moteCount + i * 0.17) % 1;
              const p = samplePolyline(c, phase);
              const tail = samplePolyline(c, Math.max(0, phase - 0.09));

              const tailGrad = context.createLinearGradient(tail.x, tail.y, p.x, p.y);
              tailGrad.addColorStop(0, 'rgba(255, 212, 112, 0)');
              tailGrad.addColorStop(
                1,
                isBossHot ? 'rgba(255, 168, 108, 0.9)' : 'rgba(255, 232, 158, 0.95)'
              );
              context.strokeStyle = tailGrad;
              context.lineWidth = isGoldFlow ? 3.2 : 2.5;
              context.beginPath();
              context.moveTo(tail.x, tail.y);
              context.lineTo(p.x, p.y);
              context.stroke();

              const glow = context.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, 8);
              glow.addColorStop(0, '#fff9e1');
              glow.addColorStop(0.45, isBossHot ? 'rgba(255, 134, 72, 0.85)' : 'rgba(248, 200, 92, 0.85)');
              glow.addColorStop(1, 'rgba(248, 200, 92, 0)');
              context.fillStyle = glow;
              context.beginPath();
              context.arc(p.x, p.y, 8, 0, Math.PI * 2);
              context.fill();
            }
          }
        } else {
          // Etched dormant junction rivets
          for (const j of c.junctions) {
            drawDiamond(context, j.x, j.y, 3);
            context.fillStyle = '#31323a';
            context.fill();
          }
        }
        context.restore();
      }
    };

    const drawFogOfWar = (
      context: CanvasRenderingContext2D,
      nodeList: SkillNode[],
      nodeStates: Map<string, NodeUnlockState>,
      saveState: PlayerSaveState,
      bossAllowed: boolean,
      bossDefeated: boolean,
      t: number
    ) => {
      if (!fogCanvas || !fogCtx) return;

      fogCtx.save();
      fogCtx.setTransform(1, 0, 0, 1, 0, 0);
      fogCtx.clearRect(0, 0, FOG_W, FOG_H);

      // Base translucent dark atmospheric fog blanket
      fogCtx.fillStyle = 'rgba(6, 7, 11, 0.72)';
      fogCtx.fillRect(0, 0, FOG_W, FOG_H);

      // Layer drifting volumetric dark cloud puffs onto fog mask
      fogCtx.scale(FOG_SCALE, FOG_SCALE);
      const driftTime = reducedMotionRef.current ? 0 : t;
      for (let i = 0; i < fogWisps.length; i++) {
        const wisp = fogWisps[i];
        const wx =
          ((wisp.baseX + Math.sin(driftTime * 0.22 + wisp.phase) * 38 + driftTime * wisp.speedX) %
            (WORLD_W + 260) +
            (WORLD_W + 260)) %
            (WORLD_W + 260) -
          130;
        const wy =
          wisp.baseY + Math.cos(driftTime * 0.16 + wisp.phase * 1.3) * 18;
        const g = fogCtx.createRadialGradient(wx, wy, wisp.radius * 0.1, wx, wy, wisp.radius);
        g.addColorStop(0, `rgba(12, 15, 22, ${wisp.alpha})`);
        g.addColorStop(0.55, `rgba(8, 10, 15, ${wisp.alpha * 0.5})`);
        g.addColorStop(1, 'rgba(8, 10, 15, 0)');
        fogCtx.fillStyle = g;
        fogCtx.beginPath();
        fogCtx.arc(wx, wy, wisp.radius, 0, Math.PI * 2);
        fogCtx.fill();
      }

      // Dynamically burn holes in the Fog of War around revealed, bronze, gold nodes & Boss
      fogCtx.globalCompositeOperation = 'destination-out';

      // Always keep top header banner strip crisp & legible
      const headerClear = fogCtx.createLinearGradient(0, 0, 0, 128);
      headerClear.addColorStop(0, 'rgba(0,0,0,1)');
      headerClear.addColorStop(0.65, 'rgba(0,0,0,0.85)');
      headerClear.addColorStop(1, 'rgba(0,0,0,0)');
      fogCtx.fillStyle = headerClear;
      fogCtx.fillRect(0, 0, WORLD_W, 128);

      for (const n of nodeList) {
        const st = nodeStates.get(n.id) || 'fogged';
        if (st === 'gold' || st === 'bronze' || st === 'revealed') {
          const punchR = st === 'gold' ? 190 : st === 'bronze' ? 165 : 140;
          const pulse = reducedMotionRef.current ? 0 : Math.sin(t * 1.8 + n.x * 0.01) * 6;
          const g = fogCtx.createRadialGradient(n.x, n.y, 18, n.x, n.y, punchR + pulse);
          g.addColorStop(0, 'rgba(0,0,0,1)');
          g.addColorStop(0.55, 'rgba(0,0,0,0.92)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          fogCtx.fillStyle = g;
          fogCtx.beginPath();
          fogCtx.arc(n.x, n.y, punchR + pulse, 0, Math.PI * 2);
          fogCtx.fill();
        } else if (isNodeDimEdgeOfFog(n, saveState)) {
          // Subtle dim peek where at least one prerequisite parent is unlocked
          const g = fogCtx.createRadialGradient(n.x, n.y, 10, n.x, n.y, 92);
          g.addColorStop(0, 'rgba(0,0,0,0.45)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          fogCtx.fillStyle = g;
          fogCtx.beginPath();
          fogCtx.arc(n.x, n.y, 92, 0, Math.PI * 2);
          fogCtx.fill();
        }
      }

      // Boss silhouette clearing
      const bossPunch = bossDefeated || bossAllowed ? 165 : 102;
      const bossGrad = fogCtx.createRadialGradient(BOSS_X, BOSS_Y, 24, BOSS_X, BOSS_Y, bossPunch);
      bossGrad.addColorStop(0, bossDefeated || bossAllowed ? 'rgba(0,0,0,1)' : 'rgba(0,0,0,0.68)');
      bossGrad.addColorStop(0.6, bossDefeated || bossAllowed ? 'rgba(0,0,0,0.86)' : 'rgba(0,0,0,0.34)');
      bossGrad.addColorStop(1, 'rgba(0,0,0,0)');
      fogCtx.fillStyle = bossGrad;
      fogCtx.beginPath();
      fogCtx.arc(BOSS_X, BOSS_Y, bossPunch, 0, Math.PI * 2);
      fogCtx.fill();

      fogCtx.restore();

      // Composite mask in one crisp draw call
      context.drawImage(fogCanvas, 0, 0, WORLD_W, WORLD_H);
    };

    const drawNodeMedallion = (
      context: CanvasRenderingContext2D,
      node: SkillNode,
      st: NodeUnlockState,
      isDimEdge: boolean,
      isHovered: boolean,
      t: number,
      mode: 'full' | 'socket-only' | 'fogged-overlay' = 'full'
    ) => {
      const r = getNodeRadius(node);
      const isKeystone = node.tier === 5;
      const { x, y } = node;

      context.save();

      if (mode === 'socket-only') {
        context.fillStyle = 'rgba(0, 0, 0, 0.72)';
        context.beginPath();
        context.arc(x, y + 3, r + 6, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#0e1015';
        context.beginPath();
        context.arc(x, y, r, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = 'rgba(62, 64, 72, 0.42)';
        context.lineWidth = 2;
        context.stroke();
        context.restore();
        return;
      }

      if (mode !== 'fogged-overlay') {
        // Carved stone socket shadow underneath medallion
        context.fillStyle = 'rgba(0, 0, 0, 0.72)';
        context.beginPath();
        context.arc(x, y + 3, r + 6, 0, Math.PI * 2);
        context.fill();
      }

      // Outer radiant aura for active states
      if (st === 'gold') {
        const aura = context.createRadialGradient(x, y, r * 0.6, x, y, r + 32);
        aura.addColorStop(0, 'rgba(255, 208, 92, 0.42)');
        aura.addColorStop(0.55, 'rgba(218, 158, 48, 0.16)');
        aura.addColorStop(1, 'rgba(218, 158, 48, 0)');
        context.fillStyle = aura;
        context.beginPath();
        context.arc(x, y, r + 32, 0, Math.PI * 2);
        context.fill();
      } else if (st === 'bronze') {
        const aura = context.createRadialGradient(x, y, r * 0.6, x, y, r + 24);
        aura.addColorStop(0, 'rgba(214, 146, 62, 0.30)');
        aura.addColorStop(1, 'rgba(214, 146, 62, 0)');
        context.fillStyle = aura;
        context.beginPath();
        context.arc(x, y, r + 24, 0, Math.PI * 2);
        context.fill();
      } else if (st === 'revealed') {
        const breathe = reducedMotionRef.current ? 0.65 : 0.45 + 0.35 * Math.sin(t * 2.5 + x * 0.02);
        const aura = context.createRadialGradient(x, y, r * 0.7, x, y, r + 22);
        aura.addColorStop(0, `rgba(222, 186, 114, ${0.28 * breathe})`);
        aura.addColorStop(1, 'rgba(222, 186, 114, 0)');
        context.fillStyle = aura;
        context.beginPath();
        context.arc(x, y, r + 22, 0, Math.PI * 2);
        context.fill();
      }

      // Hover rim accent
      if (isHovered) {
        context.strokeStyle = 'rgba(255, 224, 140, 0.48)';
        context.lineWidth = 2;
        context.beginPath();
        context.arc(x, y, r + 9, 0, Math.PI * 2);
        context.stroke();
      }

      // Keystone 8-point carved compass bezel teeth
      if (isKeystone) {
        context.save();
        context.translate(x, y);
        context.fillStyle =
          st === 'gold'
            ? '#f0c45e'
            : st === 'bronze'
              ? '#b98245'
              : st === 'revealed'
                ? '#786851'
                : '#2c2b2f';
        for (let k = 0; k < 8; k++) {
          const ang = (k * Math.PI) / 4;
          context.save();
          context.rotate(ang);
          context.beginPath();
          context.moveTo(0, -(r + 8));
          context.lineTo(5, -(r - 2));
          context.lineTo(-5, -(r - 2));
          context.closePath();
          context.fill();
          context.restore();
        }
        context.restore();
      }

      // Gold slowly rotating notched rune bezel
      if (st === 'gold') {
        context.save();
        context.translate(x, y);
        context.rotate(reducedMotionRef.current ? 0 : t * 0.25);
        context.strokeStyle = 'rgba(248, 210, 112, 0.72)';
        context.lineWidth = 1.4;
        for (let k = 0; k < 12; k++) {
          const ang = (k * Math.PI * 2) / 12;
          context.beginPath();
          context.moveTo(Math.cos(ang) * (r + 3), Math.sin(ang) * (r + 3));
          context.lineTo(Math.cos(ang) * (r + (k % 3 === 0 ? 10 : 6.5)), Math.sin(ang) * (r + (k % 3 === 0 ? 10 : 6.5)));
          context.stroke();
        }
        context.restore();
      }

      // Inner medallion disc body fill
      const discGrad = context.createRadialGradient(x - r * 0.28, y - r * 0.3, 4, x, y, r);
      if (st === 'gold') {
        discGrad.addColorStop(0, '#5a3f16');
        discGrad.addColorStop(0.65, '#2b1e0a');
        discGrad.addColorStop(1, '#160f05');
      } else if (st === 'bronze') {
        discGrad.addColorStop(0, '#47301b');
        discGrad.addColorStop(0.65, '#22170e');
        discGrad.addColorStop(1, '#120d08');
      } else if (st === 'revealed') {
        discGrad.addColorStop(0, '#2a2e38');
        discGrad.addColorStop(0.7, '#151820');
        discGrad.addColorStop(1, '#0c0e13');
      } else {
        discGrad.addColorStop(0, isDimEdge ? '#1d2026' : '#13151a');
        discGrad.addColorStop(1, '#090a0d');
      }
      context.fillStyle = discGrad;
      context.beginPath();
      context.arc(x, y, r, 0, Math.PI * 2);
      context.fill();

      // Double-rimmed metallic ring bezel
      if (st === 'gold') {
        context.strokeStyle = '#ffd978';
        context.lineWidth = 3.2;
        context.beginPath();
        context.arc(x, y, r, 0, Math.PI * 2);
        context.stroke();

        context.strokeStyle = '#a47022';
        context.lineWidth = 1.4;
        context.beginPath();
        context.arc(x, y, r - 5, 0, Math.PI * 2);
        context.stroke();
      } else if (st === 'bronze') {
        context.strokeStyle = '#d39552';
        context.lineWidth = 2.8;
        context.beginPath();
        context.arc(x, y, r, 0, Math.PI * 2);
        context.stroke();

        context.strokeStyle = '#7c5128';
        context.lineWidth = 1.2;
        context.beginPath();
        context.arc(x, y, r - 5, 0, Math.PI * 2);
        context.stroke();
      } else if (st === 'revealed') {
        const pulse = reducedMotionRef.current ? 0.85 : 0.65 + 0.35 * Math.sin(t * 2.6 + x * 0.02);
        context.strokeStyle = `rgba(222, 186, 108, ${pulse})`;
        context.lineWidth = 2.4;
        context.beginPath();
        context.arc(x, y, r, 0, Math.PI * 2);
        context.stroke();

        context.strokeStyle = 'rgba(182, 166, 134, 0.38)';
        context.lineWidth = 1;
        context.beginPath();
        context.arc(x, y, r - 5, 0, Math.PI * 2);
        context.stroke();
      } else {
        context.strokeStyle = isDimEdge ? 'rgba(128, 118, 98, 0.45)' : 'rgba(72, 74, 82, 0.55)';
        context.lineWidth = 2;
        context.beginPath();
        context.arc(x, y, r, 0, Math.PI * 2);
        context.stroke();

        context.strokeStyle = 'rgba(42, 44, 50, 0.7)';
        context.lineWidth = 1;
        context.beginPath();
        context.arc(x, y, r - 5, 0, Math.PI * 2);
        context.stroke();
      }

      // Render real 512x512 @iconify-json/game-icons Path2D vector rune glyph!
      const glyphSize = isKeystone ? 44 : 38;
      if (st === 'gold') {
        drawVectorGlyph(context, node.gameIcon, x, y, glyphSize, '#fff0c4', 1);
      } else if (st === 'bronze') {
        drawVectorGlyph(context, node.gameIcon, x, y, glyphSize, '#e8b672', 0.96);
      } else if (st === 'revealed') {
        drawVectorGlyph(context, node.gameIcon, x, y, glyphSize, '#e4dfd2', 0.92);
      } else {
        drawVectorGlyph(context, node.gameIcon, x, y, glyphSize, '#a8a296', isDimEdge ? 0.34 : 0.22);
      }

      // Gold crown ⚜ seal badge on top-right edge
      if (st === 'gold') {
        drawCrownBadge(context, x + r * 0.72, y - r * 0.72);
      }

      // Locked GoW-style engraved stone padlock + tier numeral badge (`T2`..`T5`)
      if (st === 'fogged') {
        const badgeW = 38;
        const badgeH = 18;
        const bx = x - badgeW / 2;
        const by = y + r - 11;
        drawRoundedRect(context, bx, by, badgeW, badgeH, 5);
        context.fillStyle = '#14151a';
        context.fill();
        context.strokeStyle = isDimEdge ? 'rgba(182, 152, 98, 0.5)' : 'rgba(98, 96, 92, 0.55)';
        context.lineWidth = 1.2;
        context.stroke();

        drawPadlockGlyph(context, bx + 10.5, by + 9.2, isDimEdge ? '#c2aa7d' : '#858078');
        context.fillStyle = isDimEdge ? '#c8b48c' : '#8c877f';
        context.font = '700 10px "Fira Code", monospace';
        context.textAlign = 'left';
        context.textBaseline = 'middle';
        context.fillText(`T${node.tier}`, bx + 19, by + 9.6);
      }

      // Compact node title label below medallion
      const labelY = y + r + (st === 'fogged' ? 21 : 18);
      context.font = isKeystone
        ? '700 11.5px "Cinzel", Georgia, serif'
        : '600 11px "Public Sans", system-ui, sans-serif';
      const displayTitle = truncateText(context, node.title, isKeystone ? 196 : 178);
      const tw = context.measureText(displayTitle).width;

      drawRoundedRect(context, x - tw / 2 - 8, labelY - 9.5, tw + 16, 19, 4);
      context.fillStyle =
        st === 'fogged' ? 'rgba(8, 9, 12, 0.55)' : 'rgba(9, 11, 16, 0.84)';
      context.fill();

      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillStyle =
        st === 'gold'
          ? '#f8dca0'
          : st === 'bronze'
            ? '#e3b06b'
            : st === 'revealed'
              ? '#e8e0cf'
              : isDimEdge
                ? '#8e8574'
                : '#676258';
      context.fillText(displayTitle, x, labelY + 0.5);

      context.restore();
    };

    const drawBossMedallion = (
      context: CanvasRenderingContext2D,
      b: BossRaidDefinition,
      bossStatus: { allowed: boolean; goldInRealm: number; keystoneCleared: boolean },
      bossDefeated: boolean,
      ascensionLevel: number,
      isHovered: boolean,
      t: number
    ) => {
      const r = BOSS_R;
      const x = BOSS_X;
      const y = BOSS_Y;

      context.save();

      // Deep arena shadow
      context.fillStyle = 'rgba(0, 0, 0, 0.82)';
      context.beginPath();
      context.arc(x, y + 4, r + 10, 0, Math.PI * 2);
      context.fill();

      // Status aura behind medallion
      if (bossDefeated) {
        const g = context.createRadialGradient(x, y, r * 0.7, x, y, r + 42);
        g.addColorStop(0, 'rgba(255, 210, 96, 0.42)');
        g.addColorStop(0.6, 'rgba(204, 148, 42, 0.16)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        context.fillStyle = g;
        context.beginPath();
        context.arc(x, y, r + 42, 0, Math.PI * 2);
        context.fill();
      } else if (bossStatus.allowed) {
        const pulse = reducedMotionRef.current ? 0.8 : 0.65 + 0.35 * Math.sin(t * 3.1);
        const g = context.createRadialGradient(x, y, r * 0.65, x, y, r + 46);
        g.addColorStop(0, `rgba(228, 78, 48, ${0.46 * pulse})`);
        g.addColorStop(0.55, `rgba(232, 166, 62, ${0.22 * pulse})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        context.fillStyle = g;
        context.beginPath();
        context.arc(x, y, r + 46, 0, Math.PI * 2);
        context.fill();
      }

      if (isHovered) {
        context.strokeStyle = 'rgba(255, 200, 118, 0.5)';
        context.lineWidth = 2;
        context.beginPath();
        context.arc(x, y, r + 12, 0, Math.PI * 2);
        context.stroke();
      }

      // Golden laurel seal when defeated
      if (bossDefeated) {
        drawLaurelWreath(context, x, y, r);
      }

      // Circular clipped Boss portrait image (or ornate vector relic fallback!)
      context.save();
      context.beginPath();
      context.arc(x, y, r - 2, 0, Math.PI * 2);
      context.clip();

      const imgEntry = bossImgMapRef.current.get(b.id);
      if (imgEntry && imgEntry.ready && imgEntry.img && !imgEntry.failed) {
        const img = imgEntry.img;
        const iw = img.naturalWidth || 512;
        const ih = img.naturalHeight || 512;
        const coverScale = Math.max((r * 2) / iw, (r * 2) / ih) * 1.08;
        const dw = iw * coverScale;
        const dh = ih * coverScale;
        context.drawImage(img, x - dw / 2, y - dh / 2, dw, dh);
        if (!bossStatus.allowed && !bossDefeated) {
          context.fillStyle = 'rgba(8, 10, 14, 0.52)';
          context.fillRect(x - r, y - r, r * 2, r * 2);
        }
      } else {
        const fbGrad = context.createRadialGradient(x, y - 10, 8, x, y, r);
        if (bossDefeated) {
          fbGrad.addColorStop(0, '#5a3d14');
          fbGrad.addColorStop(1, '#1a1106');
        } else if (bossStatus.allowed) {
          fbGrad.addColorStop(0, '#5e1a18');
          fbGrad.addColorStop(1, '#170709');
        } else {
          fbGrad.addColorStop(0, '#222026');
          fbGrad.addColorStop(1, '#0c0c10');
        }
        context.fillStyle = fbGrad;
        context.fillRect(x - r, y - r, r * 2, r * 2);
        drawVectorGlyph(
          context,
          b.relicIcon || 'skull-crossed-bones',
          x,
          y,
          62,
          bossDefeated ? '#ffe294' : bossStatus.allowed ? '#ff9d66' : '#78726c',
          bossStatus.allowed || bossDefeated ? 0.96 : 0.45
        );
      }

      // Dramatic inner shadow vignette inside portrait circle
      const innerVig = context.createRadialGradient(x, y, r * 0.45, x, y, r);
      innerVig.addColorStop(0, 'rgba(0,0,0,0)');
      innerVig.addColorStop(1, 'rgba(4,4,6,0.68)');
      context.fillStyle = innerVig;
      context.fillRect(x - r, y - r, r * 2, r * 2);

      // Crossed iron chain-seal overlay when Boss arena is locked!
      if (!bossStatus.allowed && !bossDefeated) {
        for (const angle of [Math.PI * 0.25, -Math.PI * 0.25]) {
          context.save();
          context.translate(x, y);
          context.rotate(angle);
          context.strokeStyle = 'rgba(10, 10, 14, 0.85)';
          context.lineWidth = 9;
          context.beginPath();
          context.moveTo(-r - 8, 0);
          context.lineTo(r + 8, 0);
          context.stroke();

          context.strokeStyle = '#756f68';
          context.lineWidth = 3.2;
          context.setLineDash([8, 5]);
          context.beginPath();
          context.moveTo(-r - 8, 0);
          context.lineTo(r + 8, 0);
          context.stroke();
          context.restore();
        }
        // Central iron padlock clasp
        context.fillStyle = '#18181f';
        context.beginPath();
        context.arc(x, y, 16, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = '#8b8175';
        context.lineWidth = 2;
        context.stroke();
        drawPadlockGlyph(context, x, y, '#c2b093');
      }

      context.restore();

      // Heavy double-rimmed boss metallic frame
      if (bossDefeated) {
        context.strokeStyle = '#ffd978';
        context.lineWidth = 4;
        context.beginPath();
        context.arc(x, y, r, 0, Math.PI * 2);
        context.stroke();
        context.strokeStyle = '#9e6b1d';
        context.lineWidth = 1.6;
        context.beginPath();
        context.arc(x, y, r - 6, 0, Math.PI * 2);
        context.stroke();
      } else if (bossStatus.allowed) {
        context.strokeStyle = '#e86842';
        context.lineWidth = 3.8;
        context.beginPath();
        context.arc(x, y, r, 0, Math.PI * 2);
        context.stroke();
        context.strokeStyle = '#f2c362';
        context.lineWidth = 1.8;
        context.beginPath();
        context.arc(x, y, r - 6, 0, Math.PI * 2);
        context.stroke();
      } else {
        context.strokeStyle = '#686058';
        context.lineWidth = 3.4;
        context.beginPath();
        context.arc(x, y, r, 0, Math.PI * 2);
        context.stroke();
        context.strokeStyle = '#36322f';
        context.lineWidth = 1.5;
        context.beginPath();
        context.arc(x, y, r - 6, 0, Math.PI * 2);
        context.stroke();
      }

      // Boss Name & Seal Status Banner
      if (bossDefeated) {
        drawRoundedRect(context, x - 48, y + r - 11, 96, 20, 4);
        context.fillStyle = '#241807';
        context.fill();
        context.strokeStyle = '#f6cb67';
        context.lineWidth = 1.5;
        context.stroke();
        context.fillStyle = '#ffe59c';
        context.font = '700 10.5px "Cinzel", Georgia, serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(
          ascensionLevel > 1 ? `★ SLAIN · A${ascensionLevel}` : '★ SLAIN',
          x,
          y + r - 0.5
        );
      } else if (bossStatus.allowed) {
        drawRoundedRect(context, x - 56, y + r - 11, 112, 20, 4);
        context.fillStyle = '#380f0d';
        context.fill();
        context.strokeStyle = '#f28b52';
        context.lineWidth = 1.5;
        context.stroke();
        context.fillStyle = '#ffd59a';
        context.font = '700 10px "Fira Code", monospace';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText('⚔ RAID UNSEALED', x, y + r - 0.5);
      } else {
        drawRoundedRect(context, x - 62, y + r - 11, 124, 20, 4);
        context.fillStyle = '#14151a';
        context.fill();
        context.strokeStyle = '#6f675b';
        context.lineWidth = 1.2;
        context.stroke();
        context.fillStyle = '#b4a895';
        context.font = '600 9.5px "Fira Code", monospace';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(
          `SEALED · ${bossStatus.goldInRealm}/${b.goldSealsRequired} GOLD`,
          x,
          y + r - 0.5
        );
      }

      // Boss display name below plaque (stays cleanly inside carved stone frame)
      context.font = '700 13.5px "Cinzel", Georgia, serif';
      const bossName = truncateText(context, b.name.toUpperCase(), 320);
      const nw = context.measureText(bossName).width;
      drawRoundedRect(context, x - nw / 2 - 12, y + r + 11, nw + 24, 20, 4);
      context.fillStyle = 'rgba(8, 9, 12, 0.9)';
      context.fill();
      context.strokeStyle = bossDefeated
        ? 'rgba(246, 203, 103, 0.36)'
        : bossStatus.allowed
          ? 'rgba(242, 139, 82, 0.36)'
          : 'rgba(130, 118, 98, 0.24)';
      context.lineWidth = 1;
      context.stroke();
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillStyle = bossDefeated ? '#f8da91' : bossStatus.allowed ? '#ffb585' : '#a89c88';
      context.fillText(bossName, x, y + r + 21.5);

      context.restore();
    };

    const drawSelectedReticle = (
      context: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      r: number,
      isBoss: boolean,
      t: number
    ) => {
      const breathe = reducedMotionRef.current ? 0 : Math.sin(t * 3.4) * 2.4;
      const innerR = r + 11 + breathe * 0.4;
      const outerR = r + 20 + breathe;

      context.save();
      context.translate(cx, cy);

      // Rotating inner compass ring
      context.save();
      context.rotate(reducedMotionRef.current ? 0 : t * 0.42);
      context.strokeStyle = isBoss ? '#ffad70' : '#f7d378';
      context.lineWidth = 1.8;
      context.setLineDash([12, 10]);
      context.beginPath();
      context.arc(0, 0, innerR, 0, Math.PI * 2);
      context.stroke();
      context.restore();

      // Counter-rotating outer hairline ring
      context.save();
      context.rotate(reducedMotionRef.current ? 0 : -t * 0.24);
      context.strokeStyle = isBoss
        ? 'rgba(232, 108, 66, 0.72)'
        : 'rgba(244, 198, 96, 0.58)';
      context.lineWidth = 1.2;
      context.setLineDash([24, 14]);
      context.beginPath();
      context.arc(0, 0, outerR, 0, Math.PI * 2);
      context.stroke();
      context.restore();

      // 4 cardinal diamond pointers locking onto the medallion
      const pointerDist = outerR + 1;
      for (let k = 0; k < 4; k++) {
        const ang = (k * Math.PI) / 2;
        const px = Math.cos(ang) * pointerDist;
        const py = Math.sin(ang) * pointerDist;
        context.save();
        context.translate(px, py);
        context.rotate(ang);
        context.fillStyle = isBoss ? '#ffbe82' : '#ffe39a';
        context.shadowColor = isBoss ? 'rgba(236, 98, 62, 0.8)' : 'rgba(255, 208, 96, 0.85)';
        context.shadowBlur = 8;
        context.beginPath();
        context.moveTo(-6.5, 0);
        context.lineTo(0, -4.5);
        context.lineTo(6.5, 0);
        context.lineTo(0, 4.5);
        context.closePath();
        context.fill();
        context.restore();
      }

      context.restore();
    };

    const drawBranchHeaders = (context: CanvasRenderingContext2D, currentRealm: RealmDefinition) => {
      context.save();
      for (let i = 0; i < 3; i++) {
        const hx = BRANCH_X[i];
        const title = (currentRealm.branches[i] || `BRANCH ${i + 1}`).toUpperCase();

        context.font = '700 13.5px "Cinzel", Georgia, serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        const tw = Math.min(250, context.measureText(title).width + 24);

        // Carved thin horizontal rule with flanking diamonds
        const ruleY = BRANCH_Y + 17;
        context.strokeStyle = 'rgba(184, 169, 138, 0.34)';
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(hx - tw / 2, ruleY);
        context.lineTo(hx + tw / 2, ruleY);
        context.stroke();

        for (const side of [-1, 1]) {
          drawDiamond(context, hx + side * (tw / 2 + 4), ruleY, 3);
          context.fillStyle = '#c4a672';
          context.fill();
        }

        // Letter-spaced serif header copy
        context.shadowColor = 'rgba(0, 0, 0, 0.9)';
        context.shadowBlur = 6;
        context.fillStyle = '#c8b896';
        context.fillText(title, hx, BRANCH_Y);
        context.shadowBlur = 0;
      }
      context.restore();
    };

    const updateAndDrawParticles = (context: CanvasRenderingContext2D, dt: number, t: number) => {
      const arr = particlesRef.current;
      const rand = randRef.current;
      let ambientCount = 0;

      for (let i = arr.length - 1; i >= 0; i--) {
        const p = arr[i];
        if (!reducedMotionRef.current) {
          p.life += dt;
          if (p.burst) {
            p.vx *= Math.pow(0.28, dt);
            p.vy = p.vy * Math.pow(0.45, dt) - 24 * dt;
            p.x += p.vx * dt + Math.sin(t * 7 + p.spin) * 14 * dt;
            p.y += p.vy * dt;
          } else {
            p.x += (p.vx + Math.sin(t * 0.9 + p.spin) * 11) * dt;
            p.y += p.vy * dt;
          }
        }

        if (p.life >= p.maxLife || p.y < -30) {
          if (p.burst) {
            arr.splice(i, 1);
            continue;
          }
          arr[i] = spawnAmbientEmber(rand, false);
        }

        if (!p.burst) ambientCount++;

        const lifeRatio = clamp(p.life / p.maxLife, 0, 1);
        const alpha = p.burst
          ? Math.pow(1 - lifeRatio, 1.35)
          : Math.sin(lifeRatio * Math.PI) * 0.55;
        if (alpha <= 0.01) continue;

        const glowR = p.size * (p.burst ? 3.2 : 2.6);
        const grad = context.createRadialGradient(p.x, p.y, 0.2, p.x, p.y, glowR);
        if (p.hue === 'white-gold') {
          grad.addColorStop(0, `rgba(255, 250, 224, ${alpha})`);
          grad.addColorStop(0.45, `rgba(252, 206, 98, ${alpha * 0.72})`);
          grad.addColorStop(1, 'rgba(252, 206, 98, 0)');
        } else if (p.hue === 'crimson') {
          grad.addColorStop(0, `rgba(255, 212, 162, ${alpha})`);
          grad.addColorStop(0.45, `rgba(232, 92, 54, ${alpha * 0.72})`);
          grad.addColorStop(1, 'rgba(232, 92, 54, 0)');
        } else {
          grad.addColorStop(0, `rgba(255, 224, 128, ${alpha})`);
          grad.addColorStop(0.45, `rgba(218, 156, 52, ${alpha * 0.65})`);
          grad.addColorStop(1, 'rgba(218, 156, 52, 0)');
        }

        context.fillStyle = grad;
        context.beginPath();
        context.arc(p.x, p.y, glowR, 0, Math.PI * 2);
        context.fill();
      }

      // Ensure ambient motes remain steady
      while (ambientCount < AMBIENT_EMBER_COUNT) {
        arr.push(spawnAmbientEmber(rand, true));
        ambientCount++;
      }
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      // Smooth camera interpolation toward target
      const cam = camRef.current;
      const lerpFactor = reducedMotionRef.current ? 1 : 1 - Math.exp(-dt * 12);
      cam.x += (cam.targetX - cam.x) * lerpFactor;
      cam.y += (cam.targetY - cam.y) * lerpFactor;
      cam.scale += (cam.targetScale - cam.scale) * lerpFactor;

      const roundedPct = Math.round(cam.scale * 100);
      if (Math.abs(roundedPct - lastZoomDisplayRef.current) >= 1) {
        lastZoomDisplayRef.current = roundedPct;
        setZoomPct(roundedPct);
      }

      const { w, h, dpr } = viewportRef.current;
      const { realm: currentRealm, nodes: nodeList, boss: b, save: saveState, selectedId: selId } =
        liveRef.current;

      // Compute node Fog-of-War states once per frame
      const nodeStates = new Map<string, NodeUnlockState>();
      for (const n of nodeList) {
        nodeStates.set(n.id, getNodeState(n, saveState));
      }

      const bossStatus = canChallengeBoss(b, nodeList, saveState);
      const bossDefeatRec = saveState.defeatedBosses[b.id];
      const bossDefeated = Boolean(bossDefeatRec);
      const currentHover = hoveredIdRef.current;

      // Clear outer viewport obsidian abyss
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#07080b';
      ctx.fillRect(0, 0, w, h);

      // Transform into world coordinates (0..1000 x 0..1180)
      ctx.save();
      ctx.translate(cam.x, cam.y);
      ctx.scale(cam.scale, cam.scale);

      // 1. Stone Backdrop + Astrolabe Rings
      drawStoneBackdrop(ctx, currentRealm, elapsed);

      // 2. Conduits & Travelling Golden Energy Motes
      drawConduits(ctx, nodeStates, bossStatus.allowed, bossDefeated, elapsed);

      // 3. Draw recessed fogged sockets underneath the fog mask so mist drapes naturally over them
      for (const n of nodeList) {
        const st = nodeStates.get(n.id) || 'fogged';
        if (st === 'fogged') {
          drawNodeMedallion(
            ctx,
            n,
            st,
            isNodeDimEdgeOfFog(n, saveState),
            currentHover === n.id,
            elapsed,
            'socket-only'
          );
        }
      }

      // 4. Volumetric Fog-of-War Mask (dynamic destination-out holes punched around active nodes!)
      drawFogOfWar(ctx, nodeList, nodeStates, saveState, bossStatus.allowed, bossDefeated, elapsed);

      // 5. Draw subdued fogged medallions with GoW padlock + tier badges crisply above the fog
      for (const n of nodeList) {
        const st = nodeStates.get(n.id) || 'fogged';
        if (st === 'fogged') {
          const isDimEdge = isNodeDimEdgeOfFog(n, saveState);
          const emphasize = currentHover === n.id || selId === n.id;
          ctx.save();
          ctx.globalAlpha = emphasize ? 0.94 : isDimEdge ? 0.78 : 0.62;
          drawNodeMedallion(
            ctx,
            n,
            st,
            isDimEdge,
            currentHover === n.id,
            elapsed,
            'fogged-overlay'
          );
          ctx.restore();
        }
      }

      // 6. Active / Revealed / Bronze / Gold Medallions cleanly above fog
      for (const n of nodeList) {
        const st = nodeStates.get(n.id) || 'fogged';
        if (st !== 'fogged') {
          drawNodeMedallion(ctx, n, st, false, currentHover === n.id, elapsed);
        }
      }

      // 7. Apex Boss Medallion at (500, 1085)
      drawBossMedallion(
        ctx,
        b,
        bossStatus,
        bossDefeated,
        bossDefeatRec?.ascensionLevel || 1,
        currentHover === b.id,
        elapsed
      );

      // 8. Rotating Compass Reticle around selected node or boss
      if (selId === b.id) {
        drawSelectedReticle(ctx, BOSS_X, BOSS_Y, BOSS_R, true, elapsed);
      } else {
        const selNode = nodeList.find((n) => n.id === selId);
        if (selNode) {
          drawSelectedReticle(ctx, selNode.x, selNode.y, getNodeRadius(selNode), false, elapsed);
        }
      }

      // 9. Specialization Column Headers at y: 48
      drawBranchHeaders(ctx, currentRealm);

      // 10. Ambient & Unlock-Burst Golden Forge Embers
      updateAndDrawParticles(ctx, dt, elapsed);

      ctx.restore();

      rafId = typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame(frame) : 0;
    };

    rafId = typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame(frame) : 0;

    return () => {
      if (rafId && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(rafId);
      }
    };
  }, [fogWisps, getIconPaths]);

  // Pointer event handlers for Pan, Hover Audio, Click Selection & Double-Click Trial Open
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (canvas && typeof canvas.setPointerCapture === 'function') {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic events
      }
    }
    const cam = camRef.current;
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      camStartX: cam.targetX,
      camStartY: cam.targetY,
      moved: false,
    };
    // Focus canvas wrapper so arrow/WASD navigation immediately works after clicking
    containerRef.current?.focus({ preventScroll: true });
  }, []);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = dragRef.current;
      if (drag.active && drag.pointerId === e.pointerId) {
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        if (Math.hypot(dx, dy) >= 6 && !drag.moved) {
          drag.moved = true;
          setIsDragging(true);
        }
        if (drag.moved) {
          const cam = camRef.current;
          const clamped = clampCameraTargets(drag.camStartX + dx, drag.camStartY + dy, cam.targetScale);
          cam.targetX = clamped.x;
          cam.targetY = clamped.y;
          cam.x = clamped.x;
          cam.y = clamped.y;
          return;
        }
      }

      const worldPt = clientToWorld(e.clientX, e.clientY);
      const hit = hitTestWorld(worldPt.x, worldPt.y);
      const nextHover = hit ? hit.id : null;
      if (nextHover !== hoveredIdRef.current) {
        hoveredIdRef.current = nextHover;
        setHoveredId(nextHover);
        if (nextHover && liveRef.current.onHoverSound) {
          liveRef.current.onHoverSound();
        }
      }
    },
    [clientToWorld, hitTestWorld, clampCameraTargets]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = dragRef.current;
      const wasDrag = drag.moved;
      if (drag.pointerId === e.pointerId) {
        drag.active = false;
        drag.pointerId = null;
        drag.moved = false;
        if (wasDrag) setIsDragging(false);
      }
      const canvas = canvasRef.current;
      if (canvas && typeof canvas.releasePointerCapture === 'function') {
        try {
          canvas.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
      if (!wasDrag) {
        const worldPt = clientToWorld(e.clientX, e.clientY);
        const hit = hitTestWorld(worldPt.x, worldPt.y);
        if (hit) {
          if (hit.isBoss) {
            liveRef.current.onSelectBoss(hit.id);
          } else {
            liveRef.current.onSelectNode(hit.id);
          }
        }
      }
    },
    [clientToWorld, hitTestWorld]
  );

  const handlePointerLeave = useCallback(() => {
    hoveredIdRef.current = null;
    setHoveredId(null);
  }, []);

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const worldPt = clientToWorld(e.clientX, e.clientY);
      const hit = hitTestWorld(worldPt.x, worldPt.y);
      if (hit && liveRef.current.onDoubleClickTarget) {
        liveRef.current.onDoubleClickTarget(hit.id, hit.isBoss);
      }
    },
    [clientToWorld, hitTestWorld]
  );

  // Spatial Arrow-Key / WASD Node-to-Node Navigation
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const key = e.key.toLowerCase();
      if (key === 'enter' || key === ' ') {
        const { selectedId: selId, boss: b, onDoubleClickTarget: onDbl } = liveRef.current;
        if (selId && onDbl) {
          e.preventDefault();
          onDbl(selId, selId === b.id);
        }
        return;
      }

      let dirX = 0;
      let dirY = 0;
      if (key === 'arrowup' || key === 'w') dirY = -1;
      else if (key === 'arrowdown' || key === 's') dirY = 1;
      else if (key === 'arrowleft' || key === 'a') dirX = -1;
      else if (key === 'arrowright' || key === 'd') dirX = 1;
      else if (key === '+' || key === '=') {
        e.preventDefault();
        zoomBy(1.18);
        return;
      } else if (key === '-' || key === '_') {
        e.preventDefault();
        zoomBy(1 / 1.18);
        return;
      } else if (key === '0') {
        e.preventDefault();
        fitRealm(false);
        return;
      } else {
        return;
      }

      e.preventDefault();

      const { nodes: list, boss: b, selectedId: selId } = liveRef.current;
      const candidates: NavCandidate[] = [
        ...list.map((n) => ({ id: n.id, x: n.x, y: n.y, isBoss: false })),
        { id: b.id, x: BOSS_X, y: BOSS_Y, isBoss: true },
      ];
      if (candidates.length === 0) return;

      const current = candidates.find((c) => c.id === selId) || candidates[0];
      let best: NavCandidate | null = null;
      let bestScore = Infinity;

      for (const cand of candidates) {
        if (cand.id === current.id) continue;
        const dx = cand.x - current.x;
        const dy = cand.y - current.y;
        const primary = dx * dirX + dy * dirY;
        if (primary <= 12) continue;
        const secondary = Math.abs(dx * dirY - dy * dirX);
        const score = primary + secondary * 1.9;
        if (score < bestScore) {
          bestScore = score;
          best = cand;
        }
      }

      if (best) {
        if (best.isBoss) {
          liveRef.current.onSelectBoss(best.id);
        } else {
          liveRef.current.onSelectNode(best.id);
        }
        if (liveRef.current.onHoverSound) {
          liveRef.current.onHoverSound();
        }
        // Gently ensure target stays framed in viewport when zoomed in
        const { w, h } = viewportRef.current;
        const cam = camRef.current;
        const sx = best.x * cam.targetScale + cam.targetX;
        const sy = best.y * cam.targetScale + cam.targetY;
        if (sx < 90 || sx > w - 90 || sy < 90 || sy > h - 90) {
          centerOnPoint(best.x, best.y, cam.targetScale);
        }
      }
    },
    [zoomBy, fitRealm, centerOnPoint]
  );

  const btnStyle: React.CSSProperties = {
    background: 'rgba(14, 15, 20, 0.9)',
    border: '1px solid rgba(204, 162, 86, 0.36)',
    color: '#e5d4ae',
    padding: '6px 10px',
    fontSize: '12px',
    fontFamily: '"Fira Code", ui-monospace, monospace',
    fontWeight: 600,
    cursor: 'pointer',
    lineHeight: 1.1,
    letterSpacing: '0.03em',
    borderRadius: '3px',
    transition: 'border-color 140ms ease, color 140ms ease, background 140ms ease',
  };

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      role="region"
      aria-label={`Realm ${realm.numeral}: ${realm.name} Skill Tree Canvas`}
      onKeyDown={handleKeyDown}
      className="stc-root"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        minHeight: '460px',
        overflow: 'hidden',
        background: '#07080b',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      <style>{`
        .stc-root:focus-visible {
          outline: 1px solid rgba(244, 198, 96, 0.55);
          outline-offset: -1px;
        }
        .stc-btn:hover {
          border-color: rgba(247, 211, 120, 0.78) !important;
          color: #fff2cc !important;
          background: rgba(34, 28, 18, 0.94) !important;
        }
        .stc-btn:active {
          transform: translateY(1px);
        }
        .stc-btn:focus-visible {
          outline: 1px solid #f7d378;
          outline-offset: 1px;
        }
      `}</style>
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onDoubleClick={handleDoubleClick}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
          touchAction: 'none',
          cursor: isDragging ? 'grabbing' : hoveredId ? 'pointer' : 'grab',
        }}
      />

      {/* Floating Tactical Bottom-Left Carved Stone & Bronze Controls */}
      <div
        role="toolbar"
        aria-label="Skill Tree Camera Controls"
        style={{
          position: 'absolute',
          left: '14px',
          bottom: '14px',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          padding: '6px',
          background: 'linear-gradient(180deg, rgba(20, 19, 24, 0.92), rgba(10, 10, 14, 0.94))',
          border: '1px solid rgba(196, 156, 86, 0.42)',
          borderRadius: '5px',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(248, 214, 134, 0.14)',
          backdropFilter: 'blur(6px)',
          zIndex: 5,
        }}
      >
        <button
          type="button"
          className="stc-btn"
          onClick={() => zoomBy(1.2)}
          title="Zoom In (+)"
          aria-label="Zoom in"
          style={{ ...btnStyle, minWidth: '30px' }}
        >
          +
        </button>
        <span
          aria-live="polite"
          style={{
            minWidth: '46px',
            textAlign: 'center',
            fontSize: '11px',
            fontFamily: '"Fira Code", ui-monospace, monospace',
            color: '#c8b288',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {zoomPct}%
        </span>
        <button
          type="button"
          className="stc-btn"
          onClick={() => zoomBy(1 / 1.2)}
          title="Zoom Out (-)"
          aria-label="Zoom out"
          style={{ ...btnStyle, minWidth: '30px' }}
        >
          −
        </button>
        <div
          aria-hidden="true"
          style={{
            width: '1px',
            height: '20px',
            background: 'rgba(196, 156, 86, 0.28)',
            margin: '0 2px',
          }}
        />
        <button
          type="button"
          className="stc-btn"
          onClick={() => fitRealm(false)}
          title="Fit entire Realm tree in view (0)"
          aria-label="Fit Realm"
          style={btnStyle}
        >
          Fit Realm
        </button>
        <button
          type="button"
          className="stc-btn"
          onClick={centerActive}
          title="Center camera on selected node or Boss"
          aria-label="Center Active"
          style={btnStyle}
        >
          Center Active
        </button>
      </div>

      {/* Subtle Bottom-Right Navigation Keybind Legend */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          right: '14px',
          bottom: '14px',
          padding: '6px 10px',
          background: 'rgba(10, 11, 15, 0.72)',
          border: '1px solid rgba(184, 156, 102, 0.2)',
          borderRadius: '4px',
          color: '#9c907c',
          fontSize: '10.5px',
          fontFamily: '"Fira Code", ui-monospace, monospace',
          letterSpacing: '0.02em',
          pointerEvents: 'none',
          zIndex: 4,
        }}
      >
        Drag: Pan · Wheel: Zoom · Arrows / WASD: Jump · Enter / Dbl-Click: Open
      </div>
    </div>
  );
};
