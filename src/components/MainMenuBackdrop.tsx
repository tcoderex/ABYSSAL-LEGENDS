import React, { useEffect, useRef } from 'react';
import { BUNDLED_ART_URLS } from '../data/artRegistry';

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  hue: 'ember' | 'cyan';
}

interface MainMenuBackdropProps {
  backgroundUrl?: string;
}

export const MainMenuBackdrop: React.FC<MainMenuBackdropProps> = ({
  backgroundUrl,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const src = backgroundUrl || BUNDLED_ART_URLS.menuBg;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let animId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;

    const embers: Ember[] = Array.from({ length: 65 }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 16,
      vy: -(18 + Math.random() * 34),
      size: 1.4 + Math.random() * 2.8,
      alpha: 0.25 + Math.random() * 0.7,
      life: Math.random() * 5,
      maxLife: 4 + Math.random() * 4,
      hue: i % 4 === 0 ? 'cyan' : 'ember',
    }));

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let lastTime = performance.now();

    const renderEmbers = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const t = now / 1000;

      ctx.clearRect(0, 0, width, height);

      for (const e of embers) {
        if (!prefersReducedMotion) {
          e.x += e.vx * dt + Math.sin(t * 1.6 + e.y * 0.015) * 8 * dt;
          e.y += e.vy * dt;
          e.life += dt;
          if (e.y < -16 || e.life > e.maxLife) {
            e.x = Math.random() * width;
            e.y = height + 10;
            e.life = 0;
          }
        }
        const fade = Math.sin((e.life / e.maxLife) * Math.PI);
        const a = Math.max(0.08, e.alpha * fade);
        ctx.fillStyle =
          e.hue === 'cyan'
            ? `rgba(103, 232, 249, ${a})`
            : `rgba(251, 146, 60, ${a})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!prefersReducedMotion) {
        animId = requestAnimationFrame(renderEmbers);
      }
    };

    animId = requestAnimationFrame(renderEmbers);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#06070a] pointer-events-none">
      {/* Real painted Crystal Dragon illustration with breathing zoom animation */}
      <img
        src={src}
        alt="Abyssal Crystal Dragon Boss"
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover animate-dragon-breathe"
      />

      {/* Top & bottom moody vignette scrims so title crest and beveled menu buttons pop */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(6,7,10,0.72) 0%, rgba(6,7,10,0.08) 28%, rgba(6,7,10,0.12) 62%, rgba(6,7,10,0.88) 100%)',
        }}
      />

      {/* Lightweight Canvas floating embers & cyan arcane motes */}
      <canvas
        ref={canvasRef}
        data-testid="menu-backdrop-canvas"
        className="absolute inset-0 w-full h-full pointer-events-none"
      />
    </div>
  );
};
