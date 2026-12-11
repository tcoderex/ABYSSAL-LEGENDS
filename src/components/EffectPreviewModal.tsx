import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Sparkles, X } from 'lucide-react';
import type { CardData, EffectModeId, VisualArtId } from '../types/game';
import { BattleCardTile } from './BattleCardTile';
import { BattleVfxCanvas, type BattleVfxHandle } from './BattleVfxCanvas';
import { effectAuraForMode, effectDurationForMode, visualArtOptionsFor } from '../game/effectVisuals';
import { EffectAuraOverlay } from './EffectAuraOverlay';
import { BUNDLED_ART_URLS } from '../data/artRegistry';
import { soundEngine } from '../audio/soundEngine';

interface EffectPreviewModalProps {
  card: CardData;
  modeId: EffectModeId;
  /** Optional unsaved visual art selection from Forge Step 3 so preview always reflects live edits. */
  visualArtId?: VisualArtId;
  /** Optional unsaved duration from Forge Step 4. */
  durationMs?: number | null;
  cachedArtMap: Record<string, string>;
  onClose: () => void;
}

export const EffectPreviewModal: React.FC<EffectPreviewModalProps> = ({
  card,
  modeId,
  visualArtId,
  durationMs,
  cachedArtMap,
  onClose,
}) => {
  const [animTriggerToken, setAnimTriggerToken] = useState(0);
  const [arenaShake, setArenaShake] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const slotRef = useRef<HTMLDivElement | null>(null);
  const vfxRef = useRef<BattleVfxHandle | null>(null);
  const timersRef = useRef<number[]>([]);

  const modeOptions = visualArtOptionsFor(modeId);
  const savedArt =
    card.effectArtByMode?.[modeId] ??
    (card.effectTrigger?.mode === modeId ? card.effectTrigger.visualArt : 'none');
  const currentArt: VisualArtId = visualArtId ?? savedArt ?? 'none';
  const option =
    modeOptions.find((o) => o.id === currentArt) ||
    modeOptions.find((o) => o.id === 'none') ||
    modeOptions[0];
  const aura = option?.aura
    ? { ...option.aura, art: option.gradient }
    : visualArtId === undefined
    ? effectAuraForMode(card, modeId)
    : null;
  const effectiveDuration =
    durationMs !== undefined ? durationMs : effectDurationForMode(card, modeId);
  const durationLabel =
    effectiveDuration === null ? '∞ INFINITE' : `${Math.max(1, Math.round(effectiveDuration / 1000))}s`;

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const playEffectAnimation = useCallback(() => {
    clearTimers();
    setAnimTriggerToken((t) => t + 1);
    setArenaShake(false);

    const schedule = (fn: () => void, ms: number) => {
      const id = window.setTimeout(fn, ms);
      timersRef.current.push(id);
    };

    const triggerVfx = () => {
      const stageEl = stageRef.current;
      const slotEl = slotRef.current;
      if (!stageEl || !slotEl || !vfxRef.current) return;

      const stageRect = stageEl.getBoundingClientRect();
      const slotRect = slotEl.getBoundingClientRect();
      const cx = slotRect.left - stageRect.left + slotRect.width * 0.5;
      const cy = slotRect.top - stageRect.top + slotRect.height * 0.5;

      const color =
        modeId === 'heal'
          ? '#38bdf8'
          : modeId === 'shield'
          ? '#60a5fa'
          : modeId === 'lightning'
          ? '#facc15'
          : modeId === 'curse'
          ? '#c084fc'
          : '#f97316';

      const secondary =
        modeId === 'heal'
          ? '#86efac'
          : modeId === 'shield'
          ? '#e0f2fe'
          : modeId === 'lightning'
          ? '#fef9c3'
          : modeId === 'curse'
          ? '#f3e8ff'
          : '#fde047';

      const vfxType =
        modeId === 'heal'
          ? 'shield'
          : modeId === 'shield'
          ? 'shield'
          : modeId === 'lightning'
          ? 'lightning'
          : modeId === 'curse'
          ? 'skull'
          : 'flame';

      soundEngine.playAbility(vfxType, false);
      vfxRef.current.spawnShockwave(cx, cy, color);
      vfxRef.current.triggerChargeUp({ x: cx, y: cy, color, secondary });

      if (modeId === 'curse') {
        vfxRef.current.triggerBeam({
          fromX: cx,
          fromY: cy - 46,
          toX: cx,
          toY: cy,
          beamColor: color,
          beamSecondary: secondary,
          vfxType: 'skull',
          spawnSkulls: true,
          damageText: 'HEX -25% ATK',
        });
      } else if (modeId === 'heal') {
        vfxRef.current.spawnSummonPuff(cx, cy, '#38bdf8', '#86efac');
        vfxRef.current.spawnFloatingText(cx, cy - 32, '+180 HEAL', '#4ade80', false);
      } else if (modeId === 'shield') {
        vfxRef.current.spawnSummonPuff(cx, cy, '#60a5fa', '#e0f2fe');
        vfxRef.current.spawnFloatingText(cx, cy - 32, '+180 SHIELD', '#7dd3fc', false);
      } else if (modeId === 'lightning') {
        vfxRef.current.triggerBeam({
          fromX: cx,
          fromY: cy - 90,
          toX: cx,
          toY: cy,
          beamColor: color,
          beamSecondary: secondary,
          vfxType: 'lightning',
          damageText: '110 SHOCK',
          isCrit: true,
        });
      } else {
        vfxRef.current.triggerBeam({
          fromX: cx,
          fromY: cy - 80,
          toX: cx,
          toY: cy,
          beamColor: color,
          beamSecondary: secondary,
          vfxType: 'flame',
          damageText: 'BURN 45',
        });
      }

      setArenaShake(true);
      schedule(() => setArenaShake(false), 300);
    };

    schedule(triggerVfx, 200);
  }, [clearTimers, modeId]);

  useEffect(() => {
    playEffectAnimation();
    const interval = window.setInterval(() => {
      playEffectAnimation();
    }, 2800);
    return () => {
      window.clearInterval(interval);
      clearTimers();
    };
  }, [playEffectAnimation, clearTimers]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const arenaBg = cachedArtMap['bg-arena'] || BUNDLED_ART_URLS.arenaBg;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-label={`Effect preview: ${option?.label ?? modeId}`}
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
                EFFECT TRIGGER PREVIEW
              </h3>
              <span className="px-2 py-0.5 rounded bg-amber-400/15 border border-amber-400/40 font-display text-[10px] font-bold tracking-wider text-amber-200 uppercase">
                {modeId} MODE
              </span>
            </div>
            <p className="text-[11px] text-[#cbb89a] mt-0.5">
              <strong className="text-amber-200">{card.name}</strong> wearing{' '}
              <strong className="text-amber-300">{option?.label ?? 'NO VISUAL ARTWORK'}</strong> ·{' '}
              {durationLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close effect preview"
            className="w-7 h-7 rounded bg-[#99382f] hover:bg-[#b54238] text-white flex items-center justify-center font-bold cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mini Stage */}
        <div
          ref={stageRef}
          data-testid="effect-preview-stage"
          className={`relative w-full h-[360px] sm:h-[390px] rounded-xl overflow-hidden border border-[#6a5233] bg-[#0b090d] shadow-inner select-none flex items-center justify-center ${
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
            className="absolute inset-0 bg-gradient-to-b from-black/50 via-[#0d0a12]/30 to-black/70"
          />

          {/* Centered card slot */}
          <div ref={slotRef} className="relative z-10 flex items-center justify-center">
            <div className="relative inline-flex">
              <BattleCardTile
                card={card}
                cachedArtMap={cachedArtMap}
                variant="board"
                cardScale={0.96}
                currentHealth={card.health}
                maxHealth={card.health}
                ariaLabel={`Preview card ${card.name}`}
              />
              {aura && (
                <EffectAuraOverlay
                  key={`${modeId}-${currentArt}-${animTriggerToken}`}
                  aura={aura}
                  variant="board"
                />
              )}
            </div>
          </div>

          <BattleVfxCanvas ref={vfxRef} contained />
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 mt-3">
          <span className="text-[11px] text-[#b5a58d]">
            Visual Art: <strong className="text-amber-200">{option?.label ?? 'NO VISUAL ARTWORK'}</strong> ·{' '}
            <span className="text-amber-300/90">{durationLabel}</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                playEffectAnimation();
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
