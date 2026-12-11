import React, { useState } from 'react';
import { Heart, Sword, Shield, Flame, Skull, Biohazard, Zap } from 'lucide-react';
import type { CardData, RarityTier, StatusState } from '../types/game';
import { FantasyArt } from './FantasyArt';
import { ElementEmblem, PowerSocketIcon, RarityGemIcon } from './PowerSocketIcon';
import { soundEngine } from '../audio/soundEngine';

export type SocketLayoutMode = 'none' | 'bottom' | 'left' | 'right';

interface GameCardProps {
  card: CardData;
  cachedArtMap?: Record<string, string>;
  currentHealth?: number;
  maxHealth?: number;
  attackOverride?: number;
  statuses?: StatusState;
  usedSocketIndices?: number[];
  socketCooldowns?: Record<number, number>;
  chargingSocketIndex?: number | null;
  socketLayout?: SocketLayoutMode;
  interactiveSockets?: boolean;
  showSocketTooltips?: boolean;
  socketsDisabled?: boolean;
  onSocketClick?: (socketIndex: number) => void;
  socketRefs?: React.MutableRefObject<(HTMLElement | null)[]>;
  cardRef?: React.Ref<HTMLDivElement>;
  effectOpen?: boolean;
  onToggleEffect?: () => void;
  compact?: boolean;
  animState?: 'idle' | 'hit' | 'lunge-right' | 'lunge-left';
  entranceKey?: string | number;
  enableTilt?: boolean;
  idleBreathe?: boolean;
  isActiveTurn?: boolean;
  /** Show the "POWER:" label inside the badge (right-click inspect view only). */
  showPowerLabel?: boolean;
  className?: string;
}

// Every rarity shares one neutral grey frame — rarity is shown by the gem, not by frame color.
const GREY_FRAME = {
  border: '#8b8f96',
  glow: 'rgba(148, 163, 184, 0.28)',
  badgeBg: '#3f444b',
  labelColor: '#d3d7dc',
};

const RARITY_STYLES: Record<
  RarityTier,
  { border: string; glow: string; badgeBg: string; labelColor: string }
> = {
  COMMON: { ...GREY_FRAME },
  UNCOMMON: { ...GREY_FRAME },
  RARE: { ...GREY_FRAME },
  EPIC: { ...GREY_FRAME },
  LEGENDARY: { ...GREY_FRAME },
};

export const GameCard: React.FC<GameCardProps> = ({
  card,
  cachedArtMap,
  currentHealth,
  maxHealth,
  attackOverride,
  statuses,
  usedSocketIndices = [],
  socketCooldowns = {},
  chargingSocketIndex = null,
  socketLayout = 'none',
  interactiveSockets = false,
  showSocketTooltips = false,
  socketsDisabled = false,
  onSocketClick,
  socketRefs,
  cardRef,
  effectOpen: controlledEffectOpen,
  onToggleEffect,
  compact = false,
  animState = 'idle',
  entranceKey,
  enableTilt = true,
  idleBreathe = false,
  isActiveTurn = false,
  showPowerLabel = false,
  className = '',
}) => {
  const [internalEffectOpen, setInternalEffectOpen] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, sx: 50, sy: 50, active: false });

  const isEffectOpen =
    controlledEffectOpen !== undefined ? controlledEffectOpen : internalEffectOpen;

  const handleToggleEffect = () => {
    soundEngine.playCardOverlay();
    if (onToggleEffect) {
      onToggleEffect();
    } else {
      setInternalEffectOpen((prev) => !prev);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!enableTilt) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setTilt({
      rx: (0.5 - py) * 11,
      ry: (px - 0.5) * 12,
      sx: px * 100,
      sy: py * 100,
      active: true,
    });
  };

  const handleMouseLeave = () => {
    if (!enableTilt) return;
    setTilt({ rx: 0, ry: 0, sx: 50, sy: 50, active: false });
  };

  const displayHealth = currentHealth !== undefined ? currentHealth : card.health;
  const displayMaxHealth = maxHealth !== undefined ? maxHealth : card.health;
  const isDamaged = displayHealth < displayMaxHealth;
  const isCritical = displayHealth > 0 && displayHealth <= displayMaxHealth * 0.3;

  const rStyle = RARITY_STYLES[card.rarity];

  const animClass =
    animState === 'hit'
      ? 'animate-card-hit'
      : animState === 'lunge-right'
      ? 'animate-lunge-right'
      : animState === 'lunge-left'
      ? 'animate-lunge-left'
      : '';

  const cardWidth = compact
    ? 'w-[220px] sm:w-[228px]'
    : 'w-[238px] sm:w-[280px] lg:w-[304px]';
  const artHeight = compact
    ? 'h-[182px] sm:h-[190px]'
    : 'h-[164px] sm:h-[222px] lg:h-[250px]';

  const renderSockets = (orientation: 'vertical' | 'horizontal') => {
    const isVert = orientation === 'vertical';
    const tooltipSide =
      socketLayout === 'left' ? 'left' : socketLayout === 'right' ? 'right' : 'top';

    return (
      <div
        className={`flex ${
          isVert ? 'flex-col gap-2.5 py-2' : 'flex-row gap-2.5 justify-center pt-2.5'
        } items-center z-30`}
      >
        {card.sockets.slice(0, 5).map((socketId, idx) => (
          <PowerSocketIcon
            key={`${card.id}-sock-${idx}-${socketId}`}
            socketId={socketId}
            size={compact ? 'sm' : 'md'}
            used={usedSocketIndices.includes(idx)}
            cooldownTurns={socketCooldowns[idx] ?? 0}
            charging={chargingSocketIndex === idx}
            disabled={socketsDisabled}
            interactive={interactiveSockets}
            showTooltip={showSocketTooltips}
            tooltipSide={tooltipSide}
            onClick={() => onSocketClick?.(idx)}
            buttonRef={(el) => {
              if (socketRefs) {
                socketRefs.current[idx] = el;
              }
            }}
          />
        ))}
      </div>
    );
  };

  return (
    <div className={`relative inline-flex items-center ${animClass} ${className}`}>
      {/* Left-edge sockets (used when card is on the RIGHT side in battle) */}
      {socketLayout === 'left' && (
        <div className="-mr-3 pr-1 z-30">{renderSockets('vertical')}</div>
      )}

      <div
        key={entranceKey}
        className={`flex flex-col items-center ${entranceKey !== undefined ? 'animate-card-slam' : ''}`}
      >
        {/* Main Ornate Card Frame with 3D Tilt & Specular Parallax */}
        <div
          ref={cardRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          className={`relative ${cardWidth} rounded-[14px] p-[6px] select-none transition-transform duration-150 ease-out`}
          style={{
            transform: tilt.active
              ? `perspective(920px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(1.015)`
              : 'perspective(920px) rotateX(0deg) rotateY(0deg)',
            background: `linear-gradient(165deg, #4b3d2b 0%, #241d17 48%, #3c3022 100%)`,
            border: `2.5px solid ${rStyle.border}`,
            boxShadow: isActiveTurn
              ? `0 0 30px ${rStyle.glow}, 0 20px 44px rgba(0,0,0,0.9)`
              : `0 0 16px ${rStyle.glow}, 0 14px 34px rgba(0,0,0,0.84)`,
          }}
        >
          {/* Specular Parallax Sheen on Hover */}
          {tilt.active && (
            <div
              className="pointer-events-none absolute inset-0 rounded-[12px] z-30"
              style={{
                background: `radial-gradient(circle at ${tilt.sx}% ${tilt.sy}%, rgba(255,244,214,0.18) 0%, transparent 58%)`,
              }}
            />
          )}

          {/* Persistent Animated Hexagonal Arcane Shield Dome (Aegis Bastion / Spike Carapace) */}
          {statuses && statuses.armor > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-2 rounded-[18px] z-20 animate-shield-dome border-2 border-sky-300/80 shadow-[0_0_24px_rgba(56,189,248,0.45),inset_0_0_22px_rgba(56,189,248,0.28)] overflow-hidden"
            >
              <svg viewBox="0 0 120 160" className="w-full h-full opacity-35" preserveAspectRatio="none">
                <defs>
                  <pattern id={`hex-${card.id}`} width="24" height="28" patternUnits="userSpaceOnUse">
                    <polygon
                      points="12,1 23,7 23,21 12,27 1,21 1,7"
                      fill="none"
                      stroke="#7dd3fc"
                      strokeWidth="1"
                    />
                  </pattern>
                </defs>
                <rect width="120" height="160" fill={`url(#hex-${card.id})`} />
              </svg>
            </div>
          )}

          {/* Persistent Animated Orbiting Skull Curse Spirits (2 Glowing Skulls) */}
          {statuses && statuses.curse > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center z-30"
            >
              <div className="animate-orbit-skull-a flex items-center justify-center w-8 h-8 rounded-full bg-purple-950/90 border border-purple-300 shadow-[0_0_16px_#c084fc]">
                <Skull className="w-5 h-5 text-purple-200" />
              </div>
              <div className="animate-orbit-skull-b flex items-center justify-center w-8 h-8 rounded-full bg-purple-950/90 border border-purple-300 shadow-[0_0_16px_#c084fc]">
                <Skull className="w-5 h-5 text-purple-200" />
              </div>
            </div>
          )}

          {/* Impact Hit Flash Overlay */}
          {animState === 'hit' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-[12px] z-30 animate-hit-flash bg-gradient-to-b from-white/75 via-rose-500/65 to-red-700/75"
            />
          )}

          {/* Decorative Side Diamonds */}
          <div
            className="pointer-events-none absolute -left-[6px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border border-amber-200/80"
            style={{ background: rStyle.border }}
          />
          <div
            className="pointer-events-none absolute -right-[6px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border border-amber-200/80"
            style={{ background: rStyle.border }}
          />

          {/* Inner Recessed Dark Frame */}
          <div className="relative rounded-[10px] overflow-hidden bg-[#131114] border border-[#5b4831]">
            {/* Top Header Bar: Element Icon + Name/Element + Top-Right POWER Circle */}
            <div className="relative flex items-center justify-between gap-2 px-2.5 py-2 bg-gradient-to-b from-[#2f2722] to-[#1b1614] border-b border-[#6e5638]">
              <div className={`flex items-center gap-1.5 min-w-0 flex-1 ${compact ? 'pr-12' : 'pr-14'}`}>
                <ElementEmblem
                  element={card.element}
                  className={compact ? 'w-5 h-5 shrink-0' : 'w-7 h-7 shrink-0'}
                />
                <div className="min-w-0 flex-1">
                  <div
                    className={`font-display font-bold tracking-wide text-[#f7ecd7] truncate leading-tight ${
                      compact ? 'text-[10.5px]' : 'text-[11.5px] sm:text-[13px] lg:text-[14px]'
                    }`}
                  >
                    {card.name}
                  </div>
                  <div className="text-[9.5px] font-semibold tracking-wider text-purple-300/90 truncate leading-tight mt-0.5">
                    {card.element}
                  </div>
                </div>
              </div>

            </div>

            {/* Center Artwork Frame */}
            <div className={`relative w-full ${artHeight} bg-[#0b0d12] overflow-hidden`}>
              <FantasyArt
                artKey={card.artKey}
                customArtUrl={card.customArtUrl}
                cachedArtMap={cachedArtMap}
                alt={`${card.name} dark fantasy illustration`}
                className={idleBreathe ? 'animate-card-breathe' : ''}
              />

              {/* Subtle inner vignette */}
              <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_24px_rgba(0,0,0,0.75)]" />

              {(card.rarity === 'LEGENDARY' || card.rarity === 'EPIC' || card.rarity === 'RARE') && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-10 animate-foil-glint z-10"
                  style={{
                    background:
                      'linear-gradient(105deg, transparent 36%, rgba(255,235,175,0.14) 50%, transparent 64%)',
                  }}
                />
              )}

              {/* Persistent Rising Burn Embers Overlay */}
              {statuses && statuses.burn > 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-20 overflow-hidden z-10"
                  style={{
                    background:
                      'linear-gradient(to top, rgba(234,88,12,0.28) 0%, transparent 100%)',
                  }}
                >
                  {[18, 42, 68, 86].map((leftPct, i) => (
                    <span
                      key={leftPct}
                      className="animate-ember-rise absolute bottom-1 w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_8px_#fb923c]"
                      style={{
                        left: `${leftPct}%`,
                        animationDelay: `${i * 0.38}s`,
                      }}
                    />
                  ))}
                </div>
              )}

              {/* Persistent Overcharge Electric Aura */}
              {statuses && statuses.haste > 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-10 border-2 border-amber-300/60 shadow-[inset_0_0_18px_rgba(250,204,21,0.3)]"
                />
              )}

              {/* Live Active Combat Status Chips (if in battle) */}
              {statuses && (
                <div className="pointer-events-none absolute top-2 left-2 flex flex-wrap gap-1 z-20">
                  {statuses.armor > 0 && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-950/90 border border-sky-400/80 text-[10px] font-mono-nums font-bold text-sky-200">
                      <Shield className="w-3 h-3 text-sky-300" />
                      {statuses.armor}
                      {statuses.reflectRatio > 0 ? ' · 30%R' : ''}
                    </span>
                  )}
                  {statuses.burn > 0 && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-orange-950/90 border border-orange-400/70 text-[10px] font-mono-nums font-bold text-orange-200">
                      <Flame className="w-3 h-3 text-orange-400" />
                      {statuses.burn} ({statuses.burnTurns}T)
                    </span>
                  )}
                  {statuses.poison > 0 && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-950/90 border border-emerald-400/70 text-[10px] font-mono-nums font-bold text-emerald-200">
                      <Biohazard className="w-3 h-3 text-emerald-400" />
                      {statuses.poison} ({statuses.poisonTurns}T)
                    </span>
                  )}
                  {statuses.curse > 0 && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-950/90 border border-purple-400/70 text-[10px] font-mono-nums font-bold text-purple-200">
                      <Skull className="w-3 h-3 text-purple-300" />
                      HEX -25%
                    </span>
                  )}
                  {statuses.haste > 0 && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-950/90 border border-amber-400/70 text-[10px] font-mono-nums font-bold text-amber-200">
                      <Zap className="w-3 h-3 text-amber-300" />
                      +{statuses.haste}%
                    </span>
                  )}
                </div>
              )}

              {/* Semi-Transparent CARD EFFECT OVERLAY toggled by clicking the Rarity Icon */}
              {isEffectOpen && (
                <div
                  className={`absolute inset-x-2.5 ${
                    compact ? 'bottom-1 px-2.5 py-2' : 'bottom-2.5 px-3.5 py-3'
                  } rounded-lg z-20 border border-amber-400/75 shadow-[0_8px_24px_rgba(0,0,0,0.9)]`}
                  style={{ background: 'rgba(18, 15, 19, 0.86)' }}
                >
                  <div
                    className={`${
                      compact ? 'text-[10px]' : 'text-[11px]'
                    } font-display font-bold tracking-wider text-center mb-0.5`}
                    style={{ color: rStyle.labelColor }}
                  >
                    CARD EFFECT [{card.rarity}]:
                  </div>
                  <p
                    className={`${
                      compact ? 'text-[10.5px]' : 'text-[11.5px]'
                    } leading-snug text-[#f5efe2] text-center`}
                  >
                    {card.effectText}
                  </p>
                </div>
              )}
            </div>

            {/* Bottom Stat Bar: 3-Column Grid (ATTACK | Clickable RARITY ICON | HEALTH) */}
            <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 px-2.5 sm:px-3 py-2 bg-gradient-to-b from-[#2c231c] to-[#191410] border-t border-[#755a38]">
              {/* Bottom-Left: ATTACK (0-1000) */}
              <div className="flex items-center gap-1.5 justify-self-start min-w-0">
                <Sword className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-300 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[8px] font-semibold tracking-normal text-amber-200/80 leading-none">
                    ATTACK:
                  </div>
                  <div
                    className={`font-display font-bold text-white tabular-nums whitespace-nowrap leading-tight ${
                      compact ? 'text-[14px]' : 'text-[16px] sm:text-[18px]'
                    }`}
                  >
                    {attackOverride ?? card.attack}
                  </div>
                </div>
              </div>

              {/* Bottom-Center: Clickable Small Rarity Icon */}
              <button
                type="button"
                onClick={handleToggleEffect}
                aria-expanded={isEffectOpen}
                aria-label={`Toggle ${card.name} ${card.rarity} effect overlay`}
                title="Click to toggle Card Effect Overlay"
                className="justify-self-center group relative flex flex-col items-center justify-center px-1.5 sm:px-2 py-0.5 rounded-md border border-amber-400/50 bg-[#2a211b] hover:bg-[#3a2d23] hover:border-amber-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 shrink-0"
              >
                <RarityGemIcon rarity={card.rarity} />
                <span
                  className="text-[7px] sm:text-[7.5px] font-display font-bold tracking-wider leading-none mt-0.5 whitespace-nowrap"
                  style={{ color: rStyle.labelColor }}
                >
                  {card.rarity}
                </span>
              </button>

              {/* Bottom-Right: HEALTH (0-1000) */}
              <div className="flex items-center gap-1.5 justify-self-end text-right min-w-0">
                <div className="min-w-0">
                  <div className="text-[8px] font-semibold tracking-normal text-amber-200/80 leading-none">
                    HEALTH:
                  </div>
                  <div
                    className={`font-display font-bold tabular-nums whitespace-nowrap leading-tight ${
                      compact ? 'text-[14px]' : 'text-[16px] sm:text-[18px]'
                    } ${
                      isCritical
                        ? 'text-red-400'
                        : isDamaged
                        ? 'text-amber-300'
                        : 'text-white'
                    }`}
                  >
                    {displayHealth}
                  </div>
                </div>
                <Heart
                  className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
                    isCritical
                      ? 'text-red-500 fill-red-500'
                      : 'text-rose-500 fill-rose-600'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Top-Right POWER Badge (0-100) — outside the inner frame so the circle is never clipped */}
          <div
            className="pointer-events-none absolute z-40 flex flex-col items-center"
            style={{
              top: 'calc(4px + var(--power-badge-offset-y, 0px))',
              right: 'calc(7px + var(--power-badge-offset-x, 0px))',
            }}
          >
            <div
              className="rounded-full flex flex-col items-center justify-center border-2 border-amber-300 shadow-[0_0_16px_rgba(59,130,246,0.75)]"
              style={{
                width: `calc(${compact ? 48 : 56}px * var(--power-badge-scale, 1))`,
                height: `calc(${compact ? 48 : 56}px * var(--power-badge-scale, 1))`,
                background:
                  'radial-gradient(circle at 35% 30%, #60a5fa 0%, #1d4ed8 58%, #0f172a 100%)',
              }}
            >
              {showPowerLabel && (
                <span className="text-[7px] font-bold tracking-wider text-amber-200 leading-none">
                  POWER:
                </span>
              )}
              <span
                className="font-display font-extrabold text-white tabular-nums leading-none"
                style={{
                  fontSize: `calc(${compact ? 17 : 20}px * var(--power-badge-scale, 1))`,
                }}
              >
                {card.power}
              </span>
            </div>
          </div>
        </div>

        {/* Bottom Sockets (used in Tutorial / Inspection / Library) */}
        {socketLayout === 'bottom' && renderSockets('horizontal')}
      </div>

      {/* Right-edge sockets (used when card is on the LEFT side in battle) */}
      {socketLayout === 'right' && (
        <div className="-ml-3 pl-1 z-20">{renderSockets('vertical')}</div>
      )}
    </div>
  );
};
