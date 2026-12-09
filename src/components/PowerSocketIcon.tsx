import React from 'react';
import { POWER_SOCKETS } from '../data/powerSockets';
import type { ElementType, PowerSocketId, RarityTier } from '../types/game';

import { soundEngine } from '../audio/soundEngine';

interface PowerSocketIconProps {
  socketId: PowerSocketId;
  size?: 'sm' | 'md' | 'lg';
  used?: boolean;
  cooldownTurns?: number;
  charging?: boolean;
  disabled?: boolean;
  interactive?: boolean;
  showTooltip?: boolean;
  tooltipSide?: 'left' | 'right' | 'top';
  onClick?: () => void;
  title?: string;
  buttonRef?: (el: HTMLElement | null) => void;
}

export const PowerSocketIcon: React.FC<PowerSocketIconProps> = ({
  socketId,
  size = 'md',
  used = false,
  cooldownTurns = 0,
  charging = false,
  disabled = false,
  interactive = false,
  showTooltip = false,
  tooltipSide = 'right',
  onClick,
  title,
  buttonRef,
}) => {
  const def = POWER_SOCKETS[socketId];
  const onCooldown = cooldownTurns > 0 || used;
  const dim =
    size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-14 h-14' : 'w-12 h-12';

  const content = (
    <div
      className={`relative ${dim} rounded-full flex items-center justify-center transition-transform duration-150 ${
        onCooldown ? 'opacity-45 grayscale-[0.65]' : ''
      } ${charging ? 'scale-125' : ''}`}
      style={{
        background: `radial-gradient(circle at 35% 28%, ${def.beamSecondary}30, ${def.ringBg} 72%, #0a090c 100%)`,
        border: `2.5px solid ${onCooldown ? '#52525b' : def.ringBorder}`,
        boxShadow: charging
          ? `0 0 24px ${def.beamColor}, 0 0 8px #ffffff`
          : onCooldown
          ? 'inset 0 2px 4px rgba(0,0,0,0.85)'
          : `0 0 12px ${def.beamColor}66, inset 0 1px 2px rgba(255,255,255,0.28)`,
      }}
    >
      {renderSocketGlyph(socketId, def.beamSecondary, def.beamColor)}

      {cooldownTurns > 0 && (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-black/70 flex items-center justify-center font-mono-nums text-sm font-extrabold text-amber-200"
        >
          {cooldownTurns}
        </span>
      )}
    </div>
  );

  const tooltip = showTooltip && !(interactive && (disabled || charging)) ? (
    <div
      role="tooltip"
      className={`pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150 absolute z-50 w-60 rounded-lg p-2.5 text-left fantasy-panel shadow-[0_12px_28px_rgba(0,0,0,0.95)] ${
        tooltipSide === 'left'
          ? 'right-full mr-3 top-1/2 -translate-y-1/2'
          : tooltipSide === 'top'
          ? 'bottom-full mb-2.5 left-1/2 -translate-x-1/2'
          : 'left-full ml-3 top-1/2 -translate-y-1/2'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="font-display text-xs font-extrabold tracking-wide text-[#f7d894]">
          {def.name}
        </span>
        <span
          className={`text-[9px] font-mono-nums font-bold px-1.5 py-0.5 rounded ${
            cooldownTurns > 0
              ? 'bg-rose-950/90 text-rose-300 border border-rose-500/40'
              : 'bg-emerald-950/90 text-emerald-300 border border-emerald-500/40'
          }`}
        >
          {cooldownTurns > 0 ? `CD ${cooldownTurns}T` : `READY · ${def.cooldownTurns}T CD`}
        </span>
      </div>
      <div className="text-[10px] font-bold tracking-wider text-amber-300/90 mb-1">
        {def.formulaText}
      </div>
      <p className="text-[11px] text-[#d5c8b0] leading-snug">{def.effectText}</p>
    </div>
  ) : null;

  if (interactive) {
    return (
      <div className="group relative inline-flex">
        <button
          ref={buttonRef}
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onClick?.();
          }}
          onMouseEnter={() => {
            if (!disabled && !onCooldown) soundEngine.playHover();
          }}
          disabled={disabled || onCooldown}
          aria-label={title || `${def.name}: ${def.shortLabel}`}
          className={`relative rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
            disabled || onCooldown
              ? 'cursor-not-allowed'
              : 'cursor-pointer hover:scale-110 active:scale-95'
          } transition-transform duration-150`}
        >
          {content}
          {!onCooldown && !disabled && (
            <span
              className="pointer-events-none absolute inset-0 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
              style={{ boxShadow: `0 0 18px ${def.beamColor}` }}
            />
          )}
        </button>
        {tooltip}
      </div>
    );
  }

  return (
    <div
      ref={buttonRef}
      tabIndex={showTooltip ? 0 : undefined}
      aria-label={showTooltip ? `${def.name}: ${def.formulaText}` : undefined}
      className="group relative inline-flex focus-visible:outline-none"
    >
      {content}
      {tooltip}
    </div>
  );
};

function renderSocketGlyph(id: PowerSocketId, primary: string, accent: string) {
  switch (id) {
    case 'burn':
      return (
        <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]">
          <path
            d="M12 2c1.2 3.2 4.5 5 4.5 9.2 0 1.4-.6 2.6-1.4 3.4.3-.9.1-2-.6-2.7-.8 2.1-2.5 3-2.5 5.1 0 1.6 1 2.9 2.4 3.5-1 .3-2.2.5-3.4.5-3.6 0-6.5-2.7-6.5-6.4 0-3.4 2.4-5.7 4.2-8.1C10.2 4.6 11.2 3.2 12 2z"
            fill={accent}
            stroke="#1f0a04"
            strokeWidth="1.2"
          />
          <path d="M12 10.5c1.5 1.8 2 3.2 2 4.7a2.5 2.5 0 0 1-5 0c0-1.6 1.2-3 3-4.7z" fill={primary} />
        </svg>
      );
    case 'armor':
      return (
        <svg viewBox="0 0 24 24" className="w-[60%] h-[60%]">
          <path
            d="M12 2.5L4.5 5.5v6.2c0 4.9 3.2 8.9 7.5 10.3 4.3-1.4 7.5-5.4 7.5-10.3V5.5L12 2.5z"
            fill={accent}
            stroke="#0f172a"
            strokeWidth="1.4"
          />
          <path d="M12 4.5v15.2c3.1-1.1 5.5-4.3 5.5-8V6.8L12 4.5z" fill={primary} opacity="0.7" />
        </svg>
      );
    case 'haste':
      return (
        <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]">
          <path
            d="M13.5 2L5 13.5h6l-1.5 8.5L19 10.5h-6L13.5 2z"
            fill={primary}
            stroke="#422006"
            strokeWidth="1.3"
          />
        </svg>
      );
    case 'drain':
      return (
        <svg viewBox="0 0 24 24" className="w-[64%] h-[64%]">
          <path
            d="M2.5 12s3.8-6 9.5-6 9.5 6 9.5 6-3.8 6-9.5 6-9.5-6-9.5-6z"
            fill={accent}
            stroke="#1e0736"
            strokeWidth="1.4"
          />
          <circle cx="12" cy="12" r="3.4" fill={primary} />
          <circle cx="12" cy="12" r="1.4" fill="#1e0736" />
        </svg>
      );
    case 'crit':
      return (
        <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]">
          <path d="M4 18L17 4l2 2L6 20z" fill={primary} stroke="#3b0707" strokeWidth="1.2" />
          <path d="M8 20L20 7l1.5 1.5L9.5 21.5z" fill={accent} stroke="#3b0707" strokeWidth="1.2" />
          <path d="M3 13L13 3l1.5 1.5L4.5 14.5z" fill={accent} stroke="#3b0707" strokeWidth="1.2" />
        </svg>
      );
    case 'poison':
      return (
        <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]">
          <path
            d="M12 3c-4 0-7 2.8-7 6.5 0 2.2 1.1 4.1 2.7 5.2V18h8.6v-3.3c1.6-1.1 2.7-3 2.7-5.2C19 5.8 16 3 12 3z"
            fill={accent}
            stroke="#052e16"
            strokeWidth="1.3"
          />
          <circle cx="9.5" cy="10" r="1.6" fill="#052e16" />
          <circle cx="14.5" cy="10" r="1.6" fill="#052e16" />
          <path d="M9.5 18v2.5M12 18v2.5M14.5 18v2.5" stroke={primary} strokeWidth="1.6" />
        </svg>
      );
    case 'fury':
      return (
        <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]">
          <path
            d="M12 3l2.5 5.5L20 7l-2 5.5 3.5 3.5-5.5 1.5L12 22l-4-4.5L2.5 16l3.5-3.5L4 7l5.5 1.5L12 3z"
            fill={accent}
            stroke="#431407"
            strokeWidth="1.2"
          />
          <circle cx="12" cy="13" r="2.5" fill={primary} />
        </svg>
      );
    case 'curse':
      return (
        <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]">
          <path
            d="M12 3.5c-4.1 0-7 2.8-7 6.4 0 2 1 3.8 2.5 4.9V18h9v-3.2c1.5-1.1 2.5-2.9 2.5-4.9 0-3.6-2.9-6.4-7-6.4z"
            fill={primary}
            stroke="#2e1065"
            strokeWidth="1.3"
          />
          <circle cx="9.4" cy="10.2" r="1.6" fill="#2e1065" />
          <circle cx="14.6" cy="10.2" r="1.6" fill="#2e1065" />
          <path d="M12 12.2l-1.2 1.8h2.4L12 12.2z" fill="#2e1065" />
        </svg>
      );
    case 'blood':
      return (
        <svg viewBox="0 0 24 24" className="w-[60%] h-[60%]">
          <path
            d="M12 2.5C12 2.5 6 10 6 14.5a6 6 0 0 0 12 0C18 10 12 2.5 12 2.5z"
            fill={accent}
            stroke="#450a0a"
            strokeWidth="1.3"
          />
          <path d="M9.8 14.5a2.4 2.4 0 0 0 2.4 2.4" stroke={primary} strokeWidth="1.6" strokeLinecap="round" fill="none" />
        </svg>
      );
    case 'thorns':
    default:
      return (
        <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]">
          <path
            d="M12 2l2.4 5.5L20 5l-2.5 5.5L22 14l-6 1.5L14 21l-2-4.5L10 21l-2-5.5L2 14l4.5-3.5L4 5l5.6 2.5L12 2z"
            fill={accent}
            stroke="#451a03"
            strokeWidth="1.2"
          />
        </svg>
      );
  }
}

export const ElementEmblem: React.FC<{ element: ElementType; className?: string }> = ({
  element,
  className = 'w-7 h-7',
}) => {
  const palette: Record<ElementType, { bg: string; border: string; glow: string }> = {
    DARK: { bg: '#26113a', border: '#a855f7', glow: '#c084fc' },
    'POISON / DARK': { bg: '#162921', border: '#22c55e', glow: '#a855f7' },
    FIRE: { bg: '#3f150a', border: '#f97316', glow: '#fbbf24' },
    LIGHT: { bg: '#3b2e0c', border: '#facc15', glow: '#fef08a' },
    LIGHTNING: { bg: '#13274a', border: '#38bdf8', glow: '#fde047' },
    FROST: { bg: '#0c2c3d', border: '#7dd3fc', glow: '#e0f2fe' },
    EARTH: { bg: '#2c2216', border: '#d97706', glow: '#fcd34d' },
  };
  const p = palette[element] || palette.DARK;

  return (
    <div
      className={`${className} rounded-full flex items-center justify-center shrink-0`}
      style={{
        background: `radial-gradient(circle at 35% 30%, ${p.glow}44, ${p.bg} 75%)`,
        border: `2px solid ${p.border}`,
        boxShadow: `0 0 10px ${p.border}55`,
      }}
    >
      <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]">
        <path
          d="M12 3c-2.8 3.5-5.5 5.4-5.5 9.2 0 3.2 2.4 5.8 5.5 5.8s5.5-2.6 5.5-5.8C17.5 8.4 14.8 6.5 12 3zm0 12.2c-1.5 0-2.6-1.1-2.6-2.8 0-1.4 1.1-2.6 2.6-4.2 1.5 1.6 2.6 2.8 2.6 4.2 0 1.7-1.1 2.8-2.6 2.8z"
          fill={p.glow}
        />
      </svg>
    </div>
  );
};

export const RarityGemIcon: React.FC<{ rarity: RarityTier }> = ({ rarity }) => {
  const styles: Record<
    RarityTier,
    { gem: string; highlight: string; wing: string; border: string }
  > = {
    COMMON: { gem: '#94a3b8', highlight: '#e2e8f0', wing: '#64748b', border: '#cbd5e1' },
    UNCOMMON: { gem: '#22c55e', highlight: '#bbf7d0', wing: '#15803d', border: '#4ade80' },
    RARE: { gem: '#3b82f6', highlight: '#bfdbfe', wing: '#1d4ed8', border: '#60a5fa' },
    EPIC: { gem: '#a855f7', highlight: '#f3e8ff', wing: '#7e22ce', border: '#c084fc' },
    LEGENDARY: { gem: '#a855f7', highlight: '#fef08a', wing: '#f59e0b', border: '#fbbf24' },
  };
  const s = styles[rarity];

  return (
    <svg viewBox="0 0 40 36" className="w-8 h-7 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
      {/* Ornate side wings */}
      <path d="M5 10 L13 14 L12 24 L4 21 Z" fill={s.wing} stroke={s.border} strokeWidth="1.2" />
      <path d="M35 10 L27 14 L28 24 L36 21 Z" fill={s.wing} stroke={s.border} strokeWidth="1.2" />
      {/* Center faceted gem */}
      <polygon points="20,4 30,13 26,29 14,29 10,13" fill={s.gem} stroke={s.border} strokeWidth="1.8" />
      <polygon points="20,7 26,14 20,25 14,14" fill={s.highlight} opacity="0.65" />
    </svg>
  );
};
