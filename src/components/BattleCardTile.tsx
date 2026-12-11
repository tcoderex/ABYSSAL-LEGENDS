import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Heart, Sword } from 'lucide-react';
import type { CardData, ElementType, RarityTier } from '../types/game';
import { FantasyArt } from './FantasyArt';
import { ElementEmblem, RarityGemIcon } from './PowerSocketIcon';
import { CardScrollWheel, SCROLL_WHEEL_SLOTS } from './CardScrollWheel';
import { effectAuraForMode } from '../game/effectVisuals';
import { BUNDLED_ART_URLS } from '../data/artRegistry';
import { soundEngine } from '../audio/soundEngine';

// Every rarity shares one neutral grey frame — rarity is shown by the gem, not by frame color.
const GREY_FRAME = {
  border: '#8b8f96',
  glow: 'rgba(148,163,184,0.28)',
  labelColor: '#d3d7dc',
};

const RARITY_FRAME: Record<RarityTier, { border: string; glow: string; labelColor: string }> = {
  COMMON: { ...GREY_FRAME },
  UNCOMMON: { ...GREY_FRAME },
  RARE: { ...GREY_FRAME },
  EPIC: { ...GREY_FRAME },
  LEGENDARY: { ...GREY_FRAME },
};

// Element auras no longer tint the frame — grey stays the base so blue/yellow read as game state.
const ELEMENT_AURA: Record<ElementType, string> = {
  FIRE: 'rgba(148,163,184,0.20)',
  'POISON / DARK': 'rgba(148,163,184,0.20)',
  DARK: 'rgba(148,163,184,0.20)',
  LIGHT: 'rgba(148,163,184,0.20)',
  LIGHTNING: 'rgba(148,163,184,0.20)',
  FROST: 'rgba(148,163,184,0.20)',
  EARTH: 'rgba(148,163,184,0.20)',
};

// Battle state colors: playable card = blue, clicked/selected card = yellow.
const PLAYABLE_BORDER = '#60a5fa';
const PLAYABLE_GLOW = 'rgba(96,165,250,0.72)';

// Responsive proportions calibrated from Phone (390px) -> Laptop (1024x640) -> Desktop (1440x900) -> Full HD (1920x1080)
export const MONSTER_SLOT_SIZE =
  'w-[68px] h-[94px] sm:w-[clamp(78px,7.0vw,120px)] sm:h-[clamp(104px,14.8vh,146px)]';
export const HERO_SLOT_SIZE =
  'w-[98px] h-[112px] sm:w-[clamp(116px,10.6vw,170px)] sm:h-[clamp(122px,17.2vh,176px)]';
export const HAND_CARD_SIZE =
  'w-[74px] h-[104px] sm:w-[clamp(90px,8.2vw,124px)] sm:h-[clamp(114px,16.5vh,158px)]';

// Base dimensions for scaling calculations
export const BASE_MONSTER_WIDTH = 120;
export const BASE_MONSTER_HEIGHT = 146;
export const BASE_HERO_WIDTH = 170;
export const BASE_HERO_HEIGHT = 176;
export const BASE_HAND_WIDTH = 124;
export const BASE_HAND_HEIGHT = 158;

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
  /** Card can be played right now (summonable this turn) — draws a blue frame. */
  isPlayable?: boolean;
  isValidTarget?: boolean;
  /** Color of the target diamonds when isValidTarget (red/green/blue/purple). */
  targetColor?: 'red' | 'green' | 'blue' | 'purple';
  isSpent?: boolean;
  /** Player board slot index, used as a hit target for custom hand dragging. */
  dataSlot?: number;
  /** Hand cards gently enlarge on hover instead of opening the big preview. */
  enlargeOnHover?: boolean;
  /** Scale multiplier for enlarge mode. Default 1.3. */
  enlargeScale?: number;
  /** Global scale multiplier for card size. Default 1.0. */
  cardScale?: number;
  isDragOrigin?: boolean;
  canAcceptDrop?: boolean;
  isDraggingActive?: boolean;
  animState?: 'idle' | 'hit' | 'lunge-up' | 'lunge-down' | 'summon';
  /** Duration for the summon slam animation. */
  animDurationMs?: number;
  effectOpen?: boolean;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
  onDropCard?: (e: React.DragEvent<HTMLDivElement>) => void;
  onToggleEffect?: () => void;
  onClick?: () => void;
  onDoubleClick?: () => void;
  onContextMenu?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onMouseDown?: () => void;
  onHoverStart?: (anchorEl: HTMLElement) => void;
  onHoverEnd?: () => void;
  tileRef?: (el: HTMLElement | null) => void;
  ariaLabel?: string;
  boardTargetAttr?: string;
  scrollWheelOpen?: boolean;
  scrollWheelIndex?: number;
  scrollWheelAlignLeft?: boolean;
  /** Side the wheel opens on for this card: auto (room), left or right. */
  scrollWheelSide?: 'auto' | 'left' | 'right';
  onFieldWheelStep?: (dir: 1 | -1) => void;
  showHoverNameplate?: boolean;
  /** Let the compact hand-card name plate wrap to two lines instead of truncating. */
  namePlateWrap?: boolean;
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
  isPlayable = false,
  isValidTarget = false,
  targetColor = 'red',
  isSpent = false,
  dataSlot,
  enlargeOnHover = false,
  enlargeScale = 1.3,
  cardScale = 1.0,
  isDragOrigin = false,
  canAcceptDrop = false,
  isDraggingActive = false,
  animState = 'idle',
  animDurationMs,
  effectOpen = false,
  draggable = false,
  onDragStart,
  onDragEnd,
  onDropCard,
  onToggleEffect,
  onClick,
  onDoubleClick,
  onContextMenu,
  onMouseDown,
  onHoverStart,
  onHoverEnd,
  tileRef,
  ariaLabel,
  boardTargetAttr,
  scrollWheelOpen = false,
  scrollWheelIndex = 0,
  scrollWheelAlignLeft = false,
  scrollWheelSide = 'auto',
  onFieldWheelStep,
  showHoverNameplate = false,
  namePlateWrap = false,
}) => {
  const localRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, sx: 50, sy: 50, active: false });
  const [dragOverSelf, setDragOverSelf] = useState(false);
  const [hovered, setHovered] = useState(false);
  // Hearthstone-style held-card rotation, accumulated from pointer velocity while grabbed.
  const [grab, setGrab] = useState<{ rx: number; ry: number } | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastMouseRef = useRef<{ x: number; y: number } | null>(null);
  const onFieldWheelStepRef = useRef(onFieldWheelStep);
  onFieldWheelStepRef.current = onFieldWheelStep;
  const lastWheelTimeRef = useRef(0);
  const hasFieldWheelHandler = Boolean(onFieldWheelStep);

  useEffect(() => {
    const el = localRef.current;
    if (!el || variant === 'hand' || !hasFieldWheelHandler) return;
    const handleNativeWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 1 && Math.abs(e.deltaX) < 1) return;
      e.preventDefault();
      e.stopPropagation();
      const now = performance.now();
      if (now - lastWheelTimeRef.current < 25) return;
      lastWheelTimeRef.current = now;
      const primaryDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      onFieldWheelStepRef.current?.(primaryDelta >= 0 ? 1 : -1);
    };
    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleNativeWheel);
  }, [variant, hasFieldWheelHandler]);

  const rStyle = RARITY_FRAME[card.rarity];
  const elemGlow = ELEMENT_AURA[card.element] || rStyle.glow;
  const displayHp = currentHealth ?? card.health;
  const displayMaxHp = maxHealth ?? card.health;
  const displayAtk = attackOverride ?? card.attack;
  const isDamaged = displayHp < displayMaxHp;
  const isCritical = displayHp > 0 && displayHp <= displayMaxHp * 0.35;

  const TARGET_DIAMOND_CLASS: Record<string, string> = {
    red: 'w-2.5 h-2.5 opacity-100 bg-red-500 border border-red-200 shadow-[0_0_10px_#ef4444] scale-110',
    green: 'w-2.5 h-2.5 opacity-100 bg-emerald-500 border border-emerald-200 shadow-[0_0_10px_#22c55e] scale-110',
    blue: 'w-2.5 h-2.5 opacity-100 bg-blue-500 border border-blue-200 shadow-[0_0_10px_#3b82f6] scale-110',
    purple: 'w-2.5 h-2.5 opacity-100 bg-purple-500 border border-purple-200 shadow-[0_0_10px_#a855f7] scale-110',
  };
  const targetDiamondClass = TARGET_DIAMOND_CLASS[targetColor] || TARGET_DIAMOND_CLASS.red;

  const isHero = variant === 'hero';
  const isSummonedMonster = variant === 'board';
  const isOnField = isHero || isSummonedMonster;
  const hasFoil = card.rarity === 'LEGENDARY' || card.rarity === 'EPIC' || card.rarity === 'RARE';

  // Calculate scaled dimensions
  const scale = cardScale || 1.0;
  const scaledWidth = isHero
    ? Math.round(BASE_HERO_WIDTH * scale)
    : isSummonedMonster
    ? Math.round(BASE_MONSTER_WIDTH * scale)
    : Math.round(BASE_HAND_WIDTH * scale);
  const scaledHeight = isHero
    ? Math.round(BASE_HERO_HEIGHT * scale)
    : isSummonedMonster
    ? Math.round(BASE_MONSTER_HEIGHT * scale)
    : Math.round(BASE_HAND_HEIGHT * scale);

  const commanderColor = ownerSide === 'enemy' ? '#f97316' : '#f5b942';
  const commanderGlow = 'rgba(148,163,184,0.35)';

  const borderCol = dragOverSelf
    ? '#fde047'
    : isSelected
    ? '#fde047'
    : isValidTarget
    ? '#fde047'
    : isPlayable
    ? PLAYABLE_BORDER // Cards that can be played right now are blue
    : '#8b8f96'; // Neutral grey base — no rarity/element frame colors

  // Resting outer glow: blue while the card is playable, neutral grey otherwise.
  const baseGlow = isPlayable ? PLAYABLE_GLOW : rStyle.glow;

  const animClass =
    animState === 'hit'
      ? 'animate-card-hit'
      : animState === 'lunge-up'
      ? 'animate-lunge-up'
      : animState === 'lunge-down'
      ? 'animate-lunge-down'
      : animState === 'summon'
      ? 'animate-summon-puff animate-summon-enlarge'
      : '';

  // Only cards that can actually be played/moved right now may be grabbed & rotated.
  const canGrab = draggable && (variant !== 'hand' || isPlayable);
  const hideCursorWhileGrabbing = () => document.body.classList.add('abyssal-card-grabbing');
  const showCursorAgain = () => document.body.classList.remove('abyssal-card-grabbing');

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

    // Hearthstone-style hold: the card stays centered exactly under the cursor and
    // rotates continuously with pointer velocity (pull right yaws it, vertical rolls it).
    if (pointerStartRef.current && e.buttons === 1 && canGrab) {
      const last = lastMouseRef.current ?? { x: e.clientX, y: e.clientY };
      const vx = e.clientX - last.x;
      const vy = e.clientY - last.y;
      lastMouseRef.current = { x: e.clientX, y: e.clientY };
      setGrab((prev) => {
        const base = prev ?? { rx: 0, ry: 0 };
        const rx = Math.max(-26, Math.min(26, base.rx - vy * 0.3));
        const ry = Math.max(-34, Math.min(34, base.ry + vx * 0.34));
        return Math.abs(rx - base.rx) < 0.01 && Math.abs(ry - base.ry) < 0.01
          ? prev
          : { rx, ry };
      });
    }
  };

  const resetTilt = () => {
    setTilt({ rx: 0, ry: 0, sx: 50, sy: 50, active: false });
    setGrab(null);
    pointerStartRef.current = null;
    lastMouseRef.current = null;
    showCursorAgain();
  };

  const tiltScale = dragOverSelf
    ? 1.07
    : isSelected
    ? 1.07
    : isOnField
    ? tilt.active
      ? 1.08
      : 1
    : tilt.active
    ? 1.05
    : 1;

  const enlargeActive = enlargeOnHover && variant === 'hand' && hovered;
  // Any card on the field lifts slightly and zooms a little in place on hover or while scroll wheel is open.
  const fieldHoverZoom = (hovered || scrollWheelOpen) && isOnField && !dragOverSelf && !isDragOrigin;
  // The field scroll wheel picks an effect mode. A card that saved artwork for that
  // mode in the card library wears its aura while the wheel is open.
  const wheelModeId = scrollWheelOpen
    ? SCROLL_WHEEL_SLOTS[
        ((scrollWheelIndex % SCROLL_WHEEL_SLOTS.length) + SCROLL_WHEEL_SLOTS.length) %
          SCROLL_WHEEL_SLOTS.length
      ].id
    : null;
  const wheelEffectAura = effectAuraForMode(card, wheelModeId);

  // The wheel is drawn in a portal over the page, so no card or row can cover it.
  // Each card opens it on the side that has room, so it never runs off the screen.
  const [wheelPortal, setWheelPortal] = useState<{ rect: DOMRect; alignLeft: boolean } | null>(
    null
  );
  useLayoutEffect(() => {
    if (!scrollWheelOpen) {
      setWheelPortal(null);
      return;
    }
    const el = localRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const roomNeeded = 118;
      let alignLeft = scrollWheelAlignLeft;
      if (scrollWheelSide === 'left') {
        alignLeft = true;
      } else if (scrollWheelSide === 'right') {
        alignLeft = false;
      } else {
        if (!alignLeft && window.innerWidth - rect.right < roomNeeded) alignLeft = true;
        if (alignLeft && rect.left < roomNeeded) alignLeft = false;
      }
      setWheelPortal({ rect, alignLeft });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [scrollWheelOpen, scrollWheelIndex, scrollWheelAlignLeft, scrollWheelSide]);
  // Gentle field hover zoom (~15%) — just enough to pop the card off the board.
  const effectiveScale = fieldHoverZoom
    ? 1.15
    : enlargeActive
    ? Math.max(tiltScale, enlargeScale)
    : tiltScale;
  const grabLift = grab !== null && canGrab && !isDragOrigin;
  const clampTilt = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
  const card3DTransform = isDragOrigin
    ? 'perspective(920px) rotateX(12deg) rotateY(-9deg) translate3d(0, -4px, -8px) scale(0.94)'
    : grabLift && grab
    ? `perspective(920px) rotateX(${clampTilt(tilt.rx * 0.4 + grab.rx, -30, 30)}deg) rotateY(${clampTilt(
        tilt.ry * 0.4 + grab.ry,
        -38,
        38
      )}deg) translateZ(54px) scale(1.14)`
    : tilt.active || enlargeActive || fieldHoverZoom
    ? `perspective(920px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translate3d(0, ${
        fieldHoverZoom ? -6 : 0
      }px, ${fieldHoverZoom ? 22 : 16}px) scale(${effectiveScale})`
    : `perspective(920px) rotateX(0deg) rotateY(0deg) translateZ(${isOnField ? 8 : 0}px)`;

  // One portal for both card shapes: fixed over the page, above every card.
  const wheelLayer =
    scrollWheelOpen && wheelPortal && typeof document !== 'undefined'
      ? createPortal(
          <div
            aria-hidden="true"
            style={{
              position: 'fixed',
              left: `${wheelPortal.rect.left}px`,
              top: `${wheelPortal.rect.top}px`,
              width: `${wheelPortal.rect.width}px`,
              height: `${wheelPortal.rect.height}px`,
              pointerEvents: 'none',
              zIndex: 9999,
            }}
          >
            <CardScrollWheel
              selectedIndex={scrollWheelIndex}
              alignLeft={wheelPortal.alignLeft}
              anchorOffsetX={
                variant === 'board' ? Math.round(((effectiveScale - 1) * scaledWidth) / 2) : 0
              }
              anchorOffsetY={variant === 'board' && fieldHoverZoom ? -6 : 0}
              compact={variant === 'board'}
            />
          </div>,
          document.body
        )
      : null;

  const handlePointerDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    lastMouseRef.current = { x: e.clientX, y: e.clientY };
    if (canGrab) {
      setGrab({ rx: 0, ry: 0 });
      hideCursorWhileGrabbing();
    }
    onMouseDown?.();
  };

  const handlePointerUp = () => {
    pointerStartRef.current = null;
    lastMouseRef.current = null;
    setGrab(null);
    showCursorAgain();
  };

  // Drag like picking up a physical 3D card: clone the tile, tilt it toward the pull
  // direction, lift it toward the viewer and give it a deep contact shadow as the ghost.
  const handleCardDragStart = (e: React.DragEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const rx = clampTilt(tilt.rx * 0.4 + (grab?.rx ?? 0), -28, 28);
    const ry = clampTilt(tilt.ry * 0.4 + (grab?.ry ?? 0), -36, 36);
    hideCursorWhileGrabbing();
    try {
      const clone = el.cloneNode(true) as HTMLElement;
      clone.style.cssText = `position:fixed;left:-9999px;top:0;width:${rect.width}px;height:${rect.height}px;margin:0;pointer-events:none;z-index:9999;transform:perspective(950px) rotateX(${rx}deg) rotateY(${ry}deg) translateZ(34px) scale(1.07);filter:drop-shadow(0 28px 30px rgba(0,0,0,0.78)) drop-shadow(0 0 18px rgba(253,224,71,0.35));opacity:0.97;`;
      document.body.appendChild(clone);
      e.dataTransfer.setDragImage(clone, rect.width / 2, rect.height / 2);
      window.setTimeout(() => clone.remove(), 0);
    } catch {
      // Fall back to the browser's default drag snapshot
    }
    setGrab(null);
    pointerStartRef.current = null;
    lastMouseRef.current = null;
    onDragStart?.(e);
  };

  const triggerCardClick = (e?: React.MouseEvent) => {
    // The tile root and its inner artwork/stat-bar buttons both listen for clicks, so one
    // physical click would otherwise fire this twice and toggle selection straight back off.
    if (e) {
      const marker = e as React.MouseEvent & { abyssalClickHandled?: boolean };
      if (marker.abyssalClickHandled) return;
      marker.abyssalClickHandled = true;

      if (pointerStartRef.current) {
        const dx = Math.abs(e.clientX - pointerStartRef.current.x);
        const dy = Math.abs(e.clientY - pointerStartRef.current.y);
        if (dx > 9 || dy > 9) {
          return; // Drag in progress
        }
      }
    }
    soundEngine.playClick();
    onClick?.();
  };

  const dropHandlers = onDropCard
    ? {
        onDragOver: (e: React.DragEvent<HTMLDivElement>) => {
          if (!canAcceptDrop && !isValidTarget) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (!dragOverSelf) setDragOverSelf(true);
        },
        onDragLeave: () => setDragOverSelf(false),
        onDrop: (e: React.DragEvent<HTMLDivElement>) => {
          if (!canAcceptDrop && !isValidTarget) return;
          e.preventDefault();
          setDragOverSelf(false);
          onDropCard(e);
        },
      }
    : {};

  // Distinct 3D Summoned Monster Crest Shape in Slots 1-4 & 6-9
  if (isSummonedMonster) {
    return (
      <div
        ref={(el) => {
          localRef.current = el;
          tileRef?.(el);
        }}
        data-player-slot={dataSlot}
        data-board-target={boardTargetAttr}
        onClick={triggerCardClick}
        draggable={draggable}
        onDragStart={handleCardDragStart}
        onDragEnd={() => {
          setDragOverSelf(false);
          setGrab(null);
          pointerStartRef.current = null;
          lastMouseRef.current = null;
          showCursorAgain();
          onDragEnd?.();
        }}
        {...dropHandlers}
        onContextMenu={(e) => {
          if (!onContextMenu) return;
          e.preventDefault();
          onContextMenu(e);
        }}
        onMouseDown={handlePointerDown} onMouseUp={handlePointerUp}
        onMouseMove={handleMouseMove}
        onMouseEnter={() => {
          setHovered(true);
          if (localRef.current) onHoverStart?.(localRef.current);
        }}
        onMouseLeave={() => {
          setHovered(false);
          resetTilt();
          onHoverEnd?.();
        }}
        className={`group/field relative select-none transition-transform duration-150 ease-out [transform-style:preserve-3d] cursor-pointer ${animClass} ${
          isDragOrigin ? 'opacity-45 scale-95' : ''
        } ${
          isSelected
            ? 'scale-[1.08] -translate-y-2.5 z-40 ring-4 ring-amber-400 shadow-[0_0_28px_rgba(251,191,36,1)] animate-selected-glow'
            : dragOverSelf
            ? 'scale-[1.06] -translate-y-2 z-30 ring-2 ring-amber-300'
            : isValidTarget
            ? 'hover:-translate-y-2 z-30 ring-4 ring-rose-500 shadow-[0_0_24px_rgba(244,63,94,1)] animate-pulse'
            : 'hover:-translate-y-2 hover:z-40'
        } ${fieldHoverZoom || scrollWheelOpen ? 'z-50' : ''} ${isSpent ? 'opacity-80 saturate-[0.78]' : ''} ${
          draggable ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
        style={{
          width: `${scaledWidth}px`,
          height: `${scaledHeight}px`,
          ...(scrollWheelOpen ? { zIndex: 80 } : {}),
          ...(animDurationMs ? { '--card-slam-duration': `${animDurationMs}ms` } : {}),
        } as React.CSSProperties}
      >
        {/* 3D Tabletop Contact Shadow Plate */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-1 -bottom-2 top-3 rounded-[14px] bg-black/70 blur-[7px] -z-10 transition-all duration-150 group-hover/field:blur-[11px] group-hover/field:translate-y-1.5"
        />

        <div
          className="relative w-full h-full rounded-t-[24px] sm:rounded-t-[26px] rounded-b-[11px] p-[3px] transition-transform duration-150 ease-out"
          style={{
            transform: card3DTransform,
            background: 'linear-gradient(165deg, #6b563c 0%, #241d17 50%, #443524 100%)',
            border: `2px solid ${borderCol}`,
            boxShadow: fieldHoverZoom
              ? '0 0 0 2px rgba(253,230,138,0.92), 0 0 34px rgba(253,230,138,0.72), 0 18px 40px rgba(0,0,0,0.94)'
              : dragOverSelf
              ? '0 0 28px rgba(253,224,71,0.92), 0 6px 0 #1f1711, 0 16px 28px rgba(0,0,0,0.95)'
              : isSelected
              ? '0 0 24px rgba(253,224,71,0.88), 0 6px 0 #1f1711, 0 14px 28px rgba(0,0,0,0.94)'
              : isValidTarget
              ? '0 0 24px rgba(251,113,133,0.85), 0 6px 0 #1f1711, 0 14px 26px rgba(0,0,0,0.92)'
              : `0 6px 0 #1c1510, 0 0 ${isPlayable ? 24 : 16}px ${baseGlow}, 0 0 22px ${elemGlow}, 0 14px 24px rgba(0,0,0,0.9)`,
          }}
        >
          {/* Specular Parallax 3D Sheen */}
          {(tilt.active || fieldHoverZoom) && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-t-[22px] rounded-b-[9px] z-30"
              style={{
                background: `radial-gradient(circle at ${tilt.sx}% ${tilt.sy}%, rgba(255,244,214,0.24) 0%, transparent 62%)`,
              }}
            />
          )}

          {/* Targeting diamond rivets — only shown for able/interacting targets */}
                {isValidTarget && (
        <>
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -left-[4px] top-[54%] -translate-y-1/2 rotate-45 z-20 transition-all duration-200 ${targetDiamondClass}`}
          />
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -right-[4px] top-[54%] -translate-y-1/2 rotate-45 z-20 transition-all duration-200 ${targetDiamondClass}`}
          />
                </>
      )}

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

              {/* Scroll-wheel effect aura: only while the wheel is open on this card */}
              {wheelEffectAura && (
                <>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-10 mix-blend-screen animate-pulse"
                    style={{ background: `${wheelEffectAura.art}, ${wheelEffectAura.wash}` }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-20 border-2 rounded-[2px] animate-pulse"
                    style={{ borderColor: wheelEffectAura.ring, boxShadow: wheelEffectAura.glow }}
                  />
                </>
              )}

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

            {/* Non-Overlapping 3-Column Bottom Stat Bar: ATTACK | RARITY GEM | HEALTH */}
            <div
              onClick={triggerCardClick}
              className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-0.5 px-1 sm:px-1.5 py-0.5 sm:py-1 bg-gradient-to-b from-[#2f251e] to-[#15110d] border-t border-[#755a38] shrink-0 cursor-pointer"
            >
              <span className="justify-self-start font-display font-bold text-sky-200 tabular-nums tracking-tight text-[8px] sm:text-[9px] xl:text-[10px] leading-none whitespace-nowrap">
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
                className="justify-self-center shrink-0 overflow-hidden w-3.5 sm:w-4 xl:w-5 h-3.5 sm:h-4 flex items-center justify-center rounded border border-amber-400/75 bg-gradient-to-b from-[#3d2e22] to-[#1e1712] hover:border-amber-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 shadow"
              >
                <div className="scale-[0.34] sm:scale-[0.38] xl:scale-[0.46] origin-center">
                  <RarityGemIcon rarity={card.rarity} />
                </div>
              </button>

              <span
                className={`justify-self-end font-display font-bold tabular-nums tracking-tight text-[8px] sm:text-[9px] xl:text-[10px] leading-none whitespace-nowrap ${
                  isCritical ? 'text-red-400' : isDamaged ? 'text-amber-300' : 'text-rose-200'
                }`}
              >
                {displayHp}
              </span>
            </div>
          </div>

          {/* Top-Left Element Emblem Medallion (Type on top-left, matching Hero) */}
          <div className="pointer-events-none absolute -top-1.5 -left-1.5 w-5 h-5 sm:w-5.5 sm:h-5.5 rounded-full bg-[#1a1513] border border-amber-400/85 flex items-center justify-center shadow-[0_0_10px_rgba(0,0,0,0.85)] z-20">
            <ElementEmblem element={card.element} className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
          </div>

          {/* Top-Right Blue POWER Orb (Power on top-right, matching Hero) */}
          <div
            className="pointer-events-none absolute -top-1.5 -right-1.5 w-5.5 h-5.5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center border border-amber-300 shadow-[0_0_10px_rgba(59,130,246,0.95)] z-20"
            style={{
              background:
                'radial-gradient(circle at 35% 30%, #60a5fa 0%, #1d4ed8 58%, #0f172a 100%)',
            }}
          >
            <span className="font-display font-extrabold text-[8.5px] sm:text-[9.5px] text-white tabular-nums leading-none">
              {card.power}
            </span>
          </div>
        </div>

        {wheelLayer}
      </div>
    );
  }

  // 3D Hero Centerpiece (Slot 5) & Fanned Hand Cards
  return (
    <div
      ref={(el) => {
        localRef.current = el;
        tileRef?.(el);
      }}
      data-player-slot={dataSlot}
      data-board-target={boardTargetAttr}
      onClick={triggerCardClick}
      draggable={draggable}
      onDragStart={handleCardDragStart}
      onDragEnd={() => {
        setDragOverSelf(false);
        setGrab(null);
        pointerStartRef.current = null;
        lastMouseRef.current = null;
        showCursorAgain();
        onDragEnd?.();
      }}
      {...dropHandlers}
      onContextMenu={(e) => {
        if (!onContextMenu) return;
        e.preventDefault();
        onContextMenu(e);
      }}
      onMouseDown={handlePointerDown} onMouseUp={handlePointerUp}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => {
        setHovered(true);
        if (localRef.current) onHoverStart?.(localRef.current);
      }}
      onMouseLeave={() => {
        setHovered(false);
        resetTilt();
        onHoverEnd?.();
      }}
      className={`group/field relative rounded-[10px] p-[3.5px] select-none transition-transform duration-150 ease-out [transform-style:preserve-3d] cursor-pointer ${animClass} ${
        isDragOrigin ? 'opacity-45 scale-95' : ''
      } ${
        isSelected
          ? 'scale-[1.08] -translate-y-2.5 z-40 ring-4 ring-amber-400 shadow-[0_0_28px_rgba(251,191,36,1)] animate-selected-glow'
          : dragOverSelf
          ? 'scale-[1.06] -translate-y-2 z-30 ring-2 ring-amber-300'
          : isValidTarget
          ? 'hover:-translate-y-2 z-30 ring-4 ring-rose-500 shadow-[0_0_24px_rgba(244,63,94,1)] animate-pulse'
          : isOnField
          ? 'hover:-translate-y-1.5 hover:z-40'
          : 'hover:z-30 hover:-translate-y-2'
      } ${enlargeActive || fieldHoverZoom || scrollWheelOpen ? 'z-50' : ''} ${isSpent && isHero ? 'opacity-80 saturate-[0.78]' : ''} ${
        draggable ? 'cursor-grab active:cursor-grabbing' : ''
      }`}
      style={{
        width: `${scaledWidth}px`,
        height: `${scaledHeight}px`,
        ...(scrollWheelOpen ? { zIndex: 80 } : {}),
        transform: card3DTransform,
        background: 'linear-gradient(165deg, #624e35 0%, #241d17 48%, #413322 100%)',
        border: `2px solid ${borderCol}`,
        boxShadow: fieldHoverZoom
          ? '0 0 0 2px rgba(253,230,138,0.92), 0 0 34px rgba(253,230,138,0.72), 0 18px 40px rgba(0,0,0,0.94)'
          : dragOverSelf
          ? '0 0 28px rgba(253,224,71,0.92), 0 6px 0 #1c1510, 0 16px 30px rgba(0,0,0,0.95)'
          : isSelected
          ? '0 0 26px rgba(253,224,71,0.9), 0 6px 0 #1c1510, 0 16px 30px rgba(0,0,0,0.94)'
          : isValidTarget
          ? '0 0 24px rgba(251,113,133,0.85), 0 6px 0 #1c1510, 0 16px 28px rgba(0,0,0,0.92)'
          : isCommander || isHero
          ? `0 6px 0 #1d1510, 0 0 26px ${commanderGlow}, 0 0 32px ${elemGlow}, 0 16px 32px rgba(0,0,0,0.95)`
          : `0 5px 0 #1a1410, 0 0 ${isPlayable ? 24 : 15}px ${baseGlow}, 0 12px 24px rgba(0,0,0,0.9)`,
      }}
    >
      {/* 3D Specular Parallax Glare */}
      {(tilt.active || fieldHoverZoom) && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[9px] z-30"
          style={{
            background: `radial-gradient(circle at ${tilt.sx}% ${tilt.sy}%, rgba(255,244,214,0.22) 0%, transparent 60%)`,
          }}
        />
      )}

      {/* Targeting diamond rivets — only shown for able/interacting targets */}
      {isValidTarget && (
        <>
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -left-[4.5px] top-1/2 -translate-y-1/2 rotate-45 z-20 transition-all duration-200 ${targetDiamondClass}`}
          />
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -right-[4.5px] top-1/2 -translate-y-1/2 rotate-45 z-20 transition-all duration-200 ${targetDiamondClass}`}
          />
        </>
      )}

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

          {wheelEffectAura && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 mix-blend-screen animate-pulse"
                style={{ background: `${wheelEffectAura.art}, ${wheelEffectAura.wash}` }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-20 border-2 rounded-[2px] animate-pulse"
                style={{ borderColor: wheelEffectAura.ring, boxShadow: wheelEffectAura.glow }}
              />
            </>
          )}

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

          {/* Top Header Row for all cards (Hero on field & Hand cards): Type on top-left, Power on top-right, NO static text obstructing the artwork */}
          <div className="absolute top-1 inset-x-1.5 flex items-center justify-between pointer-events-none z-10">
            {/* Top-Left Element Emblem Medallion (Type) */}
            <div
              className={`rounded-full bg-[#1a1513] border border-amber-400/90 flex items-center justify-center shadow-[0_0_10px_rgba(0,0,0,0.85)] ${
                isHero
                  ? 'w-5 h-5 sm:w-6 sm:h-6 xl:w-7 xl:h-7'
                  : 'w-4.5 h-4.5 sm:w-5 sm:h-5 xl:w-6 xl:h-6'
              }`}
            >
              <ElementEmblem
                element={card.element}
                className={
                  isHero
                    ? 'w-3 h-3 sm:w-3.5 sm:h-3.5 xl:w-4.5 xl:h-4.5'
                    : 'w-2.5 h-2.5 sm:w-3 sm:h-3 xl:w-3.5 xl:h-3.5'
                }
              />
            </div>

            {/* Top-Right Blue POWER Orb (Power) */}
            <div
              className={`rounded-full flex items-center justify-center border border-amber-300 shadow-[0_0_10px_rgba(59,130,246,0.92)] ${
                isHero
                  ? 'w-5 h-5 sm:w-6 sm:h-6 xl:w-7 xl:h-7'
                  : 'w-4.5 h-4.5 sm:w-5 sm:h-5 xl:w-6 xl:h-6'
              }`}
              style={{
                background:
                  'radial-gradient(circle at 35% 30%, #60a5fa 0%, #1d4ed8 58%, #0f172a 100%)',
              }}
            >
              <span
                className={`font-display font-extrabold text-white tabular-nums leading-none ${
                  isHero
                    ? 'text-[8.5px] sm:text-[9.5px] xl:text-[11px]'
                    : 'text-[7px] sm:text-[8px] xl:text-[9.5px]'
                }`}
              >
                {card.power}
              </span>
            </div>
          </div>

          {/* Compact always-visible name plate for hand cards */}
          {!isOnField && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-1 pb-0.5 bg-gradient-to-t from-[#0b0d12]/85 to-transparent">
              <div
                className={`${
                  namePlateWrap ? 'line-clamp-2 break-words leading-[1.05]' : 'truncate'
                } text-center font-display text-[7px] sm:text-[8px] font-bold tracking-wide text-[#f3dfb6] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]`}
              >
                {card.name}
              </div>
            </div>
          )}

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

        {/* Non-Overlapping 3-Column Bottom Stat Bar: ATTACK | RARITY CREST | HEALTH */}
        <div
          onClick={triggerCardClick}
          onDoubleClick={onDoubleClick}
          className={`relative grid grid-cols-[1fr_auto_1fr] items-center gap-0.5 ${
            isHero ? 'px-1.5 sm:px-2 py-0.5 sm:py-1' : 'px-1 sm:px-1.5 py-0.5 sm:py-1'
          } bg-gradient-to-b from-[#2f251e] to-[#17120e] border-t border-[#755a38] shrink-0 cursor-pointer`}
        >
          <div className="flex items-center gap-0.5 justify-self-start min-w-0">
            <Sword
              className={
                isHero
                  ? 'hidden xl:block w-2.5 h-2.5 text-slate-300 shrink-0'
                  : 'hidden'
              }
            />
            <span
              className={`font-display font-bold text-white tabular-nums tracking-tight whitespace-nowrap leading-none ${
                isHero ? 'text-[9px] sm:text-[10px] xl:text-[11px]' : 'text-[8px] sm:text-[9px] xl:text-[10px]'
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
            className={`justify-self-center shrink-0 overflow-hidden flex items-center justify-center rounded border border-amber-400/75 bg-gradient-to-b from-[#3d2e22] to-[#1e1712] hover:border-amber-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 shadow-[0_2px_6px_rgba(0,0,0,0.85)] ${
              isHero ? 'w-4 h-3.5 sm:w-5 sm:h-4 xl:w-6 xl:h-5' : 'w-3.5 h-3.5 sm:w-4 sm:h-3.5 xl:w-5 xl:h-4.5'
            }`}
          >
            <div
              className={
                isHero
                  ? 'scale-[0.38] sm:scale-[0.46] xl:scale-[0.58] origin-center'
                  : 'scale-[0.34] sm:scale-[0.38] xl:scale-[0.48] origin-center'
              }
            >
              <RarityGemIcon rarity={card.rarity} />
            </div>
          </button>

          <div className="flex items-center gap-0.5 justify-self-end min-w-0">
            <span
              className={`font-display font-bold tabular-nums tracking-tight whitespace-nowrap leading-none ${
                isHero ? 'text-[9px] sm:text-[10px] xl:text-[11px]' : 'text-[8px] sm:text-[9px] xl:text-[10px]'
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
                isHero ? 'hidden xl:block w-2.5 h-2.5' : 'hidden'
              } ${isCritical ? 'text-red-500 fill-red-500' : 'text-rose-500 fill-rose-600'}`}
            />
          </div>
        </div>
      </div>



      {wheelLayer}

      {/* Compact Hover Nameplate for Field & Hand */}
      {!scrollWheelOpen && showHoverNameplate && (
        <div
          className={`pointer-events-none opacity-0 group-hover/field:opacity-100 transition-opacity duration-150 absolute left-1/2 -translate-x-1/2 ${
            isHero && ownerSide === 'enemy' ? '-bottom-7' : '-top-7'
          } z-50 px-2 py-0.5 rounded bg-[#14100d]/95 border border-amber-400/75 shadow-lg whitespace-nowrap`}
        >
          <span className="font-display text-[8.5px] font-bold tracking-wide text-[#f8e7c2]">
            {card.name}
          </span>
        </div>
      )}
    </div>
  );
};

/* Ornate Painted Dragon-Crest Card Back for Enemy Hand */
export const OrnateCardBack: React.FC<{
  className?: string;
  cachedArtMap?: Record<string, string>;
  scale?: number;
  side?: 'player' | 'enemy';
}> = ({ className = '', cachedArtMap, scale = 1.0, side = 'player' }) => {
  const cardBackSrc = side === 'enemy'
    ? (cachedArtMap?.['card-back-enemy'] || cachedArtMap?.['card-back'] || BUNDLED_ART_URLS.cardBack)
    : (cachedArtMap?.['card-back'] || BUNDLED_ART_URLS.cardBack);
  const safeScale = Number.isFinite(scale) ? Math.max(0.6, Math.min(1.5, scale)) : 1.0;
  return (
    <div
      className={`relative w-[38px] h-[54px] sm:w-[clamp(52px,5.2vw,80px)] sm:h-[clamp(74px,11.2vh,108px)] rounded-[7px] sm:rounded-[8px] p-[2px] sm:p-[2.5px] select-none shadow-[0_8px_18px_rgba(0,0,0,0.9)] transition-transform duration-150 hover:-translate-y-1 ${className}`}
      style={{
        transform: `perspective(800px) rotateX(4deg) scale(${safeScale})`,
        transformOrigin: 'center center',
        background: 'linear-gradient(165deg, #6e5537 0%, #241c15 55%, #4a3926 100%)',
        border: '1.5px solid #c69754',
      }}
    >
      <div className="relative w-full h-full rounded-[4px] sm:rounded-[5px] overflow-hidden bg-[#141114] border border-[#6a5233]">
        <img
          src={cardBackSrc}
          alt="Ornate Dark Fantasy Card Back"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(125deg, rgba(255,224,158,0.18) 0%, transparent 45%, rgba(0,0,0,0.35) 100%)',
          }}
        />
      </div>
    </div>
  );
};

/* Carved Dark-Stone & Beveled Bronze Rune Pedestal Slot (Isolated 3D Object supporting Summon & Reposition Drop) */
export const EmptyBoardSlot: React.FC<{
  slotNumber: number;
  side: 'player' | 'enemy';
  isCenterHeroSlot?: boolean;
  canSummonHere?: boolean;
  dropMode?: 'none' | 'summon' | 'move';
  isDraggingActive?: boolean;
  onClick?: () => void;
  onDropCard?: (e: React.DragEvent<HTMLButtonElement>) => void;
  monsterSlotScale?: number;
  heroSlotScale?: number;
}> = ({
  slotNumber,
  side,
  isCenterHeroSlot = false,
  canSummonHere = false,
  dropMode = canSummonHere ? 'summon' : 'none',
  isDraggingActive = false,
  onClick,
  onDropCard,
  monsterSlotScale = 1.0,
  heroSlotScale = 1.0,
}) => {
  const [dragOver, setDragOver] = useState(false);
  const canInteract = canSummonHere || dropMode !== 'none';

  // Scale empty slot to match filled card dimensions so the layout stays
  // consistent as monsters are summoned into empty slots.
  const slotWidth = isCenterHeroSlot
    ? Math.round(BASE_HERO_WIDTH * heroSlotScale)
    : Math.round(BASE_MONSTER_WIDTH * monsterSlotScale);
  const slotHeight = isCenterHeroSlot
    ? Math.round(BASE_HERO_HEIGHT * heroSlotScale)
    : Math.round(BASE_MONSTER_HEIGHT * monsterSlotScale);

  const innerRune = (
    <div
      className={`relative rounded-[10px] p-1 sm:p-1.5 transition-all duration-150 flex items-center justify-center [transform-style:preserve-3d] shrink-0 ${
        dragOver
          ? 'bg-gradient-to-b from-[#4a3620] to-[#241a10] border-2 border-amber-200 shadow-[0_6px_0_#1c140e,0_0_26px_rgba(253,224,71,0.82),inset_0_2px_10px_rgba(251,191,36,0.3)] -translate-y-1.5 scale-[1.04]'
          : canInteract
          ? 'bg-gradient-to-b from-[#342619] to-[#1b140e] border-2 border-amber-300/95 shadow-[0_5px_0_#1a140f,0_0_18px_rgba(251,191,36,0.48),inset_0_4px_14px_rgba(0,0,0,0.85)] hover:-translate-y-1 hover:scale-[1.03]'
          : 'bg-gradient-to-b from-[#292019] to-[#130f0c] border-2 border-[#6e5437]/90 shadow-[0_5px_0_#120e0b,inset_0_5px_14px_rgba(0,0,0,0.92),0_10px_18px_rgba(0,0,0,0.78)]'
      }`}
      style={{
        width: `${slotWidth}px`,
        height: `${slotHeight}px`,
      } as React.CSSProperties}
    >
      {/* Corner Bronze Studs */}
      <span className="pointer-events-none absolute top-1 left-1 w-1 h-1 rounded-full bg-amber-300/70" />
      <span className="pointer-events-none absolute top-1 right-1 w-1 h-1 rounded-full bg-amber-300/70" />
      <span className="pointer-events-none absolute bottom-1 left-1 w-1 h-1 rounded-full bg-amber-300/70" />
      <span className="pointer-events-none absolute bottom-1 right-1 w-1 h-1 rounded-full bg-amber-300/70" />

      <div
        className="w-full h-full rounded-[6px] border border-[#56412b]/90 flex flex-col items-center justify-center gap-1 shadow-[inset_0_3px_12px_rgba(0,0,0,0.92)]"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(46,36,26,0.72) 0%, rgba(16,13,11,0.92) 85%)',
        }}
      >
        <svg
          viewBox="0 0 60 60"
          className={`w-7 h-7 sm:w-9 sm:h-9 transition-opacity ${
            canInteract || dragOver ? 'opacity-95' : 'opacity-65'
          }`}
        >
          <circle
            cx="30"
            cy="30"
            r="22"
            fill="none"
            stroke={canInteract || dragOver ? '#fbbf24' : '#967547'}
            strokeWidth="1.4"
          />
          <polygon
            points="30,8 36,24 52,30 36,36 30,52 24,36 8,30 24,24"
            fill="none"
            stroke={canInteract || dragOver ? '#fde68a' : '#b88f55'}
            strokeWidth="1.5"
          />
          <rect
            x="17"
            y="17"
            width="26"
            height="26"
            fill="none"
            stroke={canInteract || dragOver ? '#fbbf24' : '#85663b'}
            strokeWidth="1.1"
          />
        </svg>
        {(canInteract || dragOver) && (
          <span className="font-display text-[7px] sm:text-[8.5px] font-bold tracking-widest text-amber-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            {dropMode === 'move' ? 'MOVE HERE' : 'SUMMON'}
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
          if (!onDropCard || !canInteract) return;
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
        disabled={!canInteract}
        aria-label={
          dropMode === 'move'
            ? `Move unit into Player Slot ${slotNumber}`
            : canSummonHere
            ? `Summon selected card into Player Slot ${slotNumber}`
            : `Player Slot ${slotNumber} (Empty)`
        }
        className={
          canInteract
            ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 rounded-[10px]'
            : 'cursor-default'
        }
      >
        {innerRune}
      </button>
    );
  }

  return innerRune;
};

/* Ornate 3D Stacked Deck Pile Widget with Painted Assets & Depth Layers */
export const DeckPileWidget: React.FC<{
  side: 'enemy' | 'player';
  count: number;
  cachedArtMap?: Record<string, string>;
  pulse?: boolean;
  scale?: number;
}> = ({ side, count, cachedArtMap, pulse = false, scale = 1.0 }) => {
  const isEnemy = side === 'enemy';
  const deckArtSrc = isEnemy
    ? cachedArtMap?.['deck-enemy'] || BUNDLED_ART_URLS.deckEnemy
    : cachedArtMap?.['deck-player'] || BUNDLED_ART_URLS.deckPlayer;
  const visibleLayers = count >= 12 ? 3 : count >= 4 ? 2 : count > 0 ? 1 : 0;

  const baseWidth = 96;
  const baseHeight = 134;
  // Keep a fixed layout footprint regardless of scale so changing the size
  // option only scales visually and never shifts neighbouring elements.
  const layoutWidth = baseWidth;
  const layoutHeight = baseHeight;
  const safeScale = Number.isFinite(scale) ? Math.max(0.6, Math.min(1.5, scale)) : 1.0;

  return (
    <div
      className="group/deck flex flex-col items-center gap-1 select-none shrink-0"
      data-testid={`${side}-deck`}
      style={{ width: `${layoutWidth}px`, contain: 'layout' }}
    >
      <div
        className={`relative transition-transform duration-200 group-hover/deck:-translate-y-1 ${
          pulse ? 'animate-deck-draw' : ''
        }`}
        style={{
          width: `${layoutWidth}px`,
          height: `${layoutHeight}px`,
          transform: `perspective(900px) rotateX(8deg) scale(${safeScale})`,
          transformOrigin: 'center center',
        }}
      >
        {/* Multi-layered 3D Stacked Card Edges Underneath */}
        {visibleLayers >= 3 && (
          <div
            aria-hidden="true"
            className="absolute inset-0 translate-x-[5px] translate-y-[6px] rounded-[9px] bg-[#2a221b] border border-[#5e4a31] shadow-[0_6px_14px_rgba(0,0,0,0.85)]"
          />
        )}
        {visibleLayers >= 2 && (
          <div
            aria-hidden="true"
            className="absolute inset-0 translate-x-[3px] translate-y-[4px] rounded-[9px] bg-[#362b21] border border-[#775e3e]"
          />
        )}
        {visibleLayers >= 1 && (
          <div
            aria-hidden="true"
            className="absolute inset-0 translate-x-[1.5px] translate-y-[2px] rounded-[9px] bg-[#45372a] border border-[#8e6f48]"
          />
        )}

        {/* Top Painted Ornate Deck Plate */}
        <div
          className={`relative w-full h-full rounded-[9px] p-[3px] transition-all duration-200 ${
            count === 0 ? 'opacity-45 grayscale' : ''
          } ${
            isEnemy
              ? 'border-2 border-[#d18a3f] shadow-[0_0_20px_rgba(217,119,6,0.45),0_10px_22px_rgba(0,0,0,0.92)] group-hover/deck:shadow-[0_0_28px_rgba(249,115,22,0.75)]'
              : 'border-2 border-[#60a5fa] shadow-[0_0_20px_rgba(59,130,246,0.52),0_10px_22px_rgba(0,0,0,0.92)] group-hover/deck:shadow-[0_0_28px_rgba(56,189,248,0.82)]'
          }`}
          style={{
            background: 'linear-gradient(165deg, #5c4932 0%, #1d1714 100%)',
          }}
        >
          <div className="relative w-full h-full rounded-[6px] overflow-hidden bg-[#121015] border border-[#745b3c]">
            <img
              src={deckArtSrc}
              alt={isEnemy ? 'Enemy Deck Pile' : 'Player Deck Pile'}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(135deg, rgba(255,235,185,0.16) 0%, transparent 45%, rgba(0,0,0,0.45) 100%)',
              }}
            />
            {/* Crisp Remaining-Card Count Medallion */}
            <div
              className={`absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-[#0f0c0b]/92 border font-mono-nums text-[10px] font-extrabold leading-none shadow-lg ${
                isEnemy
                  ? 'border-amber-400/80 text-amber-200'
                  : 'border-sky-400/80 text-sky-200'
              }`}
            >
              {count}
            </div>
          </div>
        </div>
      </div>
      <div
        className="font-display text-[10px] sm:text-[11px] font-bold tracking-wider text-[#f3ead8] font-mono-nums drop-shadow truncate text-center"
        style={{ maxWidth: `${layoutWidth}px`, width: `${layoutWidth}px` }}
      >
        DECK: {count}
      </div>
    </div>
  );
};

/* Ornate 3D Gothic Graveyard Receptacle with Soul Aura & Click-to-Inspect */
export const GraveyardPileWidget: React.FC<{
  count: number;
  side: 'enemy' | 'player';
  cachedArtMap?: Record<string, string>;
  pulse?: boolean;
  onClick?: () => void;
  scale?: number;
}> = ({ count, side, cachedArtMap, pulse = false, onClick, scale = 1.0 }) => {
  const graveyardSrc = cachedArtMap?.['graveyard-pile'] || BUNDLED_ART_URLS.graveyardPile;
  const visibleLayers = count >= 4 ? 3 : count >= 2 ? 2 : count > 0 ? 1 : 0;

  const baseWidth = 96;
  const baseHeight = 134;
  const layoutWidth = baseWidth;
  const layoutHeight = baseHeight;
  const safeScale = Number.isFinite(scale) ? Math.max(0.6, Math.min(1.5, scale)) : 1.0;

  return (
    <div className="flex flex-col items-center gap-1 select-none shrink-0" data-testid={`${side}-graveyard`} style={{ width: `${layoutWidth}px`, contain: 'layout' }}>
      <button
        type="button"
        onClick={() => {
          soundEngine.playClick();
          onClick?.();
        }}
        aria-label={`Inspect ${side === 'enemy' ? 'Enemy' : 'Player'} Graveyard (${count} cards)`}
        title={`Inspect ${side === 'enemy' ? 'Enemy' : 'Player'} Graveyard (${count} cards)`}
        className={`group/gy relative transition-transform duration-200 hover:-translate-y-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 rounded-[9px]`}
        style={{
          width: `${layoutWidth}px`,
          height: `${layoutHeight}px`,
          transform: `perspective(900px) rotateX(8deg) scale(${safeScale})`,
          transformOrigin: 'center center',
        }}
      >
        {/* Layered Fallen-Card Edges */}
        {visibleLayers >= 3 && (
          <div
            aria-hidden="true"
            className="absolute inset-0 translate-x-[5px] translate-y-[6px] rounded-[9px] bg-[#191620] border border-[#564d68]"
          />
        )}
        {visibleLayers >= 2 && (
          <div
            aria-hidden="true"
            className="absolute inset-0 translate-x-[3px] translate-y-[4px] rounded-[9px] bg-[#211d29] border border-[#685d7d]"
          />
        )}
        {visibleLayers >= 1 && (
          <div
            aria-hidden="true"
            className="absolute inset-0 translate-x-[1.5px] translate-y-[2px] rounded-[9px] bg-[#2a2534] border border-[#7c7094]"
          />
        )}

        <div
          className={`relative w-full h-full rounded-[9px] p-[3px] border-2 transition-all duration-200 ${
            pulse ? 'animate-graveyard-soul' : ''
          } ${
            count > 0
              ? 'border-[#9e89b8] shadow-[0_0_20px_rgba(139,92,246,0.42),0_10px_22px_rgba(0,0,0,0.92)] group-hover/gy:border-purple-300 group-hover/gy:shadow-[0_0_26px_rgba(168,85,247,0.65)]'
              : 'border-[#746e80] shadow-[0_8px_18px_rgba(0,0,0,0.88)] group-hover/gy:border-[#a299b3]'
          }`}
          style={{ background: 'linear-gradient(165deg, #433f4d 0%, #17151c 100%)' }}
        >
          <div className="relative w-full h-full rounded-[6px] overflow-hidden bg-[#121116] border border-[#5a5562]">
            <img
              src={graveyardSrc}
              alt={`${side === 'enemy' ? 'Enemy' : 'Player'} Graveyard Receptacle`}
              referrerPolicy="no-referrer"
              className={`w-full h-full object-cover transition-opacity ${
                count === 0 ? 'opacity-72' : 'opacity-100'
              }`}
            />
            {count > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 60%, rgba(168,85,247,0.22) 0%, transparent 65%)',
                }}
              />
            )}
            <div className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-[#100d14]/92 border border-purple-400/75 font-mono-nums text-[10px] font-extrabold text-purple-200 leading-none shadow-lg">
              {count}
            </div>
          </div>
        </div>
      </button>
            <div className="font-display text-[10px] sm:text-[11px] font-bold tracking-wider text-[#cfc6d8] font-mono-nums drop-shadow truncate text-center"
        style={{ maxWidth: `${layoutWidth}px`, width: `${layoutWidth}px` }}
      >
        GRAVEYARD: {count}
      </div>
    </div>
  );
};
