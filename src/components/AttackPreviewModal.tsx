import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Sparkles, Sword, X } from 'lucide-react';
import type { AttackArtId, CardData } from '../types/game';
import { BattleCardTile } from './BattleCardTile';
import { BattleVfxCanvas, type BattleVfxHandle } from './BattleVfxCanvas';
import { attackArtSpec, computePreviewHitDamage } from '../game/attackVisuals';
import { BUNDLED_ART_URLS } from '../data/artRegistry';
import { soundEngine } from '../audio/soundEngine';

interface AttackPreviewModalProps {
  attackerCard: CardData;
  enemyCards: CardData[];
  attackArtId: AttackArtId;
  attackModeLabel?: string | null;
  cachedArtMap: Record<string, string>;
  onClose: () => void;
}

export const AttackPreviewModal: React.FC<AttackPreviewModalProps> = ({
  attackerCard,
  enemyCards,
  attackArtId,
  attackModeLabel,
  cachedArtMap,
  onClose,
}) => {
  const defaultEnemy = useMemo(() => {
    return (
      enemyCards.find((c) => c.id === 'card-abyssal-titan' && c.id !== attackerCard.id) ||
      enemyCards.find((c) => c.id !== attackerCard.id) ||
      attackerCard
    );
  }, [enemyCards, attackerCard]);

  const [enemyHp, setEnemyHp] = useState(defaultEnemy.health);
  const [isAttacking, setIsAttacking] = useState(false);
  const [isEnemyHit, setIsEnemyHit] = useState(false);
  const [arenaShake, setArenaShake] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const attackerSlotRef = useRef<HTMLDivElement | null>(null);
  const enemySlotRef = useRef<HTMLDivElement | null>(null);
  const vfxRef = useRef<BattleVfxHandle | null>(null);
  const timersRef = useRef<number[]>([]);

  const spec = useMemo(
    () => attackArtSpec(attackArtId, attackerCard.element),
    [attackArtId, attackerCard.element]
  );

  const previewDamage = useMemo(
    () => computePreviewHitDamage(attackerCard, defaultEnemy, spec.isCrit),
    [attackerCard, defaultEnemy, spec.isCrit]
  );

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const playAttackSequence = useCallback(() => {
    clearTimers();
    setEnemyHp(defaultEnemy.health);
    setIsAttacking(false);
    setIsEnemyHit(false);
    setArenaShake(false);

    const schedule = (fn: () => void, ms: number) => {
      const id = window.setTimeout(fn, ms);
      timersRef.current.push(id);
    };

    const fireStrike = () => {
      const stageEl = stageRef.current;
      const fromEl = attackerSlotRef.current;
      const toEl = enemySlotRef.current;
      if (!stageEl || !fromEl || !toEl || !vfxRef.current) return;

      const stageRect = stageEl.getBoundingClientRect();
      const fromRect = fromEl.getBoundingClientRect();
      const toRect = toEl.getBoundingClientRect();

      const fromX = fromRect.left - stageRect.left + fromRect.width * 0.5;
      const fromY = fromRect.top - stageRect.top + fromRect.height * 0.5;
      const toX = toRect.left - stageRect.left + toRect.width * 0.5;
      const toY = toRect.top - stageRect.top + toRect.height * 0.5;

      soundEngine.playAbility(spec.vfxType, spec.isCrit);
      setIsAttacking(true);
      schedule(() => setIsAttacking(false), 360);

      vfxRef.current.spawnShockwave(fromX, fromY, spec.beamColor);
      vfxRef.current.triggerBeam({
        fromX,
        fromY,
        toX,
        toY,
        beamColor: spec.beamColor,
        beamSecondary: spec.beamSecondary,
        vfxType: spec.vfxType,
        damageText: `-${previewDamage}`,
        isCrit: spec.isCrit,
        spawnSkulls: spec.spawnSkulls,
      });

      const impactDelay = spec.vfxType === 'lightning' ? 90 : 280;
      schedule(() => {
        setIsEnemyHit(true);
        setArenaShake(true);
        setEnemyHp(Math.max(0, defaultEnemy.health - previewDamage));
        schedule(() => setIsEnemyHit(false), 320);
        schedule(() => setArenaShake(false), 280);
      }, impactDelay);
    };

    schedule(fireStrike, 220);
  }, [clearTimers, defaultEnemy.health, previewDamage, spec]);

  // Play immediately on mount and loop gently every 2.5s so the battle scene keeps demonstrating the art
  useEffect(() => {
    playAttackSequence();
    const interval = window.setInterval(() => {
      playAttackSequence();
    }, 2500);
    return () => {
      window.clearInterval(interval);
      clearTimers();
    };
  }, [playAttackSequence, clearTimers]);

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
      aria-label={`Attack battle preview: ${spec.label}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-[540px] fantasy-panel rounded-xl p-4 sm:p-5 text-[#f3ead8] shadow-[0_24px_70px_rgba(0,0,0,0.95)] border border-[#7c613d]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Sword className="w-4 h-4 text-amber-400" />
              <h3 className="font-display text-sm sm:text-base font-bold tracking-wider text-[#f5cf87]">
                BATTLE ATTACK PREVIEW
              </h3>
              {attackModeLabel && (
                <span className="px-2 py-0.5 rounded bg-amber-400/15 border border-amber-400/40 font-display text-[10px] font-bold tracking-wider text-amber-200">
                  {attackModeLabel}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#cbb89a] mt-0.5">
              <strong className="text-amber-200">{attackerCard.name}</strong> attacks{' '}
              <strong className="text-rose-200">{defaultEnemy.name}</strong> using{' '}
              <span
                className="font-display font-bold tracking-wider"
                style={{ color: spec.beamColor }}
              >
                {spec.label}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close attack preview"
            className="w-7 h-7 rounded bg-[#99382f] hover:bg-[#b54238] text-white flex items-center justify-center font-bold cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mini Battlefield Stage */}
        <div
          ref={stageRef}
          data-testid="attack-preview-stage"
          className={`relative w-full h-[380px] sm:h-[410px] rounded-xl overflow-hidden border border-[#6a5233] bg-[#0b090d] shadow-inner select-none ${
            arenaShake ? 'animate-arena-shake' : ''
          }`}
        >
          {/* Arena backdrop */}
          <img
            src={arenaBg}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-70 scale-105"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-black/55 via-[#0d0a12]/35 to-black/75"
          />

          {/* Battlefield Horizontal Divider */}
          <div
            aria-hidden="true"
            className="absolute inset-x-6 top-1/2 -translate-y-1/2 h-[1px] bg-gradient-to-r from-transparent via-[#a98650]/70 to-transparent"
          />
          <div
            aria-hidden="true"
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full border border-[#a98650]/75 bg-[#120e0a]/90 flex items-center justify-center shadow-[0_0_16px_rgba(0,0,0,0.9)]"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300/80" />
          </div>

          {/* Battle Grid Scene (matches enemy top-right & player bottom-left diagonal arc) */}
          <div className="relative z-10 h-full grid grid-rows-2 px-5 sm:px-8 py-4">
            {/* Enemy Row */}
            <div className="grid grid-cols-3 items-center justify-items-center gap-3">
              {/* Empty decorative slot */}
              <div className="w-[82px] h-[112px] sm:w-[92px] sm:h-[126px] rounded-xl border border-[#7c613d]/55 bg-[#120e0a]/55 flex items-center justify-center opacity-70">
                <span className="w-7 h-7 rounded-full border border-[#7c613d]/45 flex items-center justify-center">
                  <span className="w-2 h-2 rotate-45 bg-[#7c613d]/50" />
                </span>
              </div>
              <div className="w-[82px] h-[112px] sm:w-[92px] sm:h-[126px] rounded-xl border border-[#7c613d]/55 bg-[#120e0a]/55 flex items-center justify-center opacity-70">
                <span className="w-7 h-7 rounded-full border border-[#7c613d]/45 flex items-center justify-center">
                  <span className="w-2 h-2 rotate-45 bg-[#7c613d]/50" />
                </span>
              </div>
              {/* Enemy Target Slot */}
              <div ref={enemySlotRef} className="relative flex flex-col items-center">
                <BattleCardTile
                  card={defaultEnemy}
                  cachedArtMap={cachedArtMap}
                  variant="board"
                  ownerSide="enemy"
                  cardScale={0.86}
                  currentHealth={enemyHp}
                  maxHealth={defaultEnemy.health}
                  animState={isEnemyHit ? 'hit' : 'idle'}
                  isValidTarget
                  targetColor="red"
                  ariaLabel={`Target enemy ${defaultEnemy.name}`}
                />
              </div>
            </div>

            {/* Player Row */}
            <div className="grid grid-cols-3 items-center justify-items-center gap-3">
              {/* Player Attacker Slot */}
              <div ref={attackerSlotRef} className="relative flex flex-col items-center">
                <BattleCardTile
                  card={attackerCard}
                  cachedArtMap={cachedArtMap}
                  variant="board"
                  ownerSide="player"
                  cardScale={0.86}
                  currentHealth={attackerCard.health}
                  maxHealth={attackerCard.health}
                  animState={isAttacking ? 'lunge-up' : 'idle'}
                  ariaLabel={`Attacking unit ${attackerCard.name}`}
                />
              </div>
              <div className="w-[82px] h-[112px] sm:w-[92px] sm:h-[126px] rounded-xl border border-[#7c613d]/55 bg-[#120e0a]/55 flex items-center justify-center opacity-70">
                <span className="w-7 h-7 rounded-full border border-[#7c613d]/45 flex items-center justify-center">
                  <span className="w-2 h-2 rotate-45 bg-[#7c613d]/50" />
                </span>
              </div>
              <div className="w-[82px] h-[112px] sm:w-[92px] sm:h-[126px] rounded-xl border border-[#7c613d]/55 bg-[#120e0a]/55 flex items-center justify-center opacity-70">
                <span className="w-7 h-7 rounded-full border border-[#7c613d]/45 flex items-center justify-center">
                  <span className="w-2 h-2 rotate-45 bg-[#7c613d]/50" />
                </span>
              </div>
            </div>
          </div>

          {/* Scoped Battle VFX Canvas */}
          <BattleVfxCanvas ref={vfxRef} contained />
        </div>

        {/* Footer Controls */}
        <div className="flex items-center justify-between gap-3 mt-3">
          <span className="text-[11px] text-[#b5a58d]">
            Style:{' '}
            <strong className="text-amber-200">
              {spec.vfxType === 'lightning'
                ? 'Lightning Bolt'
                : spec.vfxType === 'void'
                ? 'Void Rift'
                : spec.vfxType === 'slash'
                ? 'Crescent Slash'
                : spec.vfxType === 'blood'
                ? 'Crimson Slash'
                : spec.vfxType === 'skull'
                ? 'Skull Hex'
                : spec.vfxType === 'flame'
                ? 'Flame Orb'
                : spec.vfxType === 'poison'
                ? 'Venom Arc'
                : spec.vfxType === 'shield'
                ? 'Ward Pulse'
                : 'Arc Beam'}
            </strong>{' '}
            · Preview DMG: <strong className="text-rose-300">-{previewDamage}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                playAttackSequence();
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
