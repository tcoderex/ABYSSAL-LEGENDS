import React, { useRef, useState } from 'react';
import { Heart, Skull, Sword } from 'lucide-react';
import type { CardData, ElementType, RarityTier } from '../types/game';
import { FantasyArt } from './FantasyArt';
import { ElementEmblem, RarityGemIcon } from './PowerSocketIcon';
import { soundEngine } from '../audio/soundEngine';

const RARITY_FRAME: Record<RarityTier, { border: string; glow: string; labelColor: string }> = {
  COMMON: { border: '#78716c', glow: 'rgba(148,163,184,0.25)', labelColor: '#cbd5e1' },
  UNCOMMON: { border: '#34d399', glow: 'rgba(52,211,153,0.38)', labelColor: '#6ee7b7' },
  RARE: { border: '#60a5fa', glow: 'rgba(96,165,250,0.46)', labelColor: '#93c5fd' },
  EPIC: { border: '#c084fc', glow: 'rgba(192,132,252,0.52)', labelColor: '#d8b4fe' },
  LEGENDARY: { border: '#f5b942', glow: 'rgba(245,185,66,0.62)', labelColor: '#fde68a' },
};

const ELEMENT_AURA: Record<ElementType, string> = {
  FIRE: 'rgba(249, 115, 22, 0.32)',
  'POISON / DARK': 'rgba(16, 185, 129, 0.28)',
  DARK: 'rgba(168, 85, 247, 0.30)',
  LIGHT: 'rgba(250, 204, 21, 0.30)',
  LIGHTNING: 'rgba(56, 189, 248, 0.32)',
  FROST: 'rgba(103, 232, 249, 0.30)',
  EARTH: 'rgba(217, 119, 6, 0.26)',
};

// Responsive proportions from Phone (390px) -> Laptop (1024-1280px) -> Widescreen Desktop (1440px+)
export const MONSTER_SLOT_SIZE =
  'w-[66px] h-[98px] sm:w-[clamp(74px,7.5vw,112px)] sm:h-[clamp(104px,16.4vh,156px)]';
export const HERO_SLOT_SIZE =
  'w-[96px] h-[116px] sm:w-[clamp(106px,11vw,164px)] sm:h-[clamp(124px,19.8vh,184px)]';
export const HAND_CARD_SIZE =
  'w-[80px] h-[112px] sm:w-[clamp(88px,8.3vw,124px)] sm:h-[clamp(118px,17.8vh,166px)]';

interface BattleCardTileProps {
  card: CardData;
  cachedArtMap?: Record<string, string>;
  variant: 'board' | 'hero' | 'hand';
  ownerSide?: 'player' | 'enemy';
  currentHealth?: number;
  maxHealth?: number;
  attackOverride?: number;
  isCommander?: boolean;
  isSelected?: boolean;
  isValidTarget?: boolean;
  isSpent?: boolean;
  animState?: 'idle' | 'hit' | 'lunge-up' | 'lunge-down';
  effectOpen?: boolean;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
  onToggleEffect?: () => void;
  onClick?: () => void;
  onDoubleClick?: () => void;
  onMouseDown?: () => void;
  onHoverStart?: (anchorEl: HTMLElement) => void;
  onHoverEnd?: () => void;
  tileRef?: (el: HTMLElement | null) => void;
  ariaLabel?: string;
}

export const BattleCardTile: React.FC<BattleCardTileProps> = ({
  card,
  cachedArtMap,
  variant,
  ownerSide = 'player',
  currentHealth,
  maxHealth,
  attackOverride,
  isCommander = false,
  isSelected = false,
  isValidTarget = false,
  isSpent = false,
  animState = 'idle',
  effectOpen = false,
  draggable = false,
  onDragStart,
  onDragEnd,
  onToggleEffect,
  onClick,
  onDoubleClick,
  onMouseDown,
  onHoverStart,
  onHoverEnd,
  tileRef,
  ariaLabel,
}) => {
  const localRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, sx: 50, sy: 50, active: false });

  const rStyle = RARITY_FRAME[card.rarity];
  const elemGlow = ELEMENT_AURA[card.element] || rStyle.glow;
  const displayHp = currentHealth ?? card.health;
  const displayMaxHp = maxHealth ?? card.health;
  const displayAtk = attackOverride ?? card.attack;
  const isDamaged = displayHp < displayMaxHp;
  const isCritical = displayHp > 0 && displayHp <= displayMaxHp * 0.35;

  const isHero = variant === 'hero';
  const isSummonedMonster = variant === 'board';
  const isOnField = isHero || isSummonedMonster;
  const hasFoil = card.rarity === 'LEGENDARY' || card.rarity === 'EPIC' || card.rarity === 'RARE';

  const commanderColor = ownerSide === 'enemy' ? '#f97316' : '#f5b942';
  const commanderGlow =
    ownerSide === 'enemy' ? 'rgba(249,115,22,0.78)' : 'rgba(245,185,66,0.78)';

  const borderCol = isSelected
    ? '#fde047'
    : isValidTarget
    ? '#fb7185'
    : isCommander || isHero
    ? commanderColor
    : rStyle.border;

  const animClass =
    animState === 'hit'
      ? 'animate-card-hit'
      : animState === 'lunge-up'
      ? 'animate-lunge-up'
      : animState === 'lunge-down'
      ? 'animate-lunge-down'
      : '';

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setTilt({
      rx: (0.5 - py) * 14,
      ry: (px - 0.5) * 15,
      sx: px * 100,
      sy: py * 100,
      active: true,
    });
  };

  const resetTilt = () => {
    setTilt({ rx: 0, ry: 0, sx: 50, sy: 50, active: false });
  };

  const tiltScale = isSelected
    ? 1.07
    : isOnField
    ? tilt.active
      ? 1.12
      : 1
    : tilt.active
    ? 1.05
    : 1;

  const card3DTransform = tilt.active
    ? `perspective(820px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateZ(8px) scale(${tiltScale})`
    : 'perspective(820px) rotateX(0deg) rotateY(0deg)';

  const triggerCardClick = () => {
    soundEngine.playClick();
    onClick?.();
  };

  // Distinct 3D Summoned Monster Crest Shape in Slots 1-4 & 6-9
  if (isSummonedMonster) {
    return (
      <div
        ref={(el) => {
          localRef.current = el;
          tileRef?.(el);
        }}
        onMouseDown={onMouseDown}
        onMouseMove={handleMouseMove}
        onMouseEnter={() => {
          if (localRef.current) onHoverStart?.(localRef.current);
        }}
        onMouseLeave={() => {
          resetTilt();
          onHoverEnd?.();
        }}
        className={`group/field relative ${MONSTER_SLOT_SIZE} animate-summon-puff select-none transition-transform duration-150 ease-out ${animClass} ${
          isSelected
            ? 'scale-[1.08] -translate-y-1.5 z-30'
            : 'hover:-translate-y-1.5 hover:z-40'
        } ${isSpent ? 'opacity-80 saturate-[0.78]' : ''}`}
      >
        <div
          className="relative w-full h-full rounded-t-[24px] sm:rounded-t-[26px] rounded-b-[11px] p-[3px] transition-transform duration-150 ease-out"
          style={{
            transform: card3DTransform,
            background: 'linear-gradient(165deg, #645038 0%, #241d17 50%, #443524 100%)',
            border: `2px solid ${borderCol}`,
            boxShadow: isSelected
              ? '0 0 24px rgba(253,224,71,0.88), 0 12px 26px rgba(0,0,0,0.92)'
              : isValidTarget
              ? '0 0 24px rgba(251,113,133,0.85), 0 12px 24px rgba(0,0,0,0.92)'
              : `0 0 16px ${rStyle.glow}, 0 0 22px ${elemGlow}, 0 10px 22px rgba(0,0,0,0.88)`,
          }}
        >
          {/* Specular Parallax 3D Sheen */}
          {tilt.active && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-t-[22px] rounded-b-[9px] z-30"
              style={{
                background: `radial-gradient(circle at ${tilt.sx}% ${tilt.sy}%, rgba(255,244,214,0.24) 0%, transparent 62%)`,
              }}
            />
          )}

          {/* Subtle Side Bronze Diamond Rivets */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-[4.5px] top-[54%] -translate-y-1/2 w-2 h-2 rotate-45 border border-amber-200/80 z-20"
            style={{ background: rStyle.border }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-[4.5px] top-[54%] -translate-y-1/2 w-2 h-2 rotate-45 border border-amber-200/80 z-20"
            style={{ background: rStyle.border }}
          />

          <div className="relative w-full h-full rounded-t-[19px] sm:rounded-t-[21px] rounded-b-[8px] overflow-hidden bg-[#100e13] border border-[#6a5337] flex flex-col">
            {/* Full-Arch Interactive Creature Portrait Button */}
            <button
              type="button"
              onClick={triggerCardClick}
              aria-label={ariaLabel || `${card.name} (${displayAtk} Attack, ${displayHp} Health)`}
              className="relative flex-1 w-full overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              <FantasyArt
                artKey={card.artKey}
                customArtUrl={card.customArtUrl}
                cachedArtMap={cachedArtMap}
                alt={card.name}
                className={!isSpent ? 'animate-card-breathe' : ''}
              />
              <div
                className="pointer-events-none absolute inset-0 shadow-[inset_0_0_18px_rgba(0,0,0,0.8)]"
                style={{
                  background:
                    'linear-gradient(to bottom, rgba(10,8,12,0.42) 0%, transparent 30%, transparent 64%, rgba(10,8,12,0.88) 100%)',
                }}
              />

              {hasFoil && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-6 animate-foil-glint z-10"
                  style={{
                    background:
                      'linear-gradient(105deg, transparent 36%, rgba(255,235,175,0.16) 50%, transparent 64%)',
                  }}
                />
              )}

              {card.element === 'FIRE' && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-10 overflow-hidden z-10"
                >
                  {[24, 56, 78].map((leftPct, i) => (
                    <span
                      key={leftPct}
                      className="animate-ember-rise absolute bottom-0 w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_#fb923c]"
                      style={{ left: `${leftPct}%`, animationDelay: `${i * 0.45}s` }}
                    />
                  ))}
                </div>
              )}

              {animState === 'hit' && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 animate-hit-flash bg-gradient-to-b from-white/75 via-rose-500/65 to-red-700/75 z-20"
                />
              )}

              {/* Semi-Transparent CARD EFFECT OVERLAY */}
              {effectOpen && (
                <div
                  className="absolute inset-1 rounded-t-[15px] rounded-b-[6px] px-1.5 py-1.5 z-20 border border-amber-400/80 flex flex-col justify-center text-center shadow-[0_6px_16px_rgba(0,0,0,0.92)]"
                  style={{ background: 'rgba(15, 12, 18, 0.92)' }}
                >
                  <div
                    className="font-display font-bold text-[8px] leading-tight mb-0.5 truncate"
                    style={{ color: rStyle.labelColor }}
                  >
                    {card.name}
                  </div>
                  <p className="text-[7px] sm:text-[7.5px] text-[#f5efe2] leading-snug line-clamp-4">
                    {card.effectText}
                  </p>
                </div>
              )}
            </button>

            {/* Non-Overlapping Inline Bottom Stat Bar: ATTACK | RARITY GEM | HEALTH */}
            <div
              onClick={triggerCardClick}
              className="relative flex items-center justify-between gap-0.5 px-0.5 lg:px-1 py-0.5 sm:py-1 bg-gradient-to-b from-[#2f251e] to-[#15110d] border-t border-[#755a38] shrink-0 cursor-pointer"
            >
              <span className="font-display font-bold text-sky-200 tabular-nums tracking-tighter text-[8px] sm:text-[9px] lg:text-[10px] leading-none whitespace-nowrap shrink-0">
                {displayAtk}
              </span>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  soundEngine.playCardOverlay();
                  onToggleEffect?.();
                }}
                aria-expanded={effectOpen}
                aria-label={`Toggle ${card.name} ${card.rarity} effect overlay`}
                title="Click to toggle Card Effect Overlay"
                className="shrink-0 w-3.5 sm:w-4 lg:w-5 h-3.5 sm:h-4 flex items-center justify-center rounded border border-amber-400/75 bg-gradient-to-b from-[#3d2e22] to-[#1e1712] hover:border-amber-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 shadow"
              >
                <div className="scale-[0.34] sm:scale-[0.40] lg:scale-[0.48] origin-center">
                  <RarityGemIcon rarity={card.rarity} />
                </div>
              </button>

              <span
                className={`font-display font-bold tabular-nums tracking-tighter text-[8px] sm:text-[9px] lg:text-[10px] leading-none whitespace-nowrap shrink-0 ${
                  isCritical ? 'text-red-400' : isDamaged ? 'text-amber-300' : 'text-rose-200'
                }`}
              >
                {displayHp}
              </span>
            </div>
          </div>

          {/* Top-Left Blue POWER Orb */}
          <div
            className="pointer-events-none absolute -top-1.5 -left-1.5 w-5.5 h-5.5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center border border-amber-300 shadow-[0_0_10px_rgba(59,130,246,0.95)] z-20"
            style={{
              background:
                'radial-gradient(circle at 35% 30%, #60a5fa 0%, #1d4ed8 58%, #0f172a 100%)',
            }}
          >
            <span className="font-display font-extrabold text-[8.5px] sm:text-[9.5px] text-white tabular-nums leading-none">
              {card.power}
            </span>
          </div>

          {/* Top-Right Element Emblem Medallion */}
          <div className="pointer-events-none absolute -top-1.5 -right-1.5 w-5 h-5 sm:w-5.5 sm:h-5.5 rounded-full bg-[#1a1513] border border-amber-400/85 flex items-center justify-center shadow z-20">
            <ElementEmblem element={card.element} className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
          </div>
        </div>

        {/* Compact Field Hover Nameplate */}
        <div
          className={`pointer-events-none opacity-0 group-hover/field:opacity-100 transition-opacity duration-150 absolute left-1/2 -translate-x-1/2 ${
            ownerSide === 'enemy' ? '-bottom-5' : '-top-5'
          } z-50 px-2 py-0.5 rounded bg-[#14100d]/95 border border-amber-400/75 shadow-lg whitespace-nowrap`}
        >
          <span className="font-display text-[8.5px] font-bold tracking-wide text-[#f8e7c2]">
            {card.name} · {card.element}
          </span>
        </div>
      </div>
    );
  }

  // 3D Hero Centerpiece (Slot 5) & Fanned Hand Cards
  const sizeClass = isHero ? HERO_SLOT_SIZE : HAND_CARD_SIZE;

  return (
    <div
      ref={(el) => {
        localRef.current = el;
        tileRef?.(el);
      }}
      draggable={draggable}
      onDragStart={(e) => {
        resetTilt();
        onDragStart?.(e);
      }}
      onDragEnd={onDragEnd}
      onMouseDown={onMouseDown}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => {
        if (localRef.current) onHoverStart?.(localRef.current);
      }}
      onMouseLeave={() => {
        resetTilt();
        onHoverEnd?.();
      }}
      className={`group/field relative ${sizeClass} rounded-[10px] p-[3.5px] select-none transition-transform duration-150 ease-out ${animClass} ${
        isSelected
          ? '-translate-y-2 z-30'
          : isOnField
          ? 'hover:-translate-y-1 hover:z-40'
          : 'hover:z-30'
      } ${isSpent && isHero ? 'opacity-80 saturate-[0.78]' : ''} ${
        draggable ? 'cursor-grab active:cursor-grabbing' : ''
      }`}
      style={{
        transform: card3DTransform,
        background: 'linear-gradient(165deg, #5c4932 0%, #241d17 48%, #413322 100%)',
        border: `2px solid ${borderCol}`,
        boxShadow: isSelected
          ? '0 0 26px rgba(253,224,71,0.9), 0 14px 28px rgba(0,0,0,0.94)'
          : isValidTarget
          ? '0 0 24px rgba(251,113,133,0.85), 0 14px 26px rgba(0,0,0,0.92)'
          : isCommander || isHero
          ? `0 0 26px ${commanderGlow}, 0 0 32px ${elemGlow}, 0 14px 30px rgba(0,0,0,0.94)`
          : `0 0 15px ${rStyle.glow}, 0 10px 22px rgba(0,0,0,0.88)`,
      }}
    >
      {/* 3D Specular Parallax Glare */}
      {tilt.active && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[9px] z-30"
          style={{
            background: `radial-gradient(circle at ${tilt.sx}% ${tilt.sy}%, rgba(255,244,214,0.22) 0%, transparent 60%)`,
          }}
        />
      )}

      {/* Decorative Side Bronze Diamond Rivets matching GameCard */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-[5px] top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 border border-amber-200/80 z-20"
        style={{ background: rStyle.border }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-[5px] top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 border border-amber-200/80 z-20"
        style={{ background: rStyle.border }}
      />

      <div className="relative w-full h-full rounded-[7px] overflow-hidden bg-[#121014] border border-[#5b4831] flex flex-col">
        {/* Interactive Full-Bleed Monster Artwork Button */}
        <button
          type="button"
          onClick={triggerCardClick}
          onDoubleClick={onDoubleClick}
          aria-label={ariaLabel || `${card.name} (${displayAtk} Attack, ${displayHp} Health)`}
          className="relative flex-1 w-full bg-[#0b0d12] overflow-hidden text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          <FantasyArt
            artKey={card.artKey}
            customArtUrl={card.customArtUrl}
            cachedArtMap={cachedArtMap}
            alt={card.name}
            className={isHero && !isSpent ? 'animate-card-breathe' : ''}
          />
          <div
            className="pointer-events-none absolute inset-0 shadow-[inset_0_0_20px_rgba(0,0,0,0.8)]"
            style={{
              background:
                'linear-gradient(to bottom, rgba(10,11,15,0.92) 0%, rgba(10,11,15,0.68) 21%, rgba(14,11,14,0.06) 38%, rgba(14,11,14,0.08) 76%, rgba(12,10,12,0.85) 100%)',
            }}
          />

          {(hasFoil || isHero) && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-8 animate-foil-glint z-10"
              style={{
                background:
                  'linear-gradient(105deg, transparent 36%, rgba(255,235,175,0.16) 50%, transparent 64%)',
              }}
            />
          )}

          {card.element === 'FIRE' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-12 overflow-hidden z-10"
            >
              {[22, 52, 80].map((leftPct, i) => (
                <span
                  key={leftPct}
                  className="animate-ember-rise absolute bottom-0 w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_#fb923c]"
                  style={{ left: `${leftPct}%`, animationDelay: `${i * 0.42}s` }}
                />
              ))}
            </div>
          )}

          {/* Compact Floating Top Header Strip (clear pr clearance for top-right POWER orb) */}
          <div
            className={`absolute top-0 inset-x-0 flex items-center gap-1 ${
              isHero ? 'px-1.5 sm:px-2 py-1 sm:py-1.5 pr-7 sm:pr-8' : 'px-1 sm:px-1.5 py-1 pr-6.5 sm:pr-7'
            } z-10`}
          >
            <ElementEmblem
              element={card.element}
              className={isHero ? 'w-3 h-3 sm:w-4 sm:h-4' : 'hidden sm:block w-3.5 h-3.5'}
            />
            <div className="min-w-0 flex-1">
              <div
                className={`font-display font-bold text-[#f8eedb] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] leading-[1.06] ${
                  isHero
                    ? 'text-[8px] sm:text-[10px] line-clamp-2'
                    : 'text-[7px] sm:text-[8.5px] line-clamp-2'
                }`}
              >
                {card.name}
              </div>
              {isHero && (
                <div className="text-[6px] sm:text-[7px] font-semibold tracking-wider text-purple-200/90 truncate leading-none mt-0.5">
                  {card.element}
                </div>
              )}
            </div>
          </div>

          {/* Top-Right POWER Orb (0-100) */}
          <div
            className={`absolute right-1 top-1 rounded-full flex items-center justify-center border border-amber-300 shadow-[0_0_10px_rgba(59,130,246,0.92)] z-20 ${
              isHero ? 'w-5.5 h-5.5 sm:w-7 sm:h-7' : 'w-4.5 h-4.5 sm:w-6 sm:h-6'
            }`}
            style={{
              background:
                'radial-gradient(circle at 35% 30%, #60a5fa 0%, #1d4ed8 58%, #0f172a 100%)',
            }}
          >
            <span
              className={`font-display font-extrabold text-white tabular-nums leading-none ${
                isHero ? 'text-[8.5px] sm:text-[11px]' : 'text-[8px] sm:text-[10px]'
              }`}
            >
              {card.power}
            </span>
          </div>

          {animState === 'hit' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 animate-hit-flash bg-gradient-to-b from-white/75 via-rose-500/65 to-red-700/75 z-20"
            />
          )}

          {/* Semi-Transparent CARD EFFECT OVERLAY toggled by clicking the Rarity Gem */}
          {effectOpen && (
            <div
              className="absolute inset-x-1.5 bottom-1.5 top-7 rounded px-1.5 py-1.5 z-20 border border-amber-400/75 flex flex-col justify-center text-center shadow-[0_6px_16px_rgba(0,0,0,0.92)]"
              style={{ background: 'rgba(16, 13, 18, 0.90)' }}
            >
              <div
                className={`font-display font-bold tracking-wider leading-tight mb-0.5 ${
                  isHero ? 'text-[8.5px] sm:text-[9px]' : 'text-[7px] sm:text-[7.5px]'
                }`}
                style={{ color: rStyle.labelColor }}
              >
                {card.rarity}
              </div>
              <p
                className={`text-[#f5efe2] leading-snug line-clamp-4 ${
                  isHero ? 'text-[8px] sm:text-[9px]' : 'text-[7px] sm:text-[7.5px]'
                }`}
              >
                {card.effectText}
              </p>
            </div>
          )}
        </button>

        {/* Non-Overlapping Inline Bottom Stat Bar: ATTACK | RARITY CREST | HEALTH */}
        <div
          onClick={triggerCardClick}
          onDoubleClick={onDoubleClick}
          className={`relative flex items-center justify-between gap-0.5 ${
            isHero ? 'px-1.5 sm:px-2 py-0.5 sm:py-1' : 'px-1 sm:px-1.5 py-0.5 sm:py-1'
          } bg-gradient-to-b from-[#2f251e] to-[#17120e] border-t border-[#755a38] shrink-0 cursor-pointer`}
        >
          <div className="flex items-center gap-0.5 min-w-0">
            <Sword
              className={
                isHero
                  ? 'hidden sm:block w-3 h-3 text-slate-300 shrink-0'
                  : 'hidden sm:block w-2.5 h-2.5 text-slate-300 shrink-0'
              }
            />
            <span
              className={`font-display font-bold text-white tabular-nums leading-none ${
                isHero ? 'text-[9.5px] sm:text-[11px]' : 'text-[8.5px] sm:text-[10px]'
              }`}
            >
              {displayAtk}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              soundEngine.playCardOverlay();
              onToggleEffect?.();
            }}
            aria-expanded={effectOpen}
            aria-label={`Toggle ${card.name} ${card.rarity} effect overlay`}
            title="Click to toggle Card Effect Overlay"
            className={`shrink-0 flex items-center justify-center rounded border border-amber-400/75 bg-gradient-to-b from-[#3d2e22] to-[#1e1712] hover:border-amber-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 shadow-[0_2px_6px_rgba(0,0,0,0.85)] ${
              isHero ? 'w-5.5 h-4 sm:w-7 sm:h-5' : 'w-4.5 h-3.5 sm:w-5.5 sm:h-4.5'
            }`}
          >
            <div
              className={
                isHero
                  ? 'scale-[0.48] sm:scale-[0.64] origin-center'
                  : 'scale-[0.42] sm:scale-[0.52] origin-center'
              }
            >
              <RarityGemIcon rarity={card.rarity} />
            </div>
          </button>

          <div className="flex items-center gap-0.5 min-w-0">
            <span
              className={`font-display font-bold tabular-nums leading-none ${
                isHero ? 'text-[9.5px] sm:text-[11px]' : 'text-[8.5px] sm:text-[10px]'
              } ${
                isCritical
                  ? 'text-red-400'
                  : isDamaged
                  ? 'text-amber-300'
                  : 'text-white'
              }`}
            >
              {displayHp}
            </span>
            <Heart
              className={`shrink-0 ${
                isHero ? 'hidden sm:block w-3 h-3' : 'hidden sm:block w-2.5 h-2.5'
              } ${isCritical ? 'text-red-500 fill-red-500' : 'text-rose-500 fill-rose-600'}`}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

/* Ornate Dragon-Emblem Face-Down Card Back for Enemy Hand */
export const OrnateCardBack: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    className={`w-[38px] h-[54px] sm:w-[clamp(52px,5.2vw,80px)] sm:h-[clamp(74px,11.2vh,108px)] rounded-[7px] sm:rounded-[8px] p-[2px] sm:p-[3px] select-none shadow-[0_6px_14px_rgba(0,0,0,0.85)] ${className}`}
    style={{
      background: 'linear-gradient(165deg, #54432e 0%, #231c16 55%, #3d3022 100%)',
      border: '1.5px solid #b5884a',
    }}
  >
    <div className="w-full h-full rounded-[4px] sm:rounded-[5px] bg-[#161316] border border-[#6a5233] flex items-center justify-center">
      <svg viewBox="0 0 40 52" className="w-6 h-8 sm:w-10 sm:h-12 opacity-90">
        <rect x="3" y="3" width="34" height="46" rx="3" fill="none" stroke="#8a683a" strokeWidth="1" />
        <path
          d="M20 9c5 0 9 3.5 9 8 0 3.2-2 5.4-4.8 6.4 3.4 1.6 5.8 5 5.8 9.2 0 5-4 8.8-10 10.4-6-1.6-10-5.4-10-10.4 0-4.2 2.4-7.6 5.8-9.2C13 22.4 11 20.2 11 17c0-4.5 4-8 9-8z"
          fill="#c49449"
          stroke="#463218"
          strokeWidth="1.2"
        />
        <circle cx="20" cy="25" r="3" fill="#2c1d0f" />
      </svg>
    </div>
  </div>
);

/* Empty Recessed Stone Rune Slot (Supports both Click-to-Summon AND Drag-and-Drop!) */
export const EmptyBoardSlot: React.FC<{
  slotNumber: number;
  side: 'player' | 'enemy';
  isCenterHeroSlot?: boolean;
  canSummonHere?: boolean;
  onClick?: () => void;
  onDropCard?: (e: React.DragEvent<HTMLButtonElement>) => void;
}> = ({
  slotNumber,
  side,
  isCenterHeroSlot = false,
  canSummonHere = false,
  onClick,
  onDropCard,
}) => {
  const [dragOver, setDragOver] = useState(false);
  const slotSize = isCenterHeroSlot ? HERO_SLOT_SIZE : MONSTER_SLOT_SIZE;

  const innerRune = (
    <div
      className={`${slotSize} rounded-[9px] p-1 sm:p-1.5 transition-all flex items-center justify-center relative ${
        dragOver
          ? 'bg-[#3b2c1a] border-2 border-amber-200 shadow-[0_0_24px_rgba(253,224,71,0.75)] scale-[1.03]'
          : canSummonHere
          ? 'bg-[#2b2116]/95 border-2 border-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.48)] hover:scale-[1.02]'
          : 'bg-[#1a1511]/86 border-2 border-[#624c32]/90 shadow-[inset_0_3px_12px_rgba(0,0,0,0.85)]'
      }`}
    >
      <div className="w-full h-full rounded-[6px] border border-[#4c3a26]/85 flex flex-col items-center justify-center gap-1 bg-[#120f0d]/72">
        <svg viewBox="0 0 60 60" className="w-8 h-8 sm:w-10 sm:h-10 opacity-60">
          <circle cx="30" cy="30" r="22" fill="none" stroke="#967547" strokeWidth="1.3" />
          <polygon
            points="30,8 36,24 52,30 36,36 30,52 24,36 8,30 24,24"
            fill="none"
            stroke="#b08952"
            strokeWidth="1.4"
          />
          <rect x="17" y="17" width="26" height="26" fill="none" stroke="#967547" strokeWidth="1.1" />
        </svg>
        {(canSummonHere || dragOver) && (
          <span className="font-display text-[7.5px] sm:text-[8.5px] font-bold tracking-widest text-amber-200">
            SUMMON
          </span>
        )}
      </div>
      <span className="sr-only">
        {side === 'player' ? `Player Slot ${slotNumber}` : `Enemy Slot ${slotNumber}`}
      </span>
    </div>
  );

  if (side === 'player' && (onClick || onDropCard)) {
    return (
      <button
        type="button"
        onClick={onClick}
        onDragOver={(e) => {
          if (!onDropCard) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (!dragOver) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          onDropCard?.(e);
        }}
        disabled={!canSummonHere}
        aria-label={
          canSummonHere
            ? `Summon selected card into Player Slot ${slotNumber}`
            : `Player Slot ${slotNumber} (Empty)`
        }
        className={
          canSummonHere
            ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 rounded-[9px]'
            : 'cursor-default'
        }
      >
        {innerRune}
      </button>
    );
  }

  return innerRune;
};

/* Ornate Stacked Deck Counter Widget */
export const DeckPileWidget: React.FC<{
  side: 'enemy' | 'player';
  count: number;
}> = ({ side, count }) => {
  const isEnemy = side === 'enemy';
  return (
    <div className="flex flex-col items-center gap-1 select-none shrink-0">
      <div className="relative w-[clamp(62px,6.3vw,94px)] h-[clamp(88px,14.2vh,132px)]">
        <div
          className="absolute inset-0 translate-x-[3px] translate-y-[3px] rounded-[9px] bg-[#1a1512] border border-[#56432b]"
          aria-hidden="true"
        />
        <div
          className={`relative w-full h-full rounded-[9px] p-[3px] ${
            isEnemy
              ? 'border-2 border-[#d18a3f] shadow-[0_0_18px_rgba(217,119,6,0.42)]'
              : 'border-2 border-[#60a5fa] shadow-[0_0_18px_rgba(59,130,246,0.48)]'
          }`}
          style={{
            background: 'linear-gradient(165deg, #4b3d2b 0%, #1d1714 100%)',
          }}
        >
          <div className="w-full h-full rounded-[6px] bg-[#121015] border border-[#685236] flex items-center justify-center">
            <div
              className={`w-9 h-9 sm:w-11 sm:h-11 rounded-full border-2 flex items-center justify-center ${
                isEnemy
                  ? 'border-amber-400/80 bg-amber-950/70'
                  : 'border-sky-300/85 bg-sky-950/75'
              }`}
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5 sm:w-6 sm:h-6">
                <polygon
                  points="12,3 20,12 12,21 4,12"
                  fill={isEnemy ? '#f59e0b' : '#38bdf8'}
                  opacity="0.85"
                />
              </svg>
            </div>
          </div>
        </div>
      </div>
      <div className="font-display text-[10px] sm:text-[11px] font-bold tracking-wider text-[#f3ead8] font-mono-nums">
        DECK: {count}
      </div>
    </div>
  );
};

/* Ornate Stacked Graveyard Counter Widget */
export const GraveyardPileWidget: React.FC<{
  count: number;
  side: 'enemy' | 'player';
}> = ({ count, side }) => (
  <div className="flex flex-col items-center gap-1 select-none shrink-0" data-testid={`${side}-graveyard`}>
    <div className="relative w-[clamp(62px,6.3vw,94px)] h-[clamp(88px,14.2vh,132px)]">
      <div
        className="absolute inset-0 translate-x-[3px] translate-y-[3px] rounded-[9px] bg-[#141317] border border-[#4f4c54]"
        aria-hidden="true"
      />
      <div
        className="relative w-full h-full rounded-[9px] p-[3px] border-2 border-[#7b7585] shadow-[0_6px_16px_rgba(0,0,0,0.85)]"
        style={{ background: 'linear-gradient(165deg, #3c3a42 0%, #1a181e 100%)' }}
      >
        <div className="w-full h-full rounded-[6px] bg-[#121116] border border-[#5a5562] flex items-center justify-center">
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-[#242129] border border-[#8e8899] flex items-center justify-center">
            <Skull className="w-5 h-5 sm:w-6 sm:h-6 text-[#d4cedd]" />
          </div>
        </div>
      </div>
    </div>
    <div className="font-display text-[10px] sm:text-[11px] font-bold tracking-wider text-[#cfc6d8] font-mono-nums">
      GRAVEYARD: {count}
    </div>
  </div>
);
