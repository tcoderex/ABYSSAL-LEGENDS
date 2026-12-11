import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Sparkles, X } from 'lucide-react';
import type { CardData, SummonArtId } from '../types/game';
import { BattleCardTile } from './BattleCardTile';
import { BattleVfxCanvas, type BattleVfxHandle } from './BattleVfxCanvas';
import { SUMMON_ART_OPTIONS, summonArtColors } from '../game/summonVisuals';
import { BUNDLED_ART_URLS } from '../data/artRegistry';
import { soundEngine } from '../audio/soundEngine';

interface SummonPreviewModalProps {
  card: CardData;
  summonArtId: SummonArtId;
  cachedArtMap: Record<string, string>;
  onClose: () => void;
}

export const SummonPreviewModal: React.FC<SummonPreviewModalProps> = ({
  card,
  summonArtId,
  cachedArtMap,
  onClose,
}) => {
  const [animTriggerToken, setAnimTriggerToken] = useState(0);
  const [arenaShake, setArenaShake] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const slotRef = useRef<HTMLDivElement | null>(null);
  const vfxRef = useRef<BattleVfxHandle | null>(null);
  const timersRef = useRef<number[]>([]);

  const artOption =
    SUMMON_ART_OPTIONS.find((o) => o.id === summonArtId) || SUMMON_ART_OPTIONS[0];
  const colors = summonArtColors(summonArtId, card.element);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const playSummonAnimation = useCallback(() => {
    clearTimers();
    setAnimTriggerToken((t) => t + 1);
    setArenaShake(false);

    const schedule = (fn: () => void, ms: number) => {
      const id = window.setTimeout(fn, ms);
      timersRef.current.push(id);
    };

    const triggerSummon = () => {
      const slotEl = slotRef.current;
      if (!slotEl || !vfxRef.current) return;

      const slotRect = slotEl.getBoundingClientRect();
      const stageRect = stageRef.current?.getBoundingClientRect() || slotRect;
      const cx = slotRect.left - stageRect.left + slotRect.width * 0.5;
      const cy = slotRect.top - stageRect.top + slotRect.height * 0.5;

      soundEngine.playCardSlam();
      vfxRef.current.spawnSummonPuff(cx, cy, colors.color, colors.secondary);
      vfxRef.current.spawnShockwave(cx, cy, colors.color);

      setArenaShake(true);
      schedule(() => setArenaShake(false), 300);
    };

    schedule(triggerSummon, 180);
  }, [clearTimers, colors]);

  useEffect(() => {
    playSummonAnimation();
    const interval = window.setInterval(() => {
      playSummonAnimation();
    }, 2800);
    return () => {
      window.clearInterval(interval);
      clearTimers();
    };
  }, [playSummonAnimation, clearTimers]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const arenaBg = cachedArtMap['bg-arena'] || BUNDLED_ART_URLS.arenaBg;
  const summonFx = { w: 140, h: 180, color: colors.color, secondary: colors.secondary };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-label={`Summon preview: ${artOption.label}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-[500px] fantasy-panel rounded-xl p-4 sm:p-5 text-[#f3ead8] shadow-[0_24px_70px_rgba(0,0,0,0.95)] border border-[#7c613d]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <h3 className="font-display text-sm sm:text-base font-bold tracking-wider text-[#f5cf87]">
                SUMMONING ART PREVIEW
              </h3>
              <span
                className="px-2 py-0.5 rounded border font-display text-[10px] font-bold tracking-wider text-amber-100"
                style={{ backgroundColor: `${colors.color}33`, borderColor: colors.color }}
              >
                {artOption.label}
              </span>
            </div>
            <p className="text-[11px] text-[#cbb89a] mt-0.5">
              <strong className="text-amber-200">{card.name}</strong> rising with full portal summoning animation
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close summon preview"
            className="w-7 h-7 rounded bg-[#99382f] hover:bg-[#b54238] text-white flex items-center justify-center font-bold cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mini Stage */}
        <div
          ref={stageRef}
          data-testid="summon-preview-stage"
          className={`relative w-full h-[380px] sm:h-[410px] rounded-xl overflow-hidden border border-[#6a5233] bg-[#0b090d] shadow-inner select-none flex items-center justify-center ${
            arenaShake ? 'animate-arena-shake' : ''
          }`}
        >
          <img
            src={arenaBg}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-75 scale-105"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-black/50 via-[#0d0a12]/30 to-black/70"
          />

          {/* Centered slot with full animated summoning portal overlay */}
          <div ref={slotRef} className="relative z-10 flex items-center justify-center">
            <div className="relative inline-flex animate-summon-enlarge">
              <BattleCardTile
                card={card}
                cachedArtMap={cachedArtMap}
                variant="board"
                cardScale={0.96}
                currentHealth={card.health}
                maxHealth={card.health}
                ariaLabel={`Summon preview card ${card.name}`}
              />

              {/* Full summon portal effects container keyed by animTriggerToken */}
              <div
                key={animTriggerToken}
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2"
                style={{
                  width: summonFx.w * 2.1,
                  height: summonFx.h * 1.35,
                  transform: 'translate(-50%, -50%)',
                }}
              >
                {/* Light cast on nearby stone */}
                <div
                  className="absolute inset-0 rounded-full"
                  style={{
                    background: `radial-gradient(ellipse at center, ${summonFx.secondary}66 0%, ${summonFx.color}26 40%, transparent 72%)`,
                  }}
                />

                {/* Rising energy beams */}
                {[0, 1, 2, 3, 4].map((i) => (
                  <span
                    key={`beam-${i}`}
                    className="summon-beam absolute rounded-full"
                    style={{
                      left: `${18 + i * 16}%`,
                      bottom: '50%',
                      width: 3,
                      height: summonFx.h * 1.1,
                      background: `linear-gradient(to top, ${summonFx.color}00, ${summonFx.color}, ${summonFx.secondary}00)`,
                      boxShadow: `0 0 10px ${summonFx.color}`,
                      animationDelay: `${i * 45}ms`,
                    }}
                  />
                ))}

                {/* Portal ring */}
                <div
                  className="summon-portal-ring absolute left-1/2 top-1/2 rounded-full border-2"
                  style={{
                    width: summonFx.w * 1.8,
                    height: summonFx.w * 1.8,
                    marginLeft: -summonFx.w * 0.9,
                    marginTop: -summonFx.w * 0.9,
                    borderColor: summonFx.color,
                    boxShadow: `0 0 26px ${summonFx.color}, inset 0 0 24px ${summonFx.secondary}`,
                  }}
                >
                  <div
                    className="summon-portal-spin absolute inset-1.5 rounded-full border border-dashed"
                    style={{ borderColor: summonFx.secondary }}
                  />
                </div>

                {/* Impact shockwave */}
                <div
                  className="summon-shockwave absolute left-1/2 top-1/2 rounded-full border-2"
                  style={{
                    width: summonFx.w * 1.7,
                    height: summonFx.w * 1.7,
                    marginLeft: -summonFx.w * 0.85,
                    marginTop: -summonFx.w * 0.85,
                    borderColor: summonFx.secondary,
                    boxShadow: `0 0 18px ${summonFx.color}`,
                  }}
                />

                {/* Elemental sparks */}
                {Array.from({ length: 10 }).map((_, i) => {
                  const ang = (i / 10) * Math.PI * 2;
                  return (
                    <span
                      key={`spark-${i}`}
                      className="summon-spark absolute left-1/2 top-1/2 h-1.5 w-1.5 rounded-full"
                      style={
                        {
                          background: summonFx.secondary,
                          boxShadow: `0 0 8px ${summonFx.color}`,
                          '--sx': `${Math.cos(ang) * summonFx.w * 0.95}px`,
                          '--sy': `${Math.sin(ang) * summonFx.w * 0.5 - 30}px`,
                          '--delay': `${i * 22}ms`,
                          '--dur': `${640 + (i % 3) * 90}ms`,
                        } as React.CSSProperties
                      }
                    />
                  );
                })}
              </div>
            </div>
          </div>

          <BattleVfxCanvas ref={vfxRef} contained />
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 mt-3">
          <span className="text-[11px] text-[#b5a58d]">
            Portal Art: <strong className="text-amber-200">{artOption.label}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                playSummonAnimation();
              }}
              className="btn-bronze-stone px-3.5 py-1.5 rounded font-display text-xs font-bold tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
              REPLAY
            </button>
            <button
              type="button"
              onClick={onClose}
              className="btn-bronze-gold px-4 py-1.5 rounded font-display text-xs font-bold tracking-wider cursor-pointer"
            >
              CLOSE
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

