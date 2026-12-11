import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

type SummonPhase = 'portal' | 'summon' | 'settled';

export const SummonPreviewModal: React.FC<SummonPreviewModalProps> = ({
  card,
  summonArtId,
  cachedArtMap,
  onClose,
}) => {
  const [animTriggerToken, setAnimTriggerToken] = useState(0);
  const [summonPhase, setSummonPhase] = useState<SummonPhase>('portal');
  const [arenaShake, setArenaShake] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const slotRef = useRef<HTMLDivElement | null>(null);
  const vfxRef = useRef<BattleVfxHandle | null>(null);
  const timersRef = useRef<number[]>([]);

  const artOption =
    SUMMON_ART_OPTIONS.find((o) => o.id === summonArtId) || SUMMON_ART_OPTIONS[0];
  const colors = useMemo(
    () => summonArtColors(summonArtId, card.element),
    [summonArtId, card.element]
  );

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const getSlotCenter = () => {
    const slotEl = slotRef.current;
    const stageEl = stageRef.current;
    if (!slotEl || !stageEl) return null;
    const slotRect = slotEl.getBoundingClientRect();
    const stageRect = stageEl.getBoundingClientRect();
    return {
      cx: slotRect.left - stageRect.left + slotRect.width * 0.5,
      cy: slotRect.top - stageRect.top + slotRect.height * 0.5,
    };
  };

  const playSummonAnimation = useCallback(() => {
    clearTimers();
    setAnimTriggerToken((t) => t + 1);
    setSummonPhase('portal');
    setArenaShake(false);

    const schedule = (fn: () => void, ms: number) => {
      const id = window.setTimeout(fn, ms);
      timersRef.current.push(id);
    };

    // Phase 1: Empty battlefield slot charges the summon rift portal
    schedule(() => {
      const pos = getSlotCenter();
      if (!pos || !vfxRef.current) return;
      vfxRef.current.triggerChargeUp({
        x: pos.cx,
        y: pos.cy,
        color: colors.color,
        secondary: colors.secondary,
      });
    }, 60);

    // Phase 2: Card materializes out of the glowing portal + impact puff + shockwave + screen shake
    schedule(() => {
      setSummonPhase('summon');
      const pos = getSlotCenter();
      if (pos && vfxRef.current) {
        soundEngine.playCardSlam();
        vfxRef.current.spawnSummonPuff(pos.cx, pos.cy, colors.color, colors.secondary);
        vfxRef.current.spawnShockwave(pos.cx, pos.cy, colors.color);
      }
      setArenaShake(true);
      schedule(() => setArenaShake(false), 320);
    }, 360);

    // Phase 3: Settled in slot until next replay cycle
    schedule(() => {
      setSummonPhase('settled');
    }, 1500);
  }, [clearTimers, colors]);

  useEffect(() => {
    playSummonAnimation();
    const interval = window.setInterval(() => {
      playSummonAnimation();
    }, 3200);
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
  const summonFx = { w: 122, h: 164, color: colors.color, secondary: colors.secondary };
  const cardVisible = summonPhase !== 'portal';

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
      <div className="relative w-full max-w-[540px] fantasy-panel rounded-xl p-4 sm:p-5 text-[#f3ead8] shadow-[0_24px_70px_rgba(0,0,0,0.95)] border border-[#7c613d]">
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
              <strong className="text-amber-200">{card.name}</strong> emerging from empty battlefield slot ·{' '}
              <span className="text-amber-300 font-semibold">
                {summonPhase === 'portal'
                  ? 'Opening Rift...'
                  : summonPhase === 'summon'
                  ? 'Summoning Unit!'
                  : 'Bound to Slot'}
              </span>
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

        {/* Mini Battlefield Stage */}
        <div
          ref={stageRef}
          data-testid="summon-preview-stage"
          className={`relative w-full h-[380px] sm:h-[410px] rounded-xl overflow-hidden border border-[#6a5233] bg-[#0b090d] shadow-inner select-none flex flex-col justify-between p-4 sm:p-6 ${
            arenaShake ? 'animate-arena-shake' : ''
          }`}
        >
          <img
            src={arenaBg}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-70 scale-105"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-black/55 via-[#0d0a12]/30 to-black/75"
          />

          {/* Top Opponent Slots Row (depth backdrop matching battlefield screenshot) */}
          <div className="relative z-10 grid grid-cols-3 items-center justify-items-center gap-3 pt-1">
            {[0, 1, 2].map((i) => (
              <div
                key={`top-slot-${i}`}
                className="w-[84px] h-[114px] sm:w-[94px] sm:h-[126px] rounded-xl border border-[#7c613d]/55 bg-[#120e0a]/60 flex items-center justify-center opacity-75"
              >
                <span className="w-8 h-8 rounded-full border border-[#7c613d]/50 flex items-center justify-center">
                  <span className="w-2.5 h-2.5 rotate-45 bg-[#7c613d]/55" />
                </span>
              </div>
            ))}
          </div>

          {/* Center Battlefield Seam */}
          <div aria-hidden="true" className="relative z-10 w-full flex items-center justify-center">
            <div
              className="w-full h-[1px]"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(168,125,68,0.65) 50%, transparent 100%)',
              }}
            />
          </div>

          {/* Player Summon Row: empty flanking slots + active animated center summon slot */}
          <div className="relative z-10 grid grid-cols-3 items-center justify-items-center gap-3 pb-1">
            {/* Left empty slot */}
            <div className="w-[88px] h-[120px] sm:w-[100px] sm:h-[134px] rounded-xl border border-[#7c613d]/60 bg-[#120e0a]/65 flex items-center justify-center opacity-80">
              <span className="w-8 h-8 rounded-full border border-[#7c613d]/50 flex items-center justify-center">
                <span className="w-2.5 h-2.5 rotate-45 bg-[#7c613d]/55" />
              </span>
            </div>

            {/* Center animated summon slot */}
            <div
              ref={slotRef}
              className="relative flex items-center justify-center w-[98px] h-[134px] sm:w-[112px] sm:h-[150px]"
            >
              {/* Empty battlefield rune slot underneath */}
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-xl border border-[#9b7644]/75 bg-[#140f0b]/80 flex items-center justify-center shadow-inner"
              >
                <span
                  className="w-10 h-10 rounded-full border flex items-center justify-center transition-all duration-300"
                  style={{
                    borderColor: summonPhase === 'portal' ? colors.color : 'rgba(155,118,68,0.55)',
                    boxShadow:
                      summonPhase === 'portal' ? `0 0 18px ${colors.color}` : undefined,
                  }}
                >
                  <span
                    className="w-3 h-3 rotate-45"
                    style={{
                      backgroundColor:
                        summonPhase === 'portal' ? colors.secondary : 'rgba(155,118,68,0.55)',
                    }}
                  />
                </span>
              </div>

              {/* Phase 1 charging swirl inside empty slot */}
              {!cardVisible && (
                <div
                  key={`charge-${animTriggerToken}`}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
                >
                  <div
                    className="w-16 h-16 rounded-full border-2 animate-ping"
                    style={{
                      borderColor: colors.color,
                      boxShadow: `0 0 22px ${colors.color}`,
                    }}
                  />
                </div>
              )}

              {/* Materializing Card keyed cleanly on animTriggerToken when summon fires */}
              {cardVisible && (
                <div
                  key={`card-${animTriggerToken}`}
                  className="relative z-20 inline-flex animate-summon-materialize"
                >
                  <BattleCardTile
                    card={card}
                    cachedArtMap={cachedArtMap}
                    variant="board"
                    cardScale={0.92}
                    currentHealth={card.health}
                    maxHealth={card.health}
                    ariaLabel={`Summon preview card ${card.name}`}
                  />
                </div>
              )}

              {/* Circular Summon Portal, Rising Vertical Beams, Shockwave & Sparks erupting with card arrival */}
              {cardVisible && (
                <div
                  key={`portal-erupt-${animTriggerToken}`}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-1/2 z-30"
                  style={{
                    width: summonFx.w * 2.15,
                    height: summonFx.h * 1.4,
                    transform: 'translate(-50%, -50%)',
                  }}
                >
                  {/* Ground portal glow */}
                  <div
                    className="absolute inset-0 rounded-full"
                    style={{
                      background: `radial-gradient(circle at center, ${summonFx.secondary}55 0%, ${summonFx.color}28 42%, transparent 72%)`,
                    }}
                  />

                  {/* Five rising vertical beams matching battlefield summon screenshots */}
                  {[0, 1, 2, 3, 4].map((i) => (
                    <span
                      key={`beam-${i}`}
                      className="summon-beam absolute rounded-full"
                      style={{
                        left: `${20 + i * 15}%`,
                        bottom: '16%',
                        width: 4,
                        height: summonFx.h * 1.35,
                        background: `linear-gradient(to top, ${summonFx.color}00, ${summonFx.color}, ${summonFx.secondary})`,
                        boxShadow: `0 0 14px ${summonFx.color}`,
                        animationDelay: `${i * 40}ms`,
                      }}
                    />
                  ))}

                  {/* Crisp glowing circular portal ring framing the card */}
                  <div
                    className="summon-circle-ring absolute left-1/2 top-1/2 rounded-full border-2"
                    style={{
                      width: summonFx.w * 1.65,
                      height: summonFx.w * 1.65,
                      marginLeft: -summonFx.w * 0.825,
                      marginTop: -summonFx.w * 0.825,
                      borderColor: summonFx.secondary,
                      boxShadow: `0 0 28px ${summonFx.color}, inset 0 0 24px ${summonFx.color}`,
                    }}
                  >
                    <div
                      className="summon-portal-spin absolute inset-2 rounded-full border border-dashed"
                      style={{ borderColor: summonFx.secondary }}
                    />
                  </div>

                  {/* Perspective ground shockwave */}
                  <div
                    className="summon-shockwave absolute left-1/2 top-1/2 rounded-full border-2"
                    style={{
                      width: summonFx.w * 1.6,
                      height: summonFx.w * 1.6,
                      marginLeft: -summonFx.w * 0.8,
                      marginTop: -summonFx.w * 0.8,
                      borderColor: summonFx.secondary,
                      boxShadow: `0 0 20px ${summonFx.color}`,
                    }}
                  />

                  {/* Elemental sparks */}
                  {Array.from({ length: 12 }).map((_, i) => {
                    const ang = (i / 12) * Math.PI * 2;
                    return (
                      <span
                        key={`spark-${i}`}
                        className="summon-spark absolute left-1/2 top-1/2 h-1.5 w-1.5 rounded-full"
                        style={
                          {
                            background: summonFx.secondary,
                            boxShadow: `0 0 10px ${summonFx.color}`,
                            '--sx': `${Math.cos(ang) * summonFx.w * 0.92}px`,
                            '--sy': `${Math.sin(ang) * summonFx.w * 0.65 - 24}px`,
                            '--delay': `${i * 20}ms`,
                            '--dur': `${620 + (i % 3) * 100}ms`,
                          } as React.CSSProperties
                        }
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right empty slot */}
            <div className="w-[88px] h-[120px] sm:w-[100px] sm:h-[134px] rounded-xl border border-[#7c613d]/60 bg-[#120e0a]/65 flex items-center justify-center opacity-80">
              <span className="w-8 h-8 rounded-full border border-[#7c613d]/50 flex items-center justify-center">
                <span className="w-2.5 h-2.5 rotate-45 bg-[#7c613d]/55" />
              </span>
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
