import React, { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import type { SkillVfxType } from '../types/game';

export interface ChargeUpPayload {
  x: number;
  y: number;
  color: string;
  secondary: string;
}

export interface BeamTriggerPayload {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  beamColor: string;
  beamSecondary: string;
  vfxType: SkillVfxType;
  damageText?: string;
  healText?: string;
  reflectText?: string;
  shieldText?: string;
  isCrit?: boolean;
  spawnSkulls?: boolean;
  spawnBurn?: boolean;
  spawnPoison?: boolean;
}

export interface BattleVfxHandle {
  triggerChargeUp: (payload: ChargeUpPayload) => void;
  triggerBeam: (payload: BeamTriggerPayload) => void;
  spawnShockwave: (x: number, y: number, color?: string) => void;
  spawnSummonPuff: (x: number, y: number, color?: string, secondary?: string) => void;
  spawnDrawTrail: (
    sx: number,
    sy: number,
    ex: number,
    ey: number,
    color?: string,
    secondary?: string
  ) => void;
  spawnFloatingText: (x: number, y: number, text: string, color: string, isCrit?: boolean) => void;
}

interface ChargeRing {
  x: number;
  y: number;
  color: string;
  secondary: string;
  age: number;
  duration: number;
}

interface VoidRift {
  x: number;
  y: number;
  color: string;
  secondary: string;
  age: number;
  duration: number;
}

interface DrawTrail {
  sx: number;
  sy: number;
  cx: number;
  cy: number;
  ex: number;
  ey: number;
  color: string;
  secondary: string;
  age: number;
  duration: number;
}

interface SlashArc {
  x: number;
  y: number;
  angle: number;
  color: string;
  secondary: string;
  age: number;
  duration: number;
  isCrit: boolean;
}

interface ActiveBeam {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  ctrlX: number;
  ctrlY: number;
  color: string;
  secondary: string;
  vfxType: SkillVfxType;
  age: number;
  duration: number;
  impactFired: boolean;
  lightningPoints: { x: number; y: number }[];
  lightningBranch: { x: number; y: number }[];
  payload: BeamTriggerPayload;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  size: number;
  color: string;
  age: number;
  maxAge: number;
  kind: 'spark' | 'skull' | 'ring' | 'inward' | 'puff';
  targetX?: number;
  targetY?: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  age: number;
  maxAge: number;
  isCrit: boolean;
}

const POOL_SIZE = 260;

// Recursive midpoint displacement for procedural jagged lightning
function buildLightningBolt(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  displacement: number,
  depth = 4
): { x: number; y: number }[] {
  if (depth === 0) {
    return [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
    ];
  }
  const midX = (x1 + x2) * 0.5;
  const midY = (y1 + y2) * 0.5;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const offset = (Math.random() - 0.5) * displacement;
  const mx = midX + nx * offset;
  const my = midY + ny * offset;

  const left = buildLightningBolt(x1, y1, mx, my, displacement * 0.55, depth - 1);
  const right = buildLightningBolt(mx, my, x2, y2, displacement * 0.55, depth - 1);
  return [...left.slice(0, -1), ...right];
}

export interface BattleVfxCanvasProps {
  /** When true, sizes and positions inside its parent container instead of fixed viewport. */
  contained?: boolean;
  className?: string;
}

export const BattleVfxCanvas = forwardRef<BattleVfxHandle, BattleVfxCanvasProps>(
  ({ contained = false, className }, ref) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chargesRef = useRef<ChargeRing[]>([]);
  const beamsRef = useRef<ActiveBeam[]>([]);
  const riftsRef = useRef<VoidRift[]>([]);
  const drawTrailsRef = useRef<DrawTrail[]>([]);
  const slashesRef = useRef<SlashArc[]>([]);
  const textsRef = useRef<FloatingText[]>([]);
  const hitStopRef = useRef(0);
  const particlesRef = useRef<Particle[]>(
    Array.from({ length: POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      gravity: 0,
      size: 4,
      color: '#ff7a1a',
      age: 0,
      maxAge: 1,
      kind: 'spark',
    }))
  );
  const poolCursorRef = useRef(0);
  const startLoopRef = useRef<(() => void) | null>(null);

  const spawnParticle = (
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    color: string,
    maxAge: number,
    kind: Particle['kind'] = 'spark',
    gravity = 240,
    targetX?: number,
    targetY?: number
  ) => {
    const pool = particlesRef.current;
    const p = pool[poolCursorRef.current];
    poolCursorRef.current = (poolCursorRef.current + 1) % POOL_SIZE;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.gravity = gravity;
    p.size = size;
    p.color = color;
    p.age = 0;
    p.maxAge = maxAge;
    p.kind = kind;
    p.targetX = targetX;
    p.targetY = targetY;
  };

  useImperativeHandle(ref, () => ({
    triggerChargeUp(payload) {
      chargesRef.current.push({
        x: payload.x,
        y: payload.y,
        color: payload.color,
        secondary: payload.secondary,
        age: 0,
        duration: 0.26,
      });

      // Pull inward energy motes toward socket center
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2 + Math.random() * 0.2;
        const radius = 48 + Math.random() * 26;
        const sx = payload.x + Math.cos(ang) * radius;
        const sy = payload.y + Math.sin(ang) * radius;
        spawnParticle(
          sx,
          sy,
          (payload.x - sx) * 3.8,
          (payload.y - sy) * 3.8,
          2.2 + Math.random() * 2.2,
          i % 2 === 0 ? payload.color : payload.secondary,
          0.25,
          'inward',
          0,
          payload.x,
          payload.y
        );
      }
      startLoopRef.current?.();
    },

    triggerBeam(payload) {
      const midX = (payload.fromX + payload.toX) * 0.5;
      const midY = Math.min(payload.fromY, payload.toY) - 96;
      const isLightning = payload.vfxType === 'lightning';
      const lightningPoints = isLightning
        ? buildLightningBolt(payload.fromX, payload.fromY, payload.toX, payload.toY, 90, 4)
        : [];
      const lightningBranch = isLightning
        ? buildLightningBolt(
            midX,
            (payload.fromY + payload.toY) * 0.5,
            payload.toX + (Math.random() - 0.5) * 80,
            payload.toY + (Math.random() - 0.5) * 90,
            60,
            3
          )
        : [];

      beamsRef.current.push({
        fromX: payload.fromX,
        fromY: payload.fromY,
        toX: payload.toX,
        toY: payload.toY,
        ctrlX: midX,
        ctrlY: midY,
        color: payload.beamColor,
        secondary: payload.beamSecondary,
        vfxType: payload.vfxType,
        age: 0,
        duration: isLightning ? 0.34 : payload.isCrit ? 0.44 : 0.38,
        impactFired: false,
        lightningPoints,
        lightningBranch,
        payload,
      });

      if (payload.vfxType === 'void') {
        riftsRef.current.push({
          x: payload.toX,
          y: payload.toY,
          color: payload.beamColor,
          secondary: payload.beamSecondary,
          age: 0,
          duration: 1.05,
        });
      }

      if (payload.vfxType === 'shield') {
        spawnParticle(payload.fromX, payload.fromY, 0, 0, 20, payload.beamColor, 0.55, 'ring', 0);
      }

      startLoopRef.current?.();
    },

    spawnShockwave(x, y, color = '#eab308') {
      spawnParticle(x, y, 0, 0, 24, color, 0.5, 'ring', 0);
      for (let i = 0; i < 20; i++) {
        const ang = (i / 20) * Math.PI * 2;
        const spd = 70 + Math.random() * 140;
        spawnParticle(
          x,
          y + 20,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd * 0.4 - 30,
          2.5 + Math.random() * 2.5,
          color,
          0.42 + Math.random() * 0.2,
          'spark',
          260
        );
      }
      startLoopRef.current?.();
    },

    spawnSummonPuff(x, y, color = '#fbbf24', secondary = '#fff7ed') {
      spawnParticle(x, y, 0, 0, 18, color, 0.48, 'ring', 0);
      spawnParticle(x, y, 0, 0, 8, secondary, 0.36, 'ring', 0);
      // Expanding cloud puffs ("puuffffffffff")
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
        const spd = 45 + Math.random() * 95;
        spawnParticle(
          x + Math.cos(ang) * 8,
          y + Math.sin(ang) * 8,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd * 0.72 - 18,
          14 + Math.random() * 14,
          i % 3 === 0 ? secondary : color,
          0.46 + Math.random() * 0.24,
          'puff',
          -22
        );
      }
      // Bright summon sparks
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        const spd = 85 + Math.random() * 130;
        spawnParticle(
          x,
          y,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd * 0.8 - 35,
          2.4 + Math.random() * 2.4,
          i % 2 === 0 ? '#fde68a' : color,
          0.38 + Math.random() * 0.22,
          'spark',
          180
        );
      }
      startLoopRef.current?.();
    },

    spawnDrawTrail(sx, sy, ex, ey, color = '#60a5fa', secondary = '#f0abfc') {
      const cx = (sx + ex) / 2;
      const cy = Math.min(sy, ey) - Math.max(80, Math.abs(ex - sx) * 0.22);
      drawTrailsRef.current.push({
        sx,
        sy,
        cx,
        cy,
        ex,
        ey,
        color,
        secondary,
        age: 0,
        duration: 0.85,
      });

      // Arcane aura bloom where the card lifts out of the deck
      spawnParticle(sx, sy, 0, 0, 20, color, 0.55, 'ring', 0);
      spawnParticle(sx, sy, 0, 0, 10, secondary, 0.42, 'ring', 0);

      // Drifting motes scattered along the arc
      for (let i = 0; i < 24; i++) {
        const t = Math.random();
        const mt = 1 - t;
        const x = mt * mt * sx + 2 * mt * t * cx + t * t * ex;
        const y = mt * mt * sy + 2 * mt * t * cy + t * t * ey;
        spawnParticle(
          x,
          y,
          (Math.random() - 0.5) * 34,
          -18 - Math.random() * 42,
          1.8 + Math.random() * 2.6,
          i % 3 === 0 ? secondary : color,
          0.6 + Math.random() * 0.5,
          'spark',
          30
        );
      }

      startLoopRef.current?.();
    },

    spawnFloatingText(x, y, text, color, isCrit = false) {
      textsRef.current.push({
        x,
        y,
        vy: isCrit ? -68 : -52,
        text,
        color,
        age: 0,
        maxAge: isCrit ? 1.4 : 1.2,
        isCrit,
      });
      startLoopRef.current?.();
    },
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let running = false;
    let width = contained ? canvas.parentElement?.clientWidth || 480 : window.innerWidth;
    let height = contained ? canvas.parentElement?.clientHeight || 380 : window.innerHeight;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextWidth = contained ? canvas.parentElement?.clientWidth || 480 : window.innerWidth;
      const nextHeight = contained ? canvas.parentElement?.clientHeight || 380 : window.innerHeight;
      if (
        nextWidth === width &&
        nextHeight === height &&
        canvas.width === Math.max(1, Math.floor(nextWidth * dpr)) &&
        canvas.height === Math.max(1, Math.floor(nextHeight * dpr))
      ) {
        return;
      }
      width = nextWidth;
      height = nextHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    const ro =
      contained && canvas.parentElement && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => resize())
        : null;
    if (ro && canvas.parentElement) {
      ro.observe(canvas.parentElement);
    }

    let lastTime = performance.now();

    const evalQuad = (p0: number, p1: number, p2: number, t: number) =>
      (1 - t) * (1 - t) * p0 + 2 * (1 - t) * t * p1 + t * t * p2;

    const drawSkull = (x: number, y: number, size: number, alpha: number, glowColor: string) => {
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha * 0.35;
      ctx.translate(x, y);

      ctx.fillStyle = glowColor;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.95, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#fff5d6';
      ctx.beginPath();
      ctx.arc(0, -size * 0.15, size * 0.55, Math.PI, 0);
      ctx.lineTo(size * 0.42, size * 0.45);
      ctx.lineTo(-size * 0.42, size * 0.45);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#240f08';
      ctx.beginPath();
      ctx.arc(-size * 0.2, -size * 0.1, size * 0.14, 0, Math.PI * 2);
      ctx.arc(size * 0.2, -size * 0.1, size * 0.14, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#240f08';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-size * 0.18, size * 0.22);
      ctx.lineTo(-size * 0.18, size * 0.45);
      ctx.moveTo(0, size * 0.22);
      ctx.lineTo(0, size * 0.45);
      ctx.moveTo(size * 0.18, size * 0.22);
      ctx.lineTo(size * 0.18, size * 0.45);
      ctx.stroke();

      ctx.restore();
    };

    const tick = (now: number) => {
      const rawDt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      // 50ms hit-stop freeze frame on heavy crits (still clears/renders frozen frame cleanly)
      let dt = rawDt;
      if (hitStopRef.current > 0) {
        hitStopRef.current = Math.max(0, hitStopRef.current - rawDt);
        dt = 0.002;
      }

      ctx.clearRect(0, 0, width, height);

      // Additive glow layer for charge rings, rifts, beams, slashes, sparks
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // 1. Socket Charge-Up Arcane Rune Rings
      const charges = chargesRef.current;
      for (let i = charges.length - 1; i >= 0; i--) {
        const c = charges[i];
        c.age += dt;
        const p = Math.min(1, c.age / c.duration);
        const radius = 24 + (1 - p) * 18;
        const rot = p * Math.PI * 2.5;

        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(rot);
        ctx.globalAlpha = 0.85 * Math.sin(p * Math.PI);
        ctx.strokeStyle = c.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.stroke();

        // Inner rune square
        ctx.strokeStyle = c.secondary;
        ctx.lineWidth = 1.8;
        ctx.strokeRect(-radius * 0.62, -radius * 0.62, radius * 1.24, radius * 1.24);
        ctx.restore();

        if (c.age >= c.duration) {
          charges.splice(i, 1);
        }
      }

      // 2. Swirling Purple Necro Rift Portals (Graveyard Echo)
      const rifts = riftsRef.current;
      for (let i = rifts.length - 1; i >= 0; i--) {
        const r = rifts[i];
        r.age += dt;
        const p = Math.min(1, r.age / r.duration);
        const alpha = Math.sin(p * Math.PI);
        const rad = 68 + Math.sin(p * Math.PI) * 32;

        ctx.save();
        ctx.translate(r.x, r.y);
        ctx.globalAlpha = alpha * 0.65;
        for (let arm = 0; arm < 4; arm++) {
          ctx.save();
          ctx.rotate(p * 6 + (arm * Math.PI) / 2);
          ctx.strokeStyle = arm % 2 === 0 ? r.color : r.secondary;
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.arc(0, 0, rad * 0.6, 0, Math.PI * 1.15);
          ctx.stroke();
          ctx.restore();
        }
        ctx.globalAlpha = alpha * 0.35;
        ctx.fillStyle = r.color;
        ctx.beginPath();
        ctx.arc(0, 0, rad * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (r.age >= r.duration) {
          rifts.splice(i, 1);
        }
      }

      // 2b. Draw-flight arcane trail (curved glow + travelling head)
      const drawTrails = drawTrailsRef.current;
      for (let i = drawTrails.length - 1; i >= 0; i--) {
        const tr = drawTrails[i];
        tr.age += dt;
        const p = Math.min(1, tr.age / tr.duration);
        const fade = Math.sin(Math.min(1, p * 1.1) * Math.PI * 0.9);

        ctx.save();
        ctx.lineCap = 'round';

        // Wide outer aura
        ctx.globalAlpha = fade * 0.38;
        ctx.strokeStyle = tr.color;
        ctx.lineWidth = 16;
        ctx.beginPath();
        ctx.moveTo(tr.sx, tr.sy);
        ctx.quadraticCurveTo(tr.cx, tr.cy, tr.ex, tr.ey);
        ctx.stroke();

        // Bright core line
        ctx.globalAlpha = fade * 0.9;
        ctx.strokeStyle = tr.secondary;
        ctx.lineWidth = 3.2;
        ctx.stroke();

        // Travelling light head along the arc
        const ht = Math.min(1, p * 1.35);
        const mt = 1 - ht;
        const hx = mt * mt * tr.sx + 2 * mt * ht * tr.cx + ht * ht * tr.ex;
        const hy = mt * mt * tr.sy + 2 * mt * ht * tr.cy + ht * ht * tr.ey;
        const headGrad = ctx.createRadialGradient(hx, hy, 0, hx, hy, 28);
        headGrad.addColorStop(0, 'rgba(255,255,255,0.95)');
        headGrad.addColorStop(0.3, tr.secondary);
        headGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = fade;
        ctx.fillStyle = headGrad;
        ctx.beginPath();
        ctx.arc(hx, hy, 28, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();

        if (tr.age >= tr.duration) {
          drawTrails.splice(i, 1);
        }
      }

      // 3. Dynamic Projectiles & Beams
      const beams = beamsRef.current;
      for (let i = beams.length - 1; i >= 0; i--) {
        const b = beams[i];
        b.age += dt;
        const progress = Math.min(1, b.age / b.duration);

        if (b.vfxType === 'lightning' && b.lightningPoints.length > 1) {
          const flashAlpha = Math.max(0, 1 - progress * 0.9);
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          // Outer electric aura
          ctx.globalAlpha = flashAlpha * 0.45;
          ctx.strokeStyle = b.color;
          ctx.lineWidth = 14;
          ctx.beginPath();
          b.lightningPoints.forEach((pt, idx) =>
            idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)
          );
          ctx.stroke();

          // White-hot core bolt
          ctx.globalAlpha = flashAlpha;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3.5;
          ctx.stroke();

          // Secondary fork
          if (b.lightningBranch.length > 1) {
            ctx.globalAlpha = flashAlpha * 0.65;
            ctx.strokeStyle = b.secondary;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            b.lightningBranch.forEach((pt, idx) =>
              idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)
            );
            ctx.stroke();
          }
          ctx.restore();
        }

        const headT = Math.min(1, progress * 1.4);
        const tailT = Math.max(0, (progress - 0.3) * 1.45);

        if (b.vfxType !== 'lightning' && tailT < headT) {
          ctx.save();
          ctx.lineCap = 'round';
          // Wide soft additive trail
          ctx.globalAlpha = 0.42 * (1 - progress * 0.25);
          ctx.strokeStyle = b.color;
          ctx.lineWidth = 26 * (1 - progress * 0.3);
          ctx.beginPath();
          const steps = 20;
          for (let s = 0; s <= steps; s++) {
            const t = tailT + ((headT - tailT) * s) / steps;
            const px = evalQuad(b.fromX, b.ctrlX, b.toX, t);
            const py = evalQuad(b.fromY, b.ctrlY, b.toY, t);
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();

          // Mid beam
          ctx.globalAlpha = 0.9;
          ctx.lineWidth = 10 * (1 - progress * 0.3);
          ctx.stroke();

          // Core beam
          ctx.strokeStyle = b.secondary;
          ctx.lineWidth = 4 * (1 - progress * 0.25);
          ctx.stroke();

          const hx = evalQuad(b.fromX, b.ctrlX, b.toX, headT);
          const hy = evalQuad(b.fromY, b.ctrlY, b.toY, headT);
          ctx.fillStyle = b.secondary;
          ctx.beginPath();
          ctx.arc(hx, hy, b.vfxType === 'flame' ? 12 : 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Continuous projectile trail particles
          if (headT < 1) {
            for (let t = 0; t < 2; t++) {
              spawnParticle(
                hx + (Math.random() - 0.5) * 14,
                hy + (Math.random() - 0.5) * 14,
                (Math.random() - 0.5) * 90,
                (Math.random() - 0.5) * 90 - 20,
                2.8 + Math.random() * 3,
                t === 0 ? b.color : b.secondary,
                0.38,
                'spark',
                80
              );
            }
          }
        }

        // Impact Explosion (45+ particles + Hit-Stop + Slashes + Skulls + Spring Floating Text)
        if (!b.impactFired && headT >= 0.95) {
          b.impactFired = true;

          if (b.payload.isCrit) {
            hitStopRef.current = 0.05; // 50ms hit-stop freeze frame
          }

          spawnParticle(b.toX, b.toY, 0, 0, 18, b.color, 0.52, 'ring', 0);

          if (b.vfxType === 'slash' || b.vfxType === 'blood' || b.payload.isCrit) {
            slashesRef.current.push(
              {
                x: b.toX,
                y: b.toY,
                angle: -0.65,
                color: b.color,
                secondary: b.secondary,
                age: 0,
                duration: b.payload.isCrit ? 0.42 : 0.28,
                isCrit: Boolean(b.payload.isCrit),
              },
              {
                x: b.toX,
                y: b.toY,
                angle: 0.65,
                color: b.color,
                secondary: b.secondary,
                age: 0,
                duration: b.payload.isCrit ? 0.46 : 0.3,
                isCrit: Boolean(b.payload.isCrit),
              }
            );
          }

          // 46 physics-driven impact sparks/embers/wisps with gravity
          for (let k = 0; k < 46; k++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 80 + Math.random() * 290;
            spawnParticle(
              b.toX,
              b.toY,
              Math.cos(ang) * spd,
              Math.sin(ang) * spd - 45,
              2.6 + Math.random() * 4.5,
              k % 2 === 0 ? b.color : b.secondary,
              0.48 + Math.random() * 0.42,
              'spark',
              320
            );
          }

          if (b.payload.spawnSkulls) {
            for (let s = 0; s < 3; s++) {
              spawnParticle(
                b.toX + (s - 1) * 44 + (Math.random() - 0.5) * 14,
                b.toY - 22 + (Math.random() - 0.5) * 20,
                (Math.random() - 0.5) * 18,
                -(36 + Math.random() * 22),
                21 + Math.random() * 5,
                b.color,
                1.25,
                'skull',
                -15
              );
            }
          }

          if (b.payload.damageText) {
            textsRef.current.push({
              x: b.toX,
              y: b.toY - 46,
              vy: b.payload.isCrit ? -72 : -58,
              text: b.payload.damageText,
              color: b.payload.isCrit ? '#fbbf24' : '#ff5c5c',
              age: 0,
              maxAge: b.payload.isCrit ? 1.45 : 1.25,
              isCrit: Boolean(b.payload.isCrit),
            });
          }

          if (b.payload.healText) {
            textsRef.current.push({
              x: b.fromX,
              y: b.fromY - 34,
              vy: -48,
              text: b.payload.healText,
              color: '#4ade80',
              age: 0,
              maxAge: 1.2,
              isCrit: false,
            });
          }

          if (b.payload.shieldText) {
            textsRef.current.push({
              x: b.fromX,
              y: b.fromY - 62,
              vy: -42,
              text: b.payload.shieldText,
              color: '#7dd3fc',
              age: 0,
              maxAge: 1.25,
              isCrit: false,
            });
          }

          if (b.payload.reflectText) {
            textsRef.current.push({
              x: b.fromX,
              y: b.fromY - 40,
              vy: -54,
              text: b.payload.reflectText,
              color: '#93c5fd',
              age: 0,
              maxAge: 1.25,
              isCrit: false,
            });
          }
        }

        if (b.age >= b.duration + 0.15) {
          beams.splice(i, 1);
        }
      }

      // 4. Execution / Crimson Crescent Slash Trails
      const slashes = slashesRef.current;
      for (let i = slashes.length - 1; i >= 0; i--) {
        const sl = slashes[i];
        sl.age += dt;
        const p = Math.min(1, sl.age / sl.duration);
        const alpha = 1 - p;

        ctx.save();
        ctx.translate(sl.x, sl.y);
        ctx.rotate(sl.angle);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = sl.color;
        ctx.lineWidth = sl.isCrit ? 16 * (1 - p * 0.5) : 10 * (1 - p * 0.5);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-110, 0);
        ctx.quadraticCurveTo(0, -28, 110, 0);
        ctx.stroke();

        ctx.strokeStyle = sl.secondary;
        ctx.lineWidth = sl.isCrit ? 5 : 3;
        ctx.stroke();
        ctx.restore();

        if (sl.age >= sl.duration) {
          slashes.splice(i, 1);
        }
      }

      // 5. Pooled Particles (sparks, rings, inward charge motes)
      const pool = particlesRef.current;
      let hasActiveParticles = false;
      for (let i = 0; i < POOL_SIZE; i++) {
        const p = pool[i];
        if (!p.active) continue;
        p.age += dt;
        if (p.age >= p.maxAge) {
          p.active = false;
          continue;
        }
        hasActiveParticles = true;
        const t = p.age / p.maxAge;
        const alpha = 1 - t;
        p.vy += p.gravity * dt;
        p.vx *= 0.985;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        if (p.kind === 'ring') {
          ctx.save();
          ctx.globalAlpha = alpha * 0.9;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 4.5 * (1 - t);
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size + t * 115, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else if (p.kind === 'puff') {
          const puffRadius = p.size * (0.65 + t * 1.15);
          ctx.save();
          ctx.globalAlpha = alpha * 0.38;
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, puffRadius);
          grad.addColorStop(0, p.color);
          grad.addColorStop(0.55, p.color);
          grad.addColorStop(1, 'transparent');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, puffRadius, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (p.kind === 'skull') {
          drawSkull(p.x, p.y, p.size, Math.min(1, alpha * 1.4), p.color);
        } else {
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.8, p.size * (1 - t * 0.45)), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      ctx.restore(); // End additive lighter blend

      // 6. Spring-Bounce Outlined Floating Combat Text
      const texts = textsRef.current;
      for (let i = texts.length - 1; i >= 0; i--) {
        const ft = texts[i];
        ft.age += dt;
        ft.y += ft.vy * dt;
        ft.vy *= 0.94;
        const lifeRatio = ft.age / ft.maxAge;
        const alpha = lifeRatio > 0.72 ? Math.max(0, (1 - lifeRatio) / 0.28) : 1;

        // Spring overshoot pop in first 0.22s
        const popT = Math.min(1, ft.age / 0.22);
        const springScale =
          popT < 1
            ? 0.55 + Math.sin(popT * Math.PI * 0.85) * (ft.isCrit ? 0.85 : 0.65)
            : 1.0;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(ft.x, ft.y);
        ctx.scale(springScale, springScale);
        ctx.font = ft.isCrit
          ? '900 36px Cinzel, Georgia, serif'
          : '800 29px Cinzel, Georgia, serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 6;
        ctx.strokeStyle = '#0c0807';
        ctx.strokeText(ft.text, 0, 0);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, 0, 0);
        ctx.restore();

        if (ft.age >= ft.maxAge) {
          texts.splice(i, 1);
        }
      }

      if (
        charges.length > 0 ||
        drawTrails.length > 0 ||
        beams.length > 0 ||
        rifts.length > 0 ||
        slashes.length > 0 ||
        texts.length > 0 ||
        hasActiveParticles
      ) {
        animId = requestAnimationFrame(tick);
      } else {
        running = false;
        ctx.clearRect(0, 0, width, height);
      }
    };

    startLoopRef.current = () => {
      if (!running) {
        running = true;
        lastTime = performance.now();
        animId = requestAnimationFrame(tick);
      }
    };

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
      ro?.disconnect();
    };
  }, [contained]);

  return (
    <canvas
      ref={canvasRef}
      data-testid={contained ? 'attack-preview-vfx-canvas' : 'battle-vfx-canvas'}
      className={
        className ??
        (contained
          ? 'absolute inset-0 w-full h-full pointer-events-none z-30'
          : 'fixed inset-0 w-full h-full pointer-events-none z-40')
      }
    />
  );
});

BattleVfxCanvas.displayName = 'BattleVfxCanvas';
