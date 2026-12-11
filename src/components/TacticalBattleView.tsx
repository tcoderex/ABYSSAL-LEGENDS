import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Heart, Home, LogOut, Play, RotateCcw, Skull, Swords, Trophy, X, Settings } from 'lucide-react';
import type {
  BattleGridSnapshot,
  CardData,
  EffectModeId,
  GameSettings,
  SkillVfxType,
} from '../types/game';
import {
  beginNextPlayerTurn,
  checkBattleGridVictory,
  createInitialBattleGridState,
  drawCardForSide,
  getElementBeamColors,
  moveOrSwapBoardUnit,
  pickEnemyAttackPair,
  pickEnemySummonSlot,
  resolveBoardUnitAttack,
  resolveBoardUnitSupportAction,
  summonCardToSlot,
  type BattleGridState,
  type GridCombatHitEvent,
} from '../game/battleGridLogic';
import { getExplainBannerText, stepScrollWheelIndex } from '../game/cardLogic';
import { effectAuraForMode, effectDurationForMode } from '../game/effectVisuals';
import { summonArtColors } from '../game/summonVisuals';
import { resolveBattleModeActionVisual } from '../game/attackVisuals';
import {
  BASE_MONSTER_WIDTH,
  BASE_HERO_WIDTH,
  BattleCardTile,
  DeckPileWidget,
  EmptyBoardSlot,
  GraveyardPileWidget,
  OrnateCardBack,
} from './BattleCardTile';
import { SCROLL_WHEEL_SLOTS, getScrollWheelModeTitle } from './CardScrollWheel';
import { ElementEmblem, RarityGemIcon } from './PowerSocketIcon';
import { FantasyArt } from './FantasyArt';
import { GameCard } from './GameCard';
import { BattleVfxCanvas, type BattleVfxHandle } from './BattleVfxCanvas';
import { BUNDLED_ART_URLS } from '../data/artRegistry';
import { POWER_SOCKETS } from '../data/powerSockets';
import { soundEngine } from '../audio/soundEngine';

interface TacticalBattleViewProps {
  allCards: CardData[];
  chosenHeroIds: string[];
  /** Equipped Battle Deck Builder deck (overrides the default reserve pool when present). */
  battleDeckCardIds?: string[];
  battleLeadHeroId?: string | null;
  cachedArtMap: Record<string, string>;
  settings: GameSettings;
  onExitToMenu: () => void;
  onOpenSettings: () => void;
  onGameStateChange: (state: 'playing' | 'paused' | 'gameover') => void;
}

interface HoverPreviewTarget {
  key: string;
  card: CardData;
  currentHealth: number;
  maxHealth: number;
  attack: number;
  source: 'hand' | 'player-board' | 'enemy-board';
  index: number;
  rect: { left: number; top: number; width: number; height: number };
}

const QUICK_SUMMON_PRIORITY = [3, 5, 2, 6, 1, 7, 0, 8, 4];

/** Fan angle (deg) and vertical lift (px) of a hand card for a given hand size. */
function handFanPose(index: number, count: number) {
  const mid = (count - 1) / 2;
  // Wider fan angle when few cards, tighter when the hand is full.
  const spread = count <= 4 ? 4.2 : count <= 7 ? 3.4 : 2.7;
  const rise = count <= 4 ? 4 : count <= 7 ? 3.5 : 2.8;
  return {
    deg: (index - mid) * spread,
    lift: Math.abs(index - mid) * rise,
  };
}

function mapElementToVfx(element: CardData['element']): SkillVfxType {
  switch (element) {
    case 'FIRE':
      return 'flame';
    case 'LIGHTNING':
      return 'lightning';
    case 'POISON / DARK':
      return 'poison';
    case 'LIGHT':
    case 'EARTH':
      return 'shield';
    case 'DARK':
    case 'FROST':
    default:
      return 'dark';
  }
}

function computeZoomPreviewPosition(
  target: HoverPreviewTarget,
  hoverPreviewScale: number,
  positionMode: GameSettings['previewPositionMode']
) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;

  // GameCard compact has its own fixed dimensions. Do not size the preview from
  // the small source tile: that made the real card overflow its centered shell.
  const baseCardW = 228;
  const baseCardH = 324;
  const pad = 12;

  // Clamp the visual scale to the viewport while preserving the center point.
  const maxScale = Math.min((vw - pad * 2) / baseCardW, (vh - pad * 2) / baseCardH);
  const finalScale = Math.min(Math.max(0.5, hoverPreviewScale), maxScale);
  const sourceCenterX = target.rect.left + target.rect.width / 2;
  const sourceCenterY = target.rect.top + target.rect.height / 2;
  const desiredCenterX = positionMode === 'follow-card' ? sourceCenterX : vw / 2;
  const desiredCenterY = positionMode === 'follow-card' ? sourceCenterY : vh / 2;
  const renderedWidth = baseCardW * finalScale;
  const renderedHeight = baseCardH * finalScale;
  const centerX = Math.max(
    renderedWidth / 2 + pad,
    Math.min(vw - renderedWidth / 2 - pad, desiredCenterX)
  );
  const centerY = Math.max(
    renderedHeight / 2 + pad,
    Math.min(vh - renderedHeight / 2 - pad, desiredCenterY)
  );

  return { cardW: baseCardW, cardH: baseCardH, scale: finalScale, centerX, centerY };
}

export const TacticalBattleView: React.FC<TacticalBattleViewProps> = ({
  allCards,
  chosenHeroIds,
  battleDeckCardIds,
  battleLeadHeroId,
  cachedArtMap,
  settings,
  onExitToMenu,
  onOpenSettings,
  onGameStateChange,
}) => {
  const [grid, setGrid] = useState<BattleGridState>(() =>
    createInitialBattleGridState(allCards, chosenHeroIds, {
      leadHeroId: battleLeadHeroId,
      cardIds: battleDeckCardIds,
    })
  );
  const [phase, setPhase] = useState<'player' | 'enemy'>('player');
  const [isPaused, setIsPaused] = useState(false);
  const [introActive, setIntroActive] = useState(true);
  const [introPhase, setIntroPhase] = useState<'fadein' | 'portraits' | 'transform' | 'summon'>('fadein');
  const [heroRevealActive, setHeroRevealActive] = useState(false);
  const [resultSnapshot, setResultSnapshot] = useState<BattleGridSnapshot | null>(null);

  const [selectedHandIdx, setSelectedHandIdx] = useState<number | null>(null);
  const [dragSource, setDragSource] = useState<
    { type: 'hand'; index: number } | { type: 'board'; slot: number } | null
  >(null);
  // Custom pointer drag for hand cards: the card floats centered under the cursor
  // with live 3D tilt so the physical pickup feels direct and weighty.
  const [handDrag, setHandDrag] = useState<{
    index: number;
    card: CardData;
    x: number;
    y: number;
    tiltX: number;
    tiltY: number;
    hoverSlot: number | null;
  } | null>(null);
  const handDragCleanupRef = useRef<(() => void) | null>(null);
  const suppressHandClickRef = useRef(false);
  const [selectedAttackerSlot, setSelectedAttackerSlot] = useState<number | null>(null);
  const [effectOpenKeys, setEffectOpenKeys] = useState<Record<string, boolean>>({});
  const [fieldWheel, setFieldWheel] = useState<{ key: string; index: number } | null>(null);
  const [activeFieldEffectModes, setActiveFieldEffectModes] = useState<
    Record<string, EffectModeId>
  >({});
  const [unitWheelModes, setUnitWheelModes] = useState<Record<string, EffectModeId>>({});
  const fieldEffectTimersRef = useRef<Record<string, number>>({});
  // Remember the last effect selected for each field card. Reopening a wheel for
  // the same card continues from that effect instead of jumping back to Strike.
  const fieldWheelIndexByKeyRef = useRef<Record<string, number>>({});
  const [summoningKeys, setSummoningKeys] = useState<Record<string, boolean>>({});
  const wheelHideTimerRef = useRef<number | null>(null);
  const [hoverCardExplain, setHoverCardExplain] = useState<string | null>(null);
  const [hoverPreview, setHoverPreview] = useState<HoverPreviewTarget | null>(null);
  const [hoverPreviewVisible, setHoverPreviewVisible] = useState(false);
  const [hoveredHandIdx, setHoveredHandIdx] = useState<number | null>(null);
  // Sequential draw flight: multi-card draws (e.g. draw 3) fly one card at a
  // time, landing on hand slots 0, 1, 2 ... so each arrival gets its own arc.
  const [drawFlight, setDrawFlight] = useState<{
    card: CardData;
    key: string;
    /** Hand slot this card lands on (and the number already revealed). */
    idx: number;
    /** Total cards being drawn in this batch. */
    total: number;
  } | null>(null);
  const [enemyDrawFlight, setEnemyDrawFlight] = useState<{
    card: CardData;
    key: string;
  } | null>(null);
  const [enemySummonFlight, setEnemySummonFlight] = useState<{
    card: CardData;
    key: string;
    slot: number;
  } | null>(null);
  const [landedHandIdx, setLandedHandIdx] = useState<number | null>(null);
  const [summonFxList, setSummonFxList] = useState<Array<{
    key: string;
    x: number;
    y: number;
    w: number;
    h: number;
    color: string;
    secondary: string;
  }>>([]);
  const drawFlightRef = useRef<HTMLDivElement | null>(null);
  const handRef = useRef<HTMLDivElement | null>(null);
  const enemyHandRef = useRef<HTMLDivElement | null>(null);
  const playerDeckRef = useRef<HTMLDivElement | null>(null);
  const enemyDeckRef = useRef<HTMLDivElement | null>(null);
  const enemyDrawFlightRef = useRef<HTMLDivElement | null>(null);
  const enemySummonFlightRef = useRef<HTMLDivElement | null>(null);
  const enemySummonPendingRef = useRef<{ working: BattleGridState; slot: number; card: CardData } | null>(null);
  /** Previous player hand, used to find cards that are genuinely new. */
  const prevHandRef = useRef<CardData[] | null>(null);
  /** Cards in the current draw batch, index 0 landing first. */
  const drawBatchRef = useRef<CardData[]>([]);
  /** Speed multiplier override while a multi-card draw sequence is running. */
  const drawMultiSpeedRef = useRef<number>(1);
  const [inspectedCardPreview, setInspectedCardPreview] = useState<{
    key: string;
    card: CardData;
    currentHealth: number;
    maxHealth: number;
    attack: number;
    label: string;
    rect: { left: number; top: number; width: number; height: number };
  } | null>(null);
  const [hitSlot, setHitSlot] = useState<{ side: 'player' | 'enemy'; slot: number } | null>(null);
  const [attackingSlot, setAttackingSlot] = useState<{ side: 'player' | 'enemy'; slot: number } | null>(null);
  const [arenaShake, setArenaShake] = useState(false);
  const [inspectGraveyard, setInspectGraveyard] = useState<'player' | 'enemy' | null>(null);
  const [deckPulse, setDeckPulse] = useState<{ player: boolean; enemy: boolean }>({
    player: false,
    enemy: false,
  });
  const [graveyardPulse, setGraveyardPulse] = useState<{ player: boolean; enemy: boolean }>({
    player: false,
    enemy: false,
  });
  const [combatLog, setCombatLog] = useState<string>(
    'Drag cards across fields, right-click to preview.'
  );

  const vfxRef = useRef<BattleVfxHandle | null>(null);
  const arenaScrollRef = useRef<HTMLDivElement | null>(null);
  const playerSlotRefs = useRef<(HTMLElement | null)[]>([]);
  const enemySlotRefs = useRef<(HTMLElement | null)[]>([]);
  const timeoutsRef = useRef<number[]>([]);
  const hoverOpenTimerRef = useRef<number | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const activeHoverKeyRef = useRef<string | null>(null);
  const uidCounterRef = useRef(1);
  const prevPileCountsRef = useRef({
    pDeck: grid.playerDeck.length,
    eDeck: grid.enemyDeck.length,
    pGy: grid.playerGraveyard.length,
    eGy: grid.enemyGraveyard.length,
  });

  useEffect(() => {
    const prev = prevPileCountsRef.current;
    const pDeckChanged = grid.playerDeck.length < prev.pDeck;
    const eDeckChanged = grid.enemyDeck.length < prev.eDeck;
    const pGyChanged = grid.playerGraveyard.length > prev.pGy;
    const eGyChanged = grid.enemyGraveyard.length > prev.eGy;

    prevPileCountsRef.current = {
      pDeck: grid.playerDeck.length,
      eDeck: grid.enemyDeck.length,
      pGy: grid.playerGraveyard.length,
      eGy: grid.enemyGraveyard.length,
    };

    const timers: number[] = [];
    if (pDeckChanged || eDeckChanged) {
      setDeckPulse({ player: pDeckChanged, enemy: eDeckChanged });
      timers.push(window.setTimeout(() => setDeckPulse({ player: false, enemy: false }), 580));
    }
    if (pGyChanged || eGyChanged) {
      setGraveyardPulse({ player: pGyChanged, enemy: eGyChanged });
      timers.push(
        window.setTimeout(() => setGraveyardPulse({ player: false, enemy: false }), 1150)
      );
    }
    return () => {
      timers.forEach((id) => clearTimeout(id));
    };
  }, [
    grid.playerDeck.length,
    grid.enemyDeck.length,
    grid.playerGraveyard.length,
    grid.enemyGraveyard.length,
  ]);

  const scheduleTimeout = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timeoutsRef.current.push(id);
    return id;
  };

  // Make-room slide for the fanned hand. The hand is centered and its card
  // overlap tightens as it fills up, so a drawn card shifts every remaining
  // card by a different amount. Each card is flipped from the layout position it
  // used to occupy to its new one (x, fan height and fan tilt), which keeps the
  // fan from jumping sideways and parts it slowly for the incoming card.
  const handLayoutRef = useRef<{ cards: CardData[]; lefts: number[] } | null>(null);
  const suppressHandSlideRef = useRef(false);

  useLayoutEffect(() => {
    const hand = handRef.current;
    if (!hand) return;
    const wrappers = Array.from(hand.children) as HTMLElement[];
    const cards = grid.playerHand;
    // offsetLeft is the layout position: unaffected by hover transforms and by
    // the slide animation itself, unlike getBoundingClientRect.
    const lefts = wrappers.map((el) => el.offsetLeft);
    const prev = handLayoutRef.current;
    handLayoutRef.current = { cards, lefts };

    if (!prev || prev.cards === cards) {
      // No hand change: a suppression left over from a re-deal is now stale.
      suppressHandSlideRef.current = false;
      return;
    }
    if (suppressHandSlideRef.current) {
      suppressHandSlideRef.current = false;
      return;
    }

    // Match each surviving card to the slot it occupied before the change.
    const used = new Array(prev.cards.length).fill(false);
    const previousLefts = cards.map((card) => {
      const oldIdx = prev.cards.findIndex((oldCard, k) => !used[k] && oldCard === card);
      if (oldIdx === -1) return null;
      used[oldIdx] = true;
      return { left: prev.lefts[oldIdx] ?? null, index: oldIdx };
    });

    const added = cards.length > prev.cards.length;
    // Draw spreads are paced by the HAND SPREAD SPEED option, so the fan parts
    // slowly while the card travels instead of snapping sideways. Cards leaving
    // the hand (summon) close the gap quickly.
    const slideMs = added ? settings.handSpreadSpeedMs : 340;
    const easing = added ? 'cubic-bezier(0.4, 0, 0.2, 1)' : 'cubic-bezier(0.22, 1, 0.36, 1)';

    wrappers.forEach((el, idx) => {
      const previous = previousLefts[idx];
      // Brand-new card: it flies in from the deck on its own, so leave it alone.
      if (!previous || previous.left === null) return;
      const dx = previous.left - lefts[idx];
      const oldPose = handFanPose(previous.index, prev.cards.length);
      const newPose = handFanPose(idx, cards.length);
      const dy = oldPose.lift - newPose.lift;
      const dRot = oldPose.deg - newPose.deg;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(dRot) < 0.2) return;
      // The individual translate/rotate properties compose with the card's own
      // transform, so hover lift and selection styling keep working mid-slide.
      el.animate(
        [
          { translate: `${dx}px ${dy}px`, rotate: `${dRot}deg` },
          { translate: '0px 0px', rotate: '0deg' },
        ],
        { duration: slideMs, easing, fill: 'backwards' }
      );
    });
  });

  // Detect a draw and launch the arc flight from deck to hand. Multi-draw
  // effects (for example ABYSSAL ORACLE drawing 3) queue one flight per card.
  // Length alone is not enough: a summon removes the played card and draws in
  // the same update, so compare card identities and take the brand-new prefix
  // (draws are prepended to the hand).
  // Layout timing: the new cards must be hidden in the same paint that adds
  // them, otherwise they flash in the hand before the flight takes over.
  useLayoutEffect(() => {
    const hand = grid.playerHand;
    const prevHand = prevHandRef.current;
    prevHandRef.current = hand;
    if (!prevHand) return;
    const prevSet = new Set(prevHand);
    const batch: CardData[] = [];
    for (const card of hand) {
      if (prevSet.has(card)) break;
      batch.push(card);
    }
    if (batch.length === 0) return;
    drawBatchRef.current = batch;
    setHoveredHandIdx(null);
    setDrawFlight({ card: batch[0], key: `draw-${Date.now()}-0`, idx: 0, total: batch.length });
  }, [grid.playerHand]);

  // Animate the flying card along a quadratic arc into the player's hand.
  useEffect(() => {
    if (!drawFlight) return;
    
    let animationCancelled = false;
    let retryCount = 0;
    const MAX_RETRIES = 10; // ~160ms max wait

    // Wait for DOM to be ready after React render, with retries
    const runAnimation = () => {
      if (animationCancelled) return;
      
      const el = drawFlightRef.current;
      const handEl = handRef.current;
      const deckEl = playerDeckRef.current;
      
      // If refs aren't ready yet, retry on next frame (up to MAX_RETRIES)
      if (!el || !handEl) {
        retryCount++;
        if (retryCount <= MAX_RETRIES) {
          requestAnimationFrame(runAnimation);
        } else {
          console.warn('[DrawAnimation] Refs not ready after retries, cancelling');
          setDrawFlight(null);
        }
        return;
      }

      // The draw sequence is exempt from reduced-motion: it is core feedback
      // (what card you drew and that it came from your deck), so it always plays.

      // Destination: the hand slot this card lands on (leftmost first).
      const targetEl =
        (handEl.children[drawFlight.idx] as HTMLElement | null) ??
        (handEl.firstElementChild as HTMLElement | null) ??
        handEl;
      const targetRect = targetEl.getBoundingClientRect();
      const ownRect = el.getBoundingClientRect();
      const handRect = handEl.getBoundingClientRect();

      // Origin: top card of your deck pile on the left. If the deck widget is
      // hidden (narrow screens), fall back to just left of the hand.
      const deckRect = deckEl?.getBoundingClientRect();
      const hasDeck = !!deckRect && deckRect.width > 0;
      const deckCx = hasDeck
        ? deckRect.left + deckRect.width / 2
        : Math.max(40, handRect.left - 24);
      const deckCy = hasDeck
        ? deckRect.top + deckRect.height * 0.35
        : handRect.top + handRect.height / 2;
      const startX = deckCx - ownRect.width / 2;
      const startY = deckCy - ownRect.height / 2;
      const endX = targetRect.left + targetRect.width / 2 - ownRect.width / 2;
      const endY = targetRect.top + targetRect.height / 2 - ownRect.height / 2;
      const ctrlX = (startX + endX) / 2;
      const ctrlY = Math.min(startY, endY) - Math.max(90, Math.abs(endX - startX) * 0.22);

      // Land perfectly aligned with the hand card's fan rotation
      const readRotation = (el: HTMLElement): number => {
        const m = getComputedStyle(el).transform;
        if (!m || m === 'none') return 0;
        const flat = m.match(/matrix\(([^)]+)\)/)?.[1] ?? m.match(/matrix3d\(([^)]+)\)/)?.[1];
        if (!flat) return 0;
        const v = flat.split(',').map((n) => Number(n.trim()));
        return v.length >= 2 ? (Math.atan2(v[1], v[0]) * 180) / Math.PI : 0;
      };
      const endRot = readRotation(targetEl);

      const steps = 80;
      const frames: Keyframe[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        // Ease the travel along the arc in/out while the height/banking follow raw t
        const te = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const mt = 1 - te;
        const x = mt * mt * startX + 2 * mt * te * ctrlX + te * te * endX;
        // Opening beat: the card pops up off the deck pile before arcing away.
        const pop =
          t < 0.22 ? -Math.sin((t / 0.22) * (Math.PI / 2)) * 36 * (1 - t) * (1 - t) : 0;
        const y = mt * mt * startY + 2 * mt * te * ctrlY + te * te * endY + pop;
        const lift = Math.sin(t * Math.PI);
        const z = lift * 140;
        const rx = -lift * 18;
        const ry = lift * 24;
        const rotZ = -24 * (1 - te) + endRot * te;
        let scale = 0.85 + 0.15 * t;
        if (t > 0.85) scale += Math.sin(((t - 0.85) / 0.15) * Math.PI) * 0.08;
        if (t >= 1) scale = 1;
        const opacity =
          Math.min(1, t * 10) * (t > 0.95 ? 1 - ((t - 0.95) / 0.05) * 0.12 : 1);
        frames.push({
          transform: `perspective(1050px) translate3d(${x}px, ${y}px, ${z}px) rotateX(${rx}deg) rotateY(${ry}deg) rotate(${rotZ}deg) scale(${scale})`,
          opacity,
          offset: t,
        });
      }

      // Arcane curved trail + drifting motes on the Canvas VFX layer.
      const drawBeam = getElementBeamColors(drawFlight.card.element);
      vfxRef.current?.spawnDrawTrail(
        startX + ownRect.width / 2,
        startY + ownRect.height / 2,
        endX + ownRect.width / 2,
        endY + ownRect.height / 2,
        drawBeam.color,
        drawBeam.secondary
      );

      soundEngine.playCardDraw();
      const batchTotalForSpeed = drawFlight.total;
      const speedMultiplier =
        batchTotalForSpeed > 1
          ? Math.max(1, settings.drawMultipleSpeed * batchTotalForSpeed)
          : Math.max(1, drawMultiSpeedRef.current);
      const drawDuration = Math.max(200, Math.round(settings.cardDrawSpeedMs / speedMultiplier));
      const anim = el.animate(frames, {
        duration: drawDuration,
        easing: 'linear',
        fill: 'forwards',
      });
      const landIdx = drawFlight.idx;
      const batchTotal = drawFlight.total;
      anim.onfinish = () => {
        if (animationCancelled) return;
        soundEngine.playCardDrawSettle();
        vfxRef.current?.spawnShockwave(
          endX + ownRect.width / 2,
          endY + ownRect.height / 2,
          drawBeam.color
        );
        setLandedHandIdx(landIdx);
        // Chain the next card of a multi-draw after a short beat so each
        // arrival reads as its own draw instead of a batch pop-in.
        const nextIdx = landIdx + 1;
        const nextCard = drawBatchRef.current[nextIdx];
        if (nextIdx < batchTotal && nextCard) {
          const gap = Math.max(50, Math.round(150 / speedMultiplier));
          const id = window.setTimeout(() => {
            if (animationCancelled) return;
            setDrawFlight({
              card: nextCard,
              key: `draw-${Date.now()}-${nextIdx}`,
              idx: nextIdx,
              total: batchTotal,
            });
          }, gap);
          timeoutsRef.current.push(id);
        } else {
          setDrawFlight(null);
        }
      };
      return () => {
        anim.cancel();
      };
    };

    // Start the retry loop
    const rafId = requestAnimationFrame(runAnimation);
    timeoutsRef.current.push(rafId as unknown as number);

    // Cleanup: cancel any pending retries and the animation
    return () => {
      animationCancelled = true;
      // Note: we can't cancel the rAF directly, but the animationCancelled flag
      // will prevent runAnimation from doing anything
    };
  }, [drawFlight, settings.cardDrawSpeedMs, settings.drawMultipleSpeed]);

  // Animate the enemy's draw: a face-down card flies from the enemy deck to the
  // enemy hand so the opponent's draw is visible, like the player's draw.
  useEffect(() => {
    if (!enemyDrawFlight) return;
    let animationCancelled = false;
    const runAnimation = () => {
      if (animationCancelled) return;
      const el = enemyDrawFlightRef.current;
      const handEl = enemyHandRef.current;
      const deckEl = enemyDeckRef.current;
      if (!el || !handEl) {
        requestAnimationFrame(runAnimation);
        return;
      }
      const handRect = handEl.getBoundingClientRect();
      const deckRect = deckEl?.getBoundingClientRect();
      const hasDeck = !!deckRect && deckRect.width > 0;
      // Destination: the hand slot closest to the deck (leftmost slot), so the
      // drawn card lands on the nearest empty position instead of the center.
      const targetEl =
        (handEl.children[0] as HTMLElement | null) ??
        (handEl.firstElementChild as HTMLElement | null) ??
        handEl;
      const targetRect = targetEl.getBoundingClientRect();
      const startX = hasDeck ? deckRect.left + deckRect.width / 2 - el.offsetWidth / 2 : handRect.right + 20;
      const startY = hasDeck ? deckRect.top + deckRect.height * 0.35 - el.offsetHeight / 2 : handRect.top;
      const endX = targetRect.left + targetRect.width / 2 - el.offsetWidth / 2;
      const endY = targetRect.top + targetRect.height / 2 - el.offsetHeight / 2;
      const ctrlX = (startX + endX) / 2;
      const ctrlY = Math.min(startY, endY) - Math.max(60, Math.abs(endX - startX) * 0.2);
      const steps = 60;
      const frames: Keyframe[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const te = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const mt = 1 - te;
        const x = mt * mt * startX + 2 * mt * te * ctrlX + te * te * endX;
        const y = mt * mt * startY + 2 * mt * te * ctrlY + te * te * endY;
        const opacity = Math.min(1, t * 8) * (t > 0.92 ? 1 - ((t - 0.92) / 0.08) * 0.2 : 1);
        frames.push({ transform: `translate3d(${x}px, ${y}px, 0px) scale(${0.9 + 0.1 * t})`, opacity, offset: t });
      }
      soundEngine.playCardDraw();
      const speedMultiplier = Math.max(1, drawMultiSpeedRef.current);
      const drawDuration = Math.max(200, Math.round(settings.cardDrawSpeedMs / speedMultiplier));
      const anim = el.animate(frames, { duration: drawDuration, easing: 'linear', fill: 'forwards' });
      anim.onfinish = () => {
        if (animationCancelled) return;
        soundEngine.playCardDrawSettle();
        setEnemyDrawFlight(null);
      };
      return () => anim.cancel();
    };
    const rafId = requestAnimationFrame(runAnimation);
    return () => {
      animationCancelled = true;
    };
  }, [enemyDrawFlight, settings.cardDrawSpeedMs, settings.drawMultipleSpeed]);

  // Animate the enemy summon: a card is dragged from the enemy hand to the target
  // slot, like the player dragging a card, so the opponent's play is visible.
  useEffect(() => {
    if (!enemySummonFlight) return;
    let animationCancelled = false;
    const runAnimation = () => {
      if (animationCancelled) return;
      const el = enemySummonFlightRef.current;
      const slotEl = enemySlotRefs.current[enemySummonFlight.slot];
      const handEl = enemyHandRef.current;
      if (!el) {
        requestAnimationFrame(runAnimation);
        return;
      }
      const handRect = handEl?.getBoundingClientRect();
      const slotRect = slotEl?.getBoundingClientRect();
      const startX = handRect ? handRect.left + handRect.width * 0.5 - el.offsetWidth / 2 : window.innerWidth * 0.5;
      const startY = handRect ? handRect.top + handRect.height * 0.5 - el.offsetHeight / 2 : window.innerHeight * 0.2;
      const endX = slotRect ? slotRect.left + slotRect.width / 2 - el.offsetWidth / 2 : startX;
      const endY = slotRect ? slotRect.top + slotRect.height / 2 - el.offsetHeight / 2 : startY;
      const ctrlX = (startX + endX) / 2;
      const ctrlY = Math.min(startY, endY) - Math.max(40, Math.abs(endX - startX) * 0.15);
      const steps = 40;
      const frames: Keyframe[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const te = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const mt = 1 - te;
        const x = mt * mt * startX + 2 * mt * te * ctrlX + te * te * endX;
        const y = mt * mt * startY + 2 * mt * te * ctrlY + te * te * endY;
        const rot = (1 - te) * -6 + te * 0;
        const scale = 1 + Math.sin(t * Math.PI) * 0.06;
        const opacity = Math.min(1, t * 6 + 0.2);
        frames.push({ transform: `translate3d(${x}px, ${y}px, 0px) rotate(${rot}deg) scale(${scale})`, opacity, offset: t });
      }
      soundEngine.playClick();
      const anim = el.animate(frames, { duration: settings.cardDragSpeedMs, easing: 'linear', fill: 'forwards' });
      anim.onfinish = () => {
        if (animationCancelled) return;
        soundEngine.playCardSlam();
        const pending = enemySummonPendingRef.current;
        enemySummonPendingRef.current = null;
        if (pending) {
          const sumRes = summonCardToSlot(
            pending.working,
            'enemy',
            0,
            pending.slot,
            `e-u-${uidCounterRef.current++}`,
            true
          );
          if (sumRes.summoned) {
            let working = sumRes.nextState;
            setGrid(working);
            const beam = spawnSummonPortal('enemy', pending.slot, pending.card);
            setSummoningKeys((current) => ({ ...current, [sumRes.nextState.enemyBoard[pending.slot]?.uid ?? '']: true }));
            scheduleTimeout(() => {
              const summonedUnit = sumRes.nextState.enemyBoard[pending.slot];
              if (summonedUnit) {
                setSummoningKeys((current) => {
                  const next = { ...current };
                  delete next[summonedUnit.uid];
                  return next;
                });
              }
            }, summonGrowLifetimeMs);
            const pos = getSlotCenter('enemy', pending.slot);
            vfxRef.current?.spawnSummonPuff(pos.x, pos.y, beam.color, beam.secondary);
            sumRes.events.forEach((ev) => playHitVfx(ev, pending.card));
            setCombatLog(`Enemy summoned ${pending.card.name} to Slot ${pending.slot + 1}!`);
            // Sequential draws from on-summon effect (e.g. ABYSSAL ORACLE).
            const intended = sumRes.intendedDraw;
            if (intended > 0) {
              const multi = intended > 1 ? Math.max(1, settings.drawMultipleSpeed * intended) : 1;
              drawMultiSpeedRef.current = multi;
              let rem = intended;
              let w = working;
              const gap = Math.max(80, Math.round((settings.cardDrawSpeedMs + 150) / multi));
              const finalDelay = Math.max(80, Math.round((settings.cardDrawSpeedMs + 100) / multi));
              const drawOne = () => {
                const next = drawCardForSide(w, 'enemy');
                if (next === w) { rem = 0; return; }
                const drawnCard = next.enemyHand[0];
                w = next;
                setGrid(w);
                setEnemyDrawFlight({ card: drawnCard, key: `enemy-draw-${Date.now()}` });
                rem--;
                if (rem > 0) {
                  const id = window.setTimeout(drawOne, gap);
                  timeoutsRef.current.push(id);
                } else {
                  const id = window.setTimeout(() => {
                    setEnemyDrawFlight(null);
                    drawMultiSpeedRef.current = 1;
                    runEnemyAttacks(w);
                  }, finalDelay);
                  timeoutsRef.current.push(id);
                }
              };
              const id = window.setTimeout(drawOne, Math.max(100, settings.aiSummonDelayMs));
              timeoutsRef.current.push(id);
            } else {
              const id = window.setTimeout(() => runEnemyAttacks(working), Math.max(100, settings.aiSummonDelayMs));
              timeoutsRef.current.push(id);
            }
          }
        }
        setEnemySummonFlight(null);
      };
      return () => anim.cancel();
    };
    const rafId = requestAnimationFrame(runAnimation);
    timeoutsRef.current.push(rafId as unknown as number);
    return () => {
      animationCancelled = true;
    };
  }, [enemySummonFlight, settings.cardDragSpeedMs, settings.cardDrawSpeedMs, settings.aiSummonDelayMs]);

  useEffect(() => {
    if (landedHandIdx === null) return;
    const id = window.setTimeout(() => setLandedHandIdx(null), 480);
    return () => clearTimeout(id);
  }, [landedHandIdx]);

  // Auto-center the 9-slot arena on Slot 5 (Center Hero) on narrow mobile/tablet viewports
  useEffect(() => {
    const centerArena = () => {
      const el = arenaScrollRef.current;
      const heroEl = playerSlotRefs.current[4];
      if (!el || el.scrollWidth <= el.clientWidth) return;
      if (heroEl) {
        heroEl.scrollIntoView({ inline: 'center', block: 'nearest' });
      } else {
        el.scrollLeft = Math.round((el.scrollWidth - el.clientWidth) * 0.5);
      }
    };
    const raf = window.requestAnimationFrame(centerArena);
    window.addEventListener('resize', centerArena);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', centerArena);
      timeoutsRef.current.forEach((id) => clearTimeout(id));
      timeoutsRef.current = [];
      if (hoverOpenTimerRef.current !== null) clearTimeout(hoverOpenTimerRef.current);
      if (hoverCloseTimerRef.current !== null) clearTimeout(hoverCloseTimerRef.current);
      if (wheelHideTimerRef.current !== null) clearTimeout(wheelHideTimerRef.current);
      Object.values(fieldEffectTimersRef.current).forEach((id) => clearTimeout(id));
      fieldEffectTimersRef.current = {};
    };
  }, []);

  // Cinematic battle start: fade in the view, show both heroes as large portrait
  // circles, then summon them from those circles into the field, then deal hand.
  useEffect(() => {
    const fadeInMs = Math.max(300, settings.introFadeInMs ?? 1000);
    const portraitMs = Math.max(1000, settings.heroPortraitShowMs ?? 3000);
    const transformMs = Math.max(300, settings.heroCardTransformMs ?? 700);
    const summonMs = Math.max(300, settings.heroSummonTransitionMs ?? 1200);
    // Intro turned off: skip the hero summon and go straight to the first draw.
    if (settings.playBattleIntro === false) {
      setIntroActive(false);
      setIsPaused(false);
      prevHandRef.current = [];
      setGrid((prev) => ({ ...prev, playerHand: [...prev.playerHand] }));
      return;
    }
    setIntroActive(true);
    setIntroPhase('fadein');
    setIsPaused(true);
    const t1 = window.setTimeout(() => {
      setIntroPhase('portraits');
    }, fadeInMs);
    const t2 = window.setTimeout(() => {
      setIntroPhase('transform');
    }, fadeInMs + portraitMs);
    const t3 = window.setTimeout(() => {
      setIntroPhase('summon');
      setArenaShake(true);
      const pHero = grid.playerBoard[4];
      const eHero = grid.enemyBoard[4];
      if (pHero) spawnSummonPortal('player', 4, pHero.card);
      if (eHero) spawnSummonPortal('enemy', 4, eHero.card);
    }, fadeInMs + portraitMs + transformMs);
    const t4 = window.setTimeout(() => {
      setArenaShake(false);
      setIntroActive(false);
      setIsPaused(false);
      setHeroRevealActive(true);
      scheduleTimeout(() => setHeroRevealActive(false), summonGrowLifetimeMs);
      // Trigger the initial draw animation for the first hand.
      prevHandRef.current = [];
      setGrid((prev) => ({ ...prev, playerHand: [...prev.playerHand] }));
    }, fadeInMs + portraitMs + transformMs + summonMs);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (resultSnapshot) {
      onGameStateChange('gameover');
    } else if (isPaused && !introActive) {
      onGameStateChange('paused');
    } else {
      onGameStateChange('playing');
    }
  }, [isPaused, resultSnapshot, introActive, onGameStateChange]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (resultSnapshot) return;
      if (e.key === 'Escape' && inspectedCardPreview) {
        e.preventDefault();
        setInspectedCardPreview(null);
        return;
      }
      if (e.key === 'Escape' && inspectGraveyard) {
        e.preventDefault();
        setInspectGraveyard(null);
        return;
      }
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setHoverPreview(null);
        setIsPaused((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [resultSnapshot, inspectedCardPreview, inspectGraveyard]);

  const cancelHoverTimers = () => {
    if (hoverOpenTimerRef.current !== null) {
      clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
    if (hoverCloseTimerRef.current !== null) {
      clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  };

  const openHoverPreview = (
    target: Omit<HoverPreviewTarget, 'rect'>,
    anchorEl: HTMLElement
  ) => {
    if (phase !== 'player' || isPaused || resultSnapshot || inspectedCardPreview) return;
    if (dragSource !== null) return;
    // Enlarge mode turns hand hover into an in-place zoom instead of the big preview.
    if (settings.handPreviewMode === 'enlarge' && target.source === 'hand') return;

    cancelHoverTimers();
    activeHoverKeyRef.current = target.key ?? null;
    const r = anchorEl.getBoundingClientRect();
    const nextTarget: HoverPreviewTarget = {
      ...target,
      rect: { left: r.left, top: r.top, width: r.width, height: r.height },
    };

    // If a preview is already open for the same card, just refresh its rect.
    if (hoverPreview && hoverPreview.key === (target.key ?? null)) {
      setHoverPreview(nextTarget);
      setHoverPreviewVisible(true);
      return;
    }

    // If a preview is already open for a DIFFERENT card, close it right away and
    // do NOT show the new card until the configured appear (hover dwell) delay
    // has passed. This prevents switching cards from bypassing the wait time.
    if (hoverPreview) {
      cancelHoverTimers();
      activeHoverKeyRef.current = target.key ?? null;
      setHoverPreviewVisible(false);
      setHoverPreview(null);
      const delay =
        target.source === 'hand' ? settings.handPreviewAppearMs : settings.fieldPreviewAppearMs;
      hoverOpenTimerRef.current = window.setTimeout(() => {
        if (activeHoverKeyRef.current !== (target.key ?? null)) return;
        setHoverPreview(nextTarget);
        setHoverPreviewVisible(false);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => setHoverPreviewVisible(true));
        });
        hoverOpenTimerRef.current = null;
      }, delay);
      return;
    }

    // Appear delay comes from Options, detected by card source (hand vs field).
    const delay =
      target.source === 'hand' ? settings.handPreviewAppearMs : settings.fieldPreviewAppearMs;
    hoverOpenTimerRef.current = window.setTimeout(() => {
      setHoverPreview(nextTarget);
      setHoverPreviewVisible(false);
      // Double rAF lets the fade-in transition run from opacity 0.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setHoverPreviewVisible(true));
      });
      hoverOpenTimerRef.current = null;
    }, delay);
  };

  const scheduleHoverClose = (leavingKey?: string) => {
    // If the pointer has already moved onto another card, do not schedule a close
    // for the card we are leaving; the new card keeps the preview alive.
    const keyToCheck = leavingKey ?? hoverPreview?.key ?? null;
    if (keyToCheck && activeHoverKeyRef.current && activeHoverKeyRef.current !== keyToCheck) {
      return;
    }
    if (hoverOpenTimerRef.current !== null) {
      clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
    if (hoverCloseTimerRef.current !== null) {
      clearTimeout(hoverCloseTimerRef.current);
    }
    // Disappear delay (Options, by source) keeps the preview up briefly after the
    // pointer leaves, then it fades out over the fade-out duration and unmounts.
    const isHandPreview = hoverPreview?.source === 'hand';
    const fadeOutMs = !hoverPreview
      ? 0
      : isHandPreview
      ? settings.handPreviewFadeOutMs
      : settings.fieldPreviewFadeOutMs;
    const disappearMs = !hoverPreview
      ? 0
      : isHandPreview
      ? settings.handPreviewDisappearMs
      : settings.fieldPreviewDisappearMs;
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setHoverPreviewVisible(false);
      hoverCloseTimerRef.current = window.setTimeout(() => {
        activeHoverKeyRef.current = null;
        setHoverPreview(null);
        hoverCloseTimerRef.current = null;
      }, fadeOutMs);
    }, disappearMs);
  };

  const closeHoverImmediately = () => {
    cancelHoverTimers();
    activeHoverKeyRef.current = null;
    setHoverPreviewVisible(false);
    setHoverPreview(null);
  };

  const getSlotCenter = (side: 'player' | 'enemy', slot: number) => {
    const el = side === 'player' ? playerSlotRefs.current[slot] : enemySlotRefs.current[slot];
    if (!el) {
      return {
        x: window.innerWidth * 0.5,
        y: side === 'player' ? window.innerHeight * 0.54 : window.innerHeight * 0.34,
      };
    }
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
  };

  const playHitVfx = useCallback(
    (
      ev: GridCombatHitEvent,
      cardOrElement: CardData | CardData['element'],
      modeOverride?: EffectModeId
    ) => {
      const isSupportEvent = Boolean(ev.heal && ev.damage === 0);
      const targetSide = isSupportEvent ? ev.side : ev.side === 'player' ? 'enemy' : 'player';
      const fromPos = getSlotCenter(ev.side, ev.fromSlot);
      const toPos = getSlotCenter(targetSide, ev.toSlot);

      const cardObj = typeof cardOrElement === 'string' ? null : cardFromLibrary(cardOrElement);
      const cardElement = typeof cardOrElement === 'string' ? cardOrElement : cardObj!.element;
      const effectiveMode = modeOverride ?? ev.mode;
      const attackSpec = cardObj ? resolveBattleModeActionVisual(cardObj, effectiveMode) : null;
      const vfxType = attackSpec ? attackSpec.vfxType : mapElementToVfx(cardElement);
      const beamColor = attackSpec ? attackSpec.beamColor : ev.color;
      const beamSecondary = attackSpec ? attackSpec.beamSecondary : ev.secondary;
      const spawnSkulls =
        (attackSpec
          ? attackSpec.spawnSkulls
          : cardElement === 'DARK' || cardElement === 'POISON / DARK') || ev.ko;

      soundEngine.playAbility(vfxType, ev.ko || Boolean(attackSpec?.isCrit));

      setAttackingSlot({ side: ev.side, slot: ev.fromSlot });
      scheduleTimeout(() => setAttackingSlot(null), 360);

      vfxRef.current?.spawnShockwave(fromPos.x, fromPos.y, beamColor);
      vfxRef.current?.triggerBeam({
        fromX: fromPos.x,
        fromY: fromPos.y,
        toX: toPos.x,
        toY: toPos.y,
        beamColor,
        beamSecondary,
        vfxType,
        damageText: ev.damage > 0 ? `-${ev.damage}` : undefined,
        healText: ev.heal ? `+${ev.heal} HP` : undefined,
        isCrit: ev.ko || Boolean(attackSpec?.isCrit),
        spawnSkulls,
      });

      if (ev.selfHeal && ev.selfHeal > 0) {
        vfxRef.current?.spawnFloatingText(fromPos.x, fromPos.y - 26, `+${ev.selfHeal} HP`, '#4ade80', false);
      } else if (ev.shieldAmount && ev.shieldAmount > 0) {
        const shieldTarget = isSupportEvent ? toPos : fromPos;
        vfxRef.current?.spawnFloatingText(
          shieldTarget.x,
          shieldTarget.y - 26,
          `+${ev.shieldAmount} SHIELD`,
          '#7dd3fc',
          false
        );
      }

      if (ev.damage > 0) {
        setHitSlot({ side: targetSide, slot: ev.toSlot });
        setArenaShake(true);
        scheduleTimeout(() => setHitSlot(null), 320);
        scheduleTimeout(() => setArenaShake(false), 300);
      }
    },
    [allCards]
  );

  const toggleEffectKey = (key: string) => {
    setEffectOpenKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const summonGrowLifetimeMs = Math.max(0, settings.summonEnlargeDelayMs ?? 150) + 700;

  const cardFromLibrary = (card: CardData) =>
    allCards.find((candidate) => candidate.id === card.id) ?? card;

  const getUnitActiveMode = (cardKey: string, card: CardData): EffectModeId => {
    const libCard = cardFromLibrary(card);
    return (
      unitWheelModes[cardKey] ??
      libCard.attackMode ??
      libCard.effectTrigger?.mode ??
      'strike'
    );
  };

  const activateFieldEffect = (cardKey: string, card: CardData, mode: EffectModeId) => {
    const previousTimer = fieldEffectTimersRef.current[cardKey];
    if (previousTimer !== undefined) {
      clearTimeout(previousTimer);
      delete fieldEffectTimersRef.current[cardKey];
    }

    if (!effectAuraForMode(card, mode)) {
      setActiveFieldEffectModes((current) => {
        if (current[cardKey] === undefined) return current;
        const next = { ...current };
        delete next[cardKey];
        return next;
      });
      return;
    }

    setActiveFieldEffectModes((current) => ({ ...current, [cardKey]: mode }));
    const durationMs = effectDurationForMode(card, mode);
    if (durationMs === null) return;

    const timerId = window.setTimeout(() => {
      if (fieldEffectTimersRef.current[cardKey] !== timerId) return;
      delete fieldEffectTimersRef.current[cardKey];
      setActiveFieldEffectModes((current) => {
        if (current[cardKey] !== mode) return current;
        const next = { ...current };
        delete next[cardKey];
        return next;
      });
    }, durationMs);
    fieldEffectTimersRef.current[cardKey] = timerId;
  };

  const handleFieldCardWheelStep = (cardKey: string, card: CardData, dir: 1 | -1) => {
    if (isPaused || resultSnapshot || inspectedCardPreview || introActive) return;
    closeHoverImmediately();
    if (wheelHideTimerRef.current !== null) {
      clearTimeout(wheelHideTimerRef.current);
    }
    const durationMs = Math.max(500, settings.scrollWheelDurationMs ?? 2000);
    wheelHideTimerRef.current = window.setTimeout(() => {
      setFieldWheel(null);
      wheelHideTimerRef.current = null;
    }, durationMs);
    const libCard = cardFromLibrary(card);
    const fallbackIdx = Math.max(
      0,
      SCROLL_WHEEL_SLOTS.findIndex(
        (s) => s.id === (libCard.attackMode ?? libCard.effectTrigger?.mode ?? 'strike')
      )
    );
    const currentIndex = fieldWheelIndexByKeyRef.current[cardKey] ?? fallbackIdx;
    const nextIndex = stepScrollWheelIndex(currentIndex, dir, SCROLL_WHEEL_SLOTS.length);
    fieldWheelIndexByKeyRef.current[cardKey] = nextIndex;
    const chosenMode = SCROLL_WHEEL_SLOTS[nextIndex].id;
    setFieldWheel({ key: cardKey, index: nextIndex });
    setUnitWheelModes((prev) => ({ ...prev, [cardKey]: chosenMode }));
    activateFieldEffect(cardKey, libCard, chosenMode);
  };

  const resetMatch = () => {
    timeoutsRef.current.forEach((id) => clearTimeout(id));
    timeoutsRef.current = [];
    if (wheelHideTimerRef.current !== null) {
      clearTimeout(wheelHideTimerRef.current);
      wheelHideTimerRef.current = null;
    }
    setFieldWheel(null);
    fieldWheelIndexByKeyRef.current = {};
    Object.values(fieldEffectTimersRef.current).forEach((id) => clearTimeout(id));
    fieldEffectTimersRef.current = {};
    setActiveFieldEffectModes({});
    setUnitWheelModes({});
    setSummoningKeys({});
    setHoverCardExplain(null);
    closeHoverImmediately();
    setGrid(
      createInitialBattleGridState(allCards, chosenHeroIds, {
        leadHeroId: battleLeadHeroId,
        cardIds: battleDeckCardIds,
      })
    );
    setPhase('player');
    setIsPaused(false);
    setResultSnapshot(null);
    setInspectedCardPreview(null);
    setInspectGraveyard(null);
    setEnemyDrawFlight(null);
    setEnemySummonFlight(null);
    enemySummonPendingRef.current = null;
    setIntroActive(false);
    setSelectedHandIdx(null);
    setDragSource(null);
    setSelectedAttackerSlot(null);
    setHitSlot(null);
    // A fresh match re-deals the whole hand: do not slide it like a draw.
    suppressHandSlideRef.current = true;
    setCombatLog('Drag cards across fields, right-click to preview.');
  };

  const finishIfEnded = (stateToCheck: BattleGridState): boolean => {
    const check = checkBattleGridVictory(stateToCheck);
    if (!check.finished) return false;
    closeHoverImmediately();
    if (check.victory) soundEngine.playVictory();
    else soundEngine.playDefeat();
    setResultSnapshot({
      turns: stateToCheck.turnNumber,
      totalDamageDealt: stateToCheck.totalDamageDealt,
      unitsSummoned: stateToCheck.unitsSummoned,
      enemiesDefeated: stateToCheck.enemiesDefeated,
      victory: check.victory,
    });
    return true;
  };

  const spawnSummonPortal = (
    side: 'player' | 'enemy',
    slot: number,
    card: CardData
  ) => {
    const currentCard = allCards.find((candidate) => candidate.id === card.id) ?? card;
    const beam = summonArtColors(currentCard.summonArt, currentCard.element);
    const el =
      side === 'player' ? playerSlotRefs.current[slot] : enemySlotRefs.current[slot];
    if (!el) return beam;
    const r = el.getBoundingClientRect();
    const key = `summon-fx-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setSummonFxList((cur) => [
      ...cur,
      {
        key,
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
        w: r.width,
        h: r.height,
        color: beam.color,
        secondary: beam.secondary,
      },
    ]);
    scheduleTimeout(() => {
      setSummonFxList((cur) => cur.filter((fx) => fx.key !== key));
    }, 1150);
    return beam;
  };

  const executeSummon = (handIndex: number, slotIndex: number) => {
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    const card = grid.playerHand[handIndex];
    if (!card) return;

    const uid = `p-u-${uidCounterRef.current++}`;
    const res = summonCardToSlot(grid, 'player', handIndex, slotIndex, uid, true);
    if (!res.summoned) return;

    soundEngine.playCardSlam();
    closeHoverImmediately();
    setHoveredHandIdx(null); // Clear hover so remaining cards don't animate on fan rearrange
    setGrid(res.nextState);
    setSelectedHandIdx(null);
    setDragSource(null);
    const summonedUnit = res.nextState.playerBoard[slotIndex];
    if (summonedUnit) {
      setSummoningKeys((current) => ({ ...current, [summonedUnit.uid]: true }));
      scheduleTimeout(() => {
        setSummoningKeys((current) => {
          const next = { ...current };
          delete next[summonedUnit.uid];
          return next;
        });
      }, summonGrowLifetimeMs);
    }
    const beam = spawnSummonPortal('player', slotIndex, card);

    scheduleTimeout(() => {
      const pos = getSlotCenter('player', slotIndex);
      vfxRef.current?.spawnSummonPuff(pos.x, pos.y, beam.color, beam.secondary);
      res.events.forEach((ev) => playHitVfx(ev, card));
    }, 60);

    if (res.events.length > 0) {
      const totalBurst = res.events.reduce((acc, e) => acc + e.damage, 0);
      setCombatLog(
        totalBurst > 0
          ? `${card.name} summoned to Slot ${slotIndex + 1} · On-Summon dealt ${totalBurst} damage!`
          : `${card.name} summoned to Slot ${slotIndex + 1} · Blessed adjacent allies!`
      );
    } else {
      setCombatLog(`${card.name} deployed to Slot ${slotIndex + 1}.`);
    }

    const intendedDraw = res.intendedDraw ?? 0;
    if (intendedDraw > 0) {
      setCombatLog(
        (prev) => `${prev} · Drawing ${intendedDraw} card${intendedDraw === 1 ? '' : 's'}...`
      );
      const multi = intendedDraw > 1 ? Math.max(1, settings.drawMultipleSpeed * intendedDraw) : 1;
      drawMultiSpeedRef.current = multi;
      let working = res.nextState;
      let rem = intendedDraw;
      const gap = Math.max(80, Math.round((settings.cardDrawSpeedMs + 150) / multi));
      const drawOne = () => {
        const next = drawCardForSide(working, 'player');
        if (next === working) { rem = 0; drawMultiSpeedRef.current = 1; return; }
        working = next;
        setGrid(working);
        rem--;
        if (rem > 0) {
          const id = window.setTimeout(drawOne, gap);
          timeoutsRef.current.push(id);
        } else {
          const id = window.setTimeout(() => { drawMultiSpeedRef.current = 1; }, gap);
          timeoutsRef.current.push(id);
        }
      };
      const id = window.setTimeout(drawOne, 220);
      timeoutsRef.current.push(id);
    }

    scheduleTimeout(() => {
      finishIfEnded(res.nextState);
    }, 360);
  };

  const handleMoveOrSwapSlot = (fromSlot: number, toSlot: number) => {
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    const movingUnit = grid.playerBoard[fromSlot];
    const targetUnit = grid.playerBoard[toSlot];
    const res = moveOrSwapBoardUnit(grid, 'player', fromSlot, toSlot);
    if (!res.moved || !movingUnit) return;

    soundEngine.playCardSlam();
    closeHoverImmediately();
    setGrid(res.nextState);
    setSelectedAttackerSlot(null);
    setSelectedHandIdx(null);
    setDragSource(null);

    const pos = getSlotCenter('player', toSlot);
    const beam = getElementBeamColors(movingUnit.card.element);
    vfxRef.current?.spawnShockwave(pos.x, pos.y, beam.color);

    if (res.action === 'swap' && targetUnit) {
      setCombatLog(
        `Swapped ${movingUnit.card.name} (Slot ${toSlot + 1}) with ${targetUnit.card.name} (Slot ${fromSlot + 1}).`
      );
    } else {
      setCombatLog(`Repositioned ${movingUnit.card.name} to Slot ${toSlot + 1}.`);
    }
  };

  const parseDragPayload = (
    e: React.DragEvent<HTMLElement>
  ): { type: 'hand'; index: number } | { type: 'board'; slot: number } | null => {
    const jsonRaw = e.dataTransfer.getData('application/x-abyssal-drag');
    if (jsonRaw) {
      try {
        const parsed = JSON.parse(jsonRaw) as { type?: string; index?: number; slot?: number };
        if (parsed.type === 'hand' && typeof parsed.index === 'number') {
          return { type: 'hand', index: parsed.index };
        }
        if (parsed.type === 'board' && typeof parsed.slot === 'number') {
          return { type: 'board', slot: parsed.slot };
        }
      } catch {
        // Fallback below
      }
    }
    const plain = e.dataTransfer.getData('text/plain');
    if (plain.startsWith('board:')) {
      const slot = Number(plain.slice(6));
      if (!Number.isNaN(slot)) return { type: 'board', slot };
    } else if (plain !== '') {
      const idx = Number(plain);
      if (!Number.isNaN(idx)) return { type: 'hand', index: idx };
    }
    return dragSource;
  };

  const handleHandCardClick = (handIndex: number) => {
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    closeHoverImmediately();
    setSelectedAttackerSlot(null);
    setSelectedHandIdx((prev) => (prev === handIndex ? null : handIndex));
    const card = grid.playerHand[handIndex];
    if (card) {
      if (grid.summonsRemaining <= 0) {
        setCombatLog('Summon limit (2/turn) reached — strike with board units or End Turn.');
      } else {
        setCombatLog(`Click any glowing Slot (1–9) to summon ${card.name} (or double-click card).`);
      }
    }
  };

  const handleHandCardDoubleClick = (handIndex: number) => {
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    if (grid.summonsRemaining <= 0) return;
    const openSlot = QUICK_SUMMON_PRIORITY.find((idx) => grid.playerBoard[idx] === null);
    if (openSlot === undefined) {
      setCombatLog('All 9 Player Slots are occupied!');
      return;
    }
    executeSummon(handIndex, openSlot);
  };

  const handleSummonToSlot = (slotIndex: number) => {
    if (selectedHandIdx === null) return;
    executeSummon(selectedHandIdx, slotIndex);
  };

  const handleDropOnPlayerSlot = (slotIndex: number, e: React.DragEvent<HTMLElement>) => {
    const payload = parseDragPayload(e);
    setDragSource(null);
    if (!payload) return;
    if (payload.type === 'hand') {
      executeSummon(payload.index, slotIndex);
    } else if (payload.type === 'board') {
      handleMoveOrSwapSlot(payload.slot, slotIndex);
    }
  };

  const executeBoardAttack = (attackerSlot: number, targetSlot: number) => {
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    const attacker = grid.playerBoard[attackerSlot];
    if (!attacker) return;
    const libCard = cardFromLibrary(attacker.card);
    const activeMode = getUnitActiveMode(attacker.uid, attacker.card);
    const res = resolveBoardUnitAttack(grid, 'player', attackerSlot, targetSlot, activeMode);
    if (!res.event) return;

    // Trigger the configured Effect Trigger visual art for this unit's active mode on attack!
    activateFieldEffect(attacker.uid, libCard, activeMode);

    setGrid(res.nextState);
    setSelectedAttackerSlot(null);
    setDragSource(null);
    playHitVfx(res.event, libCard, activeMode);
    const extraNote = res.event.selfHeal
      ? ` · Healed +${res.event.selfHeal} HP!`
      : res.event.shieldAmount
      ? ` · Ward +${res.event.shieldAmount}`
      : '';
    setCombatLog(
      `${res.event.label} dealt ${res.event.damage} damage${res.event.ko ? ' (KO!)' : ''}${extraNote}`
    );

    scheduleTimeout(() => {
      finishIfEnded(res.nextState);
    }, 420);
  };

  const executeBoardSupportCast = (casterSlot: number, targetSlot: number, mode: 'heal' | 'shield') => {
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    const caster = grid.playerBoard[casterSlot];
    if (!caster) return;
    const libCard = cardFromLibrary(caster.card);
    const res = resolveBoardUnitSupportAction(grid, 'player', casterSlot, targetSlot, mode);
    if (!res.event) return;

    activateFieldEffect(caster.uid, libCard, mode);
    setGrid(res.nextState);
    setSelectedAttackerSlot(null);
    setDragSource(null);
    playHitVfx(res.event, libCard, mode);
    const targetUnit = grid.playerBoard[targetSlot];
    setCombatLog(
      mode === 'shield'
        ? `${caster.card.name} cast Shield Ward on ${targetUnit?.card.name ?? 'ally'} (+${res.event.heal ?? 0} HP)!`
        : `${caster.card.name} healed ${targetUnit?.card.name ?? 'ally'} for +${res.event.heal ?? 0} HP!`
    );
  };

  const handlePlayerBoardCardClick = (slotIndex: number) => {
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    closeHoverImmediately();
    const unit = grid.playerBoard[slotIndex];
    if (!unit) return;
    setSelectedHandIdx(null);

    if (selectedAttackerSlot !== null && selectedAttackerSlot !== slotIndex) {
      const selectedCaster = grid.playerBoard[selectedAttackerSlot];
      if (selectedCaster && !selectedCaster.hasAttacked) {
        const activeMode = getUnitActiveMode(selectedCaster.uid, selectedCaster.card);
        if (activeMode === 'heal' || activeMode === 'shield') {
          executeBoardSupportCast(selectedAttackerSlot, slotIndex, activeMode);
          return;
        }
      }
    }

    if (unit.hasAttacked) {
      setCombatLog(`${unit.card.name} already acted this turn — drag it to reposition.`);
      return;
    }
    soundEngine.playClick();
    setSelectedAttackerSlot((prev) => (prev === slotIndex ? null : slotIndex));
    const activeMode = getUnitActiveMode(unit.uid, unit.card);
    setCombatLog(
      activeMode === 'heal' || activeMode === 'shield'
        ? `✦ READY (${activeMode.toUpperCase()}): ${unit.card.name} — click an Ally to ${activeMode}, or Enemy to strike!`
        : `⚔ READY (${activeMode.toUpperCase()}): ${unit.card.name} — now LEFT CLICK an Enemy card to trigger & strike!`
    );
  };

  const handleEnemyBoardCardClick = (targetSlot: number) => {
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    closeHoverImmediately();
    const enemyUnit = grid.enemyBoard[targetSlot];
    if (!enemyUnit) return;

    if (selectedAttackerSlot === null) {
      setCombatLog('Click one of your ready units on the field first to select it, then click an Enemy card to strike!');
      return;
    }

    const attacker = grid.playerBoard[selectedAttackerSlot];
    if (!attacker || attacker.hasAttacked || attacker.currentHealth <= 0) {
      setCombatLog('Selected unit has already attacked or is defeated. Choose another ready unit.');
      setSelectedAttackerSlot(null);
      return;
    }

    executeBoardAttack(selectedAttackerSlot, targetSlot);
  };

  const handleDropOnEnemyCard = (targetSlot: number, e: React.DragEvent<HTMLDivElement>) => {
    const payload = parseDragPayload(e);
    setDragSource(null);
    if (!payload || payload.type !== 'board') return;
    executeBoardAttack(payload.slot, targetSlot);
  };

  const openRightClickPreview = (params: {
    key: string;
    card: CardData;
    currentHealth: number;
    maxHealth: number;
    attack: number;
    label: string;
    rect?: { left: number; top: number; width: number; height: number };
  }) => {
    closeHoverImmediately();
    soundEngine.playCardOverlay();
    const rect = params.rect ?? {
      left: window.innerWidth / 2 - 120,
      top: window.innerHeight / 2 - 170,
      width: 240,
      height: 340,
    };
    setInspectedCardPreview({ ...params, rect });
  };

  const beginHandDrag = (
    e: React.MouseEvent<HTMLDivElement>,
    index: number,
    card: CardData
  ) => {
    if (e.button !== 0) return;
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    if (grid.summonsRemaining <= 0) return;

    handDragCleanupRef.current?.();
    const startX = e.clientX;
    const startY = e.clientY;
    let started = false;
    let lastX = startX;
    let lastY = startY;
    let lastTime = performance.now();

    const findSlot = (clientX: number, clientY: number): number | null => {
      const under = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
      const slotEl = under?.closest('[data-player-slot]') as HTMLElement | null;
      const raw = slotEl?.getAttribute('data-player-slot');
      if (raw === null || raw === undefined) return null;
      const slot = Number(raw);
      return Number.isFinite(slot) ? slot : null;
    };

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!started) {
        if (dx * dx + dy * dy < 36) return; // small dead zone keeps plain clicks working
        started = true;
        closeHoverImmediately();
        setHoveredHandIdx(null);
        setSelectedHandIdx(null);
        setSelectedAttackerSlot(null);
        setDragSource({ type: 'hand', index });
        document.body.classList.add('abyssal-card-grabbing');
        soundEngine.playClick();
      }

      const now = performance.now();
      const dt = Math.max(1, now - lastTime);
      const vx = (ev.clientX - lastX) / dt;
      const vy = (ev.clientY - lastY) / dt;
      lastX = ev.clientX;
      lastY = ev.clientY;
      lastTime = now;

      const hoverSlot = findSlot(ev.clientX, ev.clientY);
      setHandDrag({
        index,
        card,
        x: ev.clientX,
        y: ev.clientY,
        tiltX: Math.max(-18, Math.min(18, -vy * 9)),
        tiltY: Math.max(-24, Math.min(24, vx * 10)),
        hoverSlot: hoverSlot !== null && grid.playerBoard[hoverSlot] === null ? hoverSlot : null,
      });
    };

    const finish = (ev: MouseEvent) => {
      handDragCleanupRef.current?.();
      handDragCleanupRef.current = null;
      document.body.classList.remove('abyssal-card-grabbing');
      if (!started) return;

      suppressHandClickRef.current = true;
      window.setTimeout(() => {
        suppressHandClickRef.current = false;
      }, 120);
      // Swallow the synthetic click that follows a drop so it cannot also select a unit.
      const blockClick = (clickEv: MouseEvent) => {
        clickEv.preventDefault();
        clickEv.stopPropagation();
        window.removeEventListener('click', blockClick, true);
      };
      window.addEventListener('click', blockClick, true);
      window.setTimeout(() => window.removeEventListener('click', blockClick, true), 250);
      const slot = findSlot(ev.clientX, ev.clientY);
      setHandDrag(null);
      setDragSource(null);
      if (slot !== null && grid.playerBoard[slot] === null) {
        executeSummon(index, slot);
      } else if (slot !== null) {
        setCombatLog(`Slot ${slot + 1} is occupied — choose an open Slot (1–9).`);
      } else {
        setCombatLog(`Drag ${card.name} onto an open Slot (1–9) to summon.`);
      }
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', finish);
    };
    handDragCleanupRef.current = cleanup;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', finish);
  };

  useEffect(() => {
    return () => {
      handDragCleanupRef.current?.();
      document.body.classList.remove('abyssal-card-grabbing');
    };
  }, []);

  const runEnemyAttacks = (initialWorking: BattleGridState) => {
    let working = initialWorking;
    const aiDelay = (base: number) => {
      let specific = base;
      if (base === 520) specific = settings.aiSummonDelayMs;
      else if (base === 560) specific = settings.aiAttackDelayMs;
      else if (base === 420) specific = settings.aiTransitionDelayMs;
      return Math.max(100, Math.round(specific * (settings.aiControlSpeedMs / 520)));
    };
    const executeNextEnemyAttack = (current: BattleGridState, attacksDone: number) => {
      const pair = attacksDone < 3 ? pickEnemyAttackPair(current) : null;
      if (!pair) {
        scheduleTimeout(() => {
          if (finishIfEnded(current)) return;
          const nextTurn = beginNextPlayerTurn(current);
          setGrid(nextTurn);
          setPhase('player');
          setCombatLog(
            `Turn ${nextTurn.turnNumber} — Summon up to 2 monsters or strike!`
          );
        }, aiDelay(420));
        return;
      }

      const atkUnit = current.enemyBoard[pair.attackerSlot];
      const atkRes = resolveBoardUnitAttack(
        current,
        'enemy',
        pair.attackerSlot,
        pair.targetSlot
      );
      if (!atkRes.event || !atkUnit) {
        const nextTurn = beginNextPlayerTurn(current);
        setGrid(nextTurn);
        setPhase('player');
        return;
      }

      const updated = atkRes.nextState;
      setGrid(updated);
      playHitVfx(atkRes.event, atkUnit.card);
      setCombatLog(
        `${atkUnit.card.name} dealt ${atkRes.event.damage} damage${atkRes.event.ko ? ' (KO!)' : ''}!`
      );

      scheduleTimeout(() => {
        if (finishIfEnded(updated)) return;
        executeNextEnemyAttack(updated, attacksDone + 1);
      }, aiDelay(560));
    };

    scheduleTimeout(() => executeNextEnemyAttack(working, 0), aiDelay(520));
  };

  const handleEndTurn = () => {
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    soundEngine.playClick();
    closeHoverImmediately();
    setHoveredHandIdx(null); // Clear hover so draw animation doesn't trigger transition on fan rearrange
    setSelectedHandIdx(null);
    setDragSource(null);
    setSelectedAttackerSlot(null);
    setPhase('enemy');
    setCombatLog('Enemy Turn — Dark forces advance...');

    const aiDelay = (base: number) => {
      let specific = base;
      if (base === 520) specific = settings.aiSummonDelayMs;
      else if (base === 560) specific = settings.aiAttackDelayMs;
      else if (base === 420) specific = settings.aiTransitionDelayMs;
      return Math.max(100, Math.round(specific * (settings.aiControlSpeedMs / 520)));
    };

    let working = drawCardForSide(grid, 'enemy');

    // Make the enemy's draw visible: update state now (deck/hand counts) and
    // launch a face-down card flight from the enemy deck to the enemy hand.
    const drawnEnemyCard = working.enemyHand.length > grid.enemyHand.length ? working.enemyHand[0] : null;
    if (drawnEnemyCard) {
      setEnemyDrawFlight({ card: drawnEnemyCard, key: `enemy-draw-${Date.now()}` });
    }
    setGrid(working);
    setCombatLog('Enemy drew a card.');

    scheduleTimeout(() => {
      const summonSlot = pickEnemySummonSlot(working);
      if (summonSlot !== null && working.enemyHand.length > 0) {
        const summonCard = working.enemyHand[0];
        enemySummonPendingRef.current = { working, slot: summonSlot, card: summonCard };
        setEnemySummonFlight({ card: summonCard, key: `enemy-summon-${Date.now()}`, slot: summonSlot });
      } else {
        if (finishIfEnded(working)) return;
        const id = window.setTimeout(() => runEnemyAttacks(working), aiDelay(520));
        timeoutsRef.current.push(id);
      }
    }, aiDelay(520) + (drawnEnemyCard ? settings.cardDrawSpeedMs : 0));
  };

  const handleZoomCardBodyClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!hoverPreview) return;
    if ((e.target as HTMLElement).closest('button')) return;

    soundEngine.playClick();
    if (hoverPreview.source === 'hand') {
      handleHandCardClick(hoverPreview.index);
    } else if (hoverPreview.source === 'player-board') {
      handlePlayerBoardCardClick(hoverPreview.index);
    } else {
      handleEnemyBoardCardClick(hoverPreview.index);
    }
  };

  const arenaBgSrc = cachedArtMap['bg-arena'] || BUNDLED_ART_URLS.arenaBg;
  const isDraggingHand = dragSource?.type === 'hand';
  const isDraggingBoard = dragSource?.type === 'board';
  const isDraggingActive = dragSource !== null || selectedHandIdx !== null;
  const hasReadyPlayerAttacker =
    phase === 'player' && grid.playerBoard.some((u) => u && !u.hasAttacked);
  const selectedAttackerUnit =
    selectedAttackerSlot !== null ? grid.playerBoard[selectedAttackerSlot] : null;
  const getTargetColor = (
    unit: { uid: string; card: CardData } | undefined | null
  ): 'red' | 'green' | 'blue' | 'purple' => {
    if (!unit) return 'red';
    const mode = getUnitActiveMode(unit.uid, unit.card);
    if (mode === 'heal') return 'green';
    if (mode === 'shield' || mode === 'lightning') return 'blue';
    if (mode === 'curse') return 'purple';
    const sockets = unit.card.sockets || [];
    if (sockets.some((sid) => sid === 'poison' || sid === 'curse')) return 'purple';
    if (sockets.some((sid) => (POWER_SOCKETS[sid]?.healAmount ?? 0) > 0)) return 'green';
    if (unit.card.element === 'LIGHT' || unit.card.element === 'EARTH') return 'green';
    if (unit.card.element === 'DARK' || unit.card.element === 'POISON / DARK') return 'blue';
    return 'red';
  };
  const selectedActiveMode = selectedAttackerUnit
    ? getUnitActiveMode(selectedAttackerUnit.uid, selectedAttackerUnit.card)
    : null;
  const selectedTargetColor = getTargetColor(selectedAttackerUnit);
  const selectedIsHealer = selectedActiveMode === 'heal' || selectedActiveMode === 'shield';
  const draggingBoardUnit =
    dragSource?.type === 'board' ? grid.playerBoard[dragSource.slot] : null;
  const canSummon =
    phase === 'player' &&
    (selectedHandIdx !== null || isDraggingHand) &&
    grid.summonsRemaining > 0 &&
    !isPaused;
  const canMoveBoard = phase === 'player' && isDraggingBoard && !isPaused;
  const heroSummonDurationMs = Math.max(300, settings.heroSummonTransitionMs ?? 1200);
  const hoverPreviewData = hoverPreview
    ? computeZoomPreviewPosition(hoverPreview, settings.hoverPreviewScale, settings.previewPositionMode)
    : { cardW: 0, cardH: 0, scale: 1, centerX: 0, centerY: 0 };
  const {
    cardW: hoverCardW,
    cardH: hoverCardH,
    scale: hoverCardScale,
    centerX: hoverCenterX,
    centerY: hoverCenterY,
  } = hoverPreviewData;

  // Calculate slot gap based on settings
  const baseGap = settings.slotGapScale || 1.0;
  const slotGapValue = baseGap <= 1.0 
    ? `${(baseGap * 1.5).toFixed(1)}rem` // 0.5-1.0 range
    : `${(1.5 + (baseGap - 1.0) * 1.0).toFixed(1)}rem`; // 1.0-2.0 range

  // Calculate row container width to ensure proper centering based on card scales
  const monsterWidth = Math.round(BASE_MONSTER_WIDTH * settings.monsterSlotScale);
  const heroWidth = Math.round(BASE_HERO_WIDTH * settings.heroSlotScale);
  const gapPixels = parseFloat(slotGapValue) * 16; // rem to px approximation
  // 9 cards total: 4 monsters + 1 hero + 4 monsters, 8 gaps
  const rowTotalWidth = (monsterWidth * 8) + heroWidth + (gapPixels * 8);
  // Add some padding to ensure cards don't get cut off at edges
  const rowStyle = { width: `${rowTotalWidth + 40}px`, margin: '0 auto' };

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden flex flex-col justify-between bg-[#0c0e13]">
      {/* Underground Cavern Battlefield Backdrop */}
      <img
        src={arenaBgSrc}
        alt="Underground Cavern Tactical Battlefield"
        referrerPolicy="no-referrer"
        className="pointer-events-none fixed inset-0 w-full h-full object-cover"
      />
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(8,10,14,0.12) 0%, rgba(7,8,11,0.74) 100%)',
        }}
      />

      {/* Real adjustable battle-start fade, separate from the hero portrait timing. */}
      {introActive && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[65] bg-[#050609]"
          style={{
            opacity: introPhase === 'fadein' ? 1 : 0,
            transition: `opacity ${Math.max(300, settings.introFadeInMs ?? 1000)}ms ease-out`,
          }}
        />
      )}

      {/* Atmospheric Cavern Torchlight Rim Glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -left-16 top-[22%] w-64 h-64 rounded-full blur-2xl animate-torch-flicker"
        style={{
          background: 'radial-gradient(circle, rgba(249,115,22,0.34) 0%, transparent 70%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -right-16 top-[22%] w-64 h-64 rounded-full blur-2xl animate-torch-flicker"
        style={{
          animationDelay: '1.3s',
          background: 'radial-gradient(circle, rgba(249,115,22,0.34) 0%, transparent 70%)',
        }}
      />

      {/* Full-Screen 60FPS Canvas VFX Layer */}
      <BattleVfxCanvas ref={vfxRef} />


      {/* Discreet Top-Right Return-To-Menu Edge Hot-Zone (auto-shows/hides on hover) */}
      <div className="fixed top-0 right-0 w-12 z-50 flex flex-col items-end justify-start p-1.5 gap-1.5">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            soundEngine.playClick();
            onExitToMenu();
          }}
          aria-label="Return to Main Menu"
          title="Return to Main Menu (Esc for Pause)"
          className="w-7 h-7 rounded-md flex items-center justify-center bg-[#1c1612]/90 border border-[#8a6a3e]/85 text-[#e7cf9e] opacity-25 md:opacity-15 hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-200 cursor-pointer shadow-lg"
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            soundEngine.playClick();
            onOpenSettings();
          }}
          aria-label="Open Settings"
          title="Open Settings"
          className="w-7 h-7 rounded-md flex items-center justify-center bg-[#1c1612]/90 border border-[#8a6a3e]/85 text-[#e7cf9e] opacity-25 md:opacity-15 hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-200 cursor-pointer shadow-lg"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            soundEngine.playClick();
            resetMatch();
          }}
          aria-label="Restart Match"
          title="Restart Match"
          className="w-7 h-7 rounded-md flex items-center justify-center bg-[#1c1612]/90 border border-[#8a6a3e]/85 text-[#e7cf9e] opacity-25 md:opacity-15 hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-200 cursor-pointer shadow-lg"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* TOP EDGE & TOP ROW: Enemy Deck | Turn Banner overlapping Enemy Hand | Enemy Graveyard */}
      <header className="relative z-30 pt-1 pl-2.5 pr-10 md:px-6 flex items-start justify-between gap-2 shrink-0" style={{ contain: 'layout' }}>
        <div ref={enemyDeckRef} data-testid="enemy-deck" className="hidden md:flex">
          <DeckPileWidget
            side="enemy"
            count={grid.enemyDeck.length}
            cachedArtMap={cachedArtMap}
            pulse={deckPulse.enemy}
            scale={settings.deckScale}
          />
        </div>
        <div className="md:hidden px-2 py-1 rounded bg-[#181310]/90 border border-[#d18a3f]/75 text-[10px] font-display font-bold text-[#f3ead8] font-mono-nums whitespace-nowrap shrink-0 mt-1 text-center" style={{ minWidth: '48px' }}>
          DK {grid.enemyDeck.length}
        </div>

        <div className="flex flex-col items-center min-w-0">
          {(() => {
            const activeWheelModeTitle = fieldWheel ? getScrollWheelModeTitle(fieldWheel.index) : null;
            const explainBannerText = getExplainBannerText({
              turnNumber: grid.turnNumber,
              activeModeTitle: activeWheelModeTitle,
              hoverCardText: hoverCardExplain,
              hoverEnabled: settings.explainTextHoverEnabled,
            });

            const EXPLAIN_STYLE_MAP: Record<
              GameSettings['explainTextStyle'],
              { container: string; text: string }
            > = {
              'hover-nameplate': {
                container:
                  'bg-[#120f0c]/98 border border-[#c69742] shadow-[0_6px_20px_rgba(0,0,0,0.85)] rounded-md px-5 sm:px-8 py-1',
                text: 'text-[#f8e7c2] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]',
              },
              'classic-bronze': {
                container:
                  'bg-gradient-to-b from-[#3b2f24] to-[#1e1813] border-2 border-[#b78c4f] shadow-[0_6px_18px_rgba(0,0,0,0.85)] rounded-md px-4 sm:px-7 py-0.5',
                text: 'text-[#f7d894]',
              },
              'runic-stone': {
                container:
                  'bg-[#1c1714]/95 border-2 border-[#8f6c3f] shadow-[0_6px_18px_rgba(0,0,0,0.95),inset_0_1px_4px_rgba(251,191,36,0.3)] rounded px-5 sm:px-8 py-1',
                text: 'text-amber-200 drop-shadow-[0_0_8px_rgba(251,191,36,0.5)]',
              },
              'minimal-onyx': {
                container:
                  'bg-black/90 border border-amber-500/40 shadow-[0_0_15px_rgba(251,191,36,0.25)] rounded-full px-5 sm:px-8 py-1',
                text: 'text-[#fef08a]',
              },
            };

            const EXPLAIN_FONT_MAP: Record<GameSettings['explainTextFont'], string> = {
              display: 'font-display tracking-[0.12em] sm:tracking-[0.14em]',
              serif: 'font-serif tracking-widest',
              gothic: 'font-display tracking-[0.22em] font-black',
              sans: 'font-sans tracking-wider font-bold',
            };

            const styleConf =
              EXPLAIN_STYLE_MAP[settings.explainTextStyle] ?? EXPLAIN_STYLE_MAP['hover-nameplate'];
            const fontConf =
              EXPLAIN_FONT_MAP[settings.explainTextFont] ?? EXPLAIN_FONT_MAP.display;

            return (
              <div
                data-testid="explain-text-banner"
                className={`relative z-20 -mb-1.5 sm:-mb-2.5 transition-all duration-150 select-none ${styleConf.container}`}
              >
                <h1
                  data-testid="battle-mode-turn-banner"
                  className={`text-[11px] sm:text-sm md:text-[15px] font-extrabold whitespace-nowrap transition-colors duration-150 ${fontConf} ${styleConf.text}`}
                >
                  {explainBannerText}
                </h1>
              </div>
            );
          })()}

          <div
            ref={enemyHandRef}
            data-testid="enemy-hand"
            className="relative z-10 flex items-start justify-center"
            aria-label={`Enemy Hand (${grid.enemyHand.length} cards)`}
          >
            {grid.enemyHand.map((_, idx) => {
              if (introActive) return null;
              const mid = (grid.enemyHand.length - 1) / 2;
              const hidden = (!!enemyDrawFlight || !!enemySummonFlight) && idx === 0;
              const deg = (idx - mid) * 3.5;
              const arcY = -Math.abs(idx - mid) * 1.5;
              return (
                <div
                  key={`eh-${idx}`}
                  className={idx > 0 ? '-ml-2 sm:-ml-2.5' : ''}
                  style={{ transform: `translateY(${arcY}px) rotate(${deg}deg)`, visibility: hidden ? 'hidden' : undefined }}
                >
                  <OrnateCardBack cachedArtMap={cachedArtMap} scale={settings.enemyHandCardScale} side="enemy" />
                </div>
              );
            })}
          </div>
        </div>

        <div className="hidden md:flex">
          <GraveyardPileWidget
            side="enemy"
            count={grid.enemyGraveyard.length}
            cachedArtMap={cachedArtMap}
            pulse={graveyardPulse.enemy}
            onClick={() => setInspectGraveyard('enemy')}
            scale={settings.graveyardScale}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            setInspectGraveyard('enemy');
          }}
          aria-label={`Inspect Enemy Graveyard (${grid.enemyGraveyard.length} cards)`}
          className="md:hidden px-2 py-1 rounded bg-[#181310]/90 border border-[#7b7585]/80 text-[10px] font-display font-bold text-[#cfc6d8] font-mono-nums whitespace-nowrap shrink-0 mt-1 cursor-pointer text-center" style={{ minWidth: '48px' }}
        >
          GY {grid.enemyGraveyard.length}
        </button>
      </header>

      {/* MIDDLE: MIRRORED 9-SLOT ARENA + CENTER CARVED STONE BATTLEFIELD DIVIDER */}
      <main className={`relative z-20 flex-1 min-h-0 flex flex-col items-center justify-center px-1 sm:px-3 py-0.5 [perspective:1400px] ${arenaShake ? 'animate-arena-shake' : ''}`}>
        <div
          ref={arenaScrollRef}
          className="w-full overflow-x-auto lg:overflow-visible no-scrollbar px-2 lg:px-0 py-4 sm:py-3 flex lg:justify-center lg:[transform:rotateX(5deg)] [transform-style:preserve-3d]"
        >
          <div className="flex flex-col items-center gap-1.5 sm:gap-2 mx-auto [transform-style:preserve-3d]" style={rowStyle}>
          {/* ENEMY ROW (9 SLOTS) */}
          <div
            data-testid="enemy-board-row"
            className="flex items-center justify-center [transform-style:preserve-3d]"
            style={{ gap: slotGapValue }}
            aria-label="Enemy 9-Slot Battlefield Row"
          >
            {grid.enemyBoard.map((unit, idx) =>
              (!introActive && unit) ? (
              <BattleCardTile
                  key={unit.uid}
                  card={cardFromLibrary(unit.card)}
                  cachedArtMap={cachedArtMap}
                  variant={idx === 4 ? 'hero' : 'board'}
                  ownerSide="enemy"
                  currentHealth={unit.currentHealth}
                  maxHealth={unit.maxHealth}
                  attackOverride={unit.attack}
                  isCommander={unit.isCommander}
                  isValidTarget={
                    phase === 'player' &&
                    (selectedAttackerSlot !== null ||
                      (Boolean(draggingBoardUnit) && !draggingBoardUnit?.hasAttacked))
                  }
                  targetColor={selectedTargetColor}
                  isDraggingActive={isDraggingActive}
                  animState={
                    heroRevealActive && idx === 4
                      ? 'summon'
                      : summoningKeys[unit.uid]
                      ? 'summon'
                      : hitSlot?.side === 'enemy' && hitSlot.slot === idx
                      ? 'hit'
                      : attackingSlot?.side === 'enemy' && attackingSlot.slot === idx
                      ? 'lunge-down'
                      : 'idle'
                  }
                  effectOpen={Boolean(effectOpenKeys[unit.uid])}
                  onToggleEffect={() => toggleEffectKey(unit.uid)}
                  onClick={() => handleEnemyBoardCardClick(idx)}
                  onDropCard={(e) => handleDropOnEnemyCard(idx, e)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    openRightClickPreview({
                      key: unit.uid,
                      card: unit.card,
                      currentHealth: unit.currentHealth,
                      maxHealth: unit.maxHealth,
                      attack: unit.attack,
                      label: `ENEMY FIELD · SLOT ${idx + 1}`,
                      rect,
                    });
                  }}
                  onMouseDown={closeHoverImmediately}
                  onHoverStart={(el) => {
                    setHoverCardExplain(unit.card.name.toUpperCase());
                    openHoverPreview(
                      {
                        key: unit.uid,
                        card: unit.card,
                        currentHealth: unit.currentHealth,
                        maxHealth: unit.maxHealth,
                        attack: unit.attack,
                        source: 'enemy-board',
                        index: idx,
                      },
                      el
                    );
                  }}
                  onHoverEnd={() => {
                    setHoverCardExplain(null);
                    scheduleHoverClose(unit.uid);
                  }}
                  showHoverNameplate={settings.showCardHoverNameplates}
                  cardScale={idx === 4 ? settings.heroSlotScale : settings.monsterSlotScale}
                  tileRef={(el) => {
                    enemySlotRefs.current[idx] = el;
                  }}
                  boardTargetAttr={`enemy:${idx}`}
                  scrollWheelOpen={fieldWheel?.key === unit.uid}
                  scrollWheelIndex={fieldWheel?.key === unit.uid ? fieldWheel.index : 0}
                  activeEffectMode={activeFieldEffectModes[unit.uid] ?? null}
                  scrollWheelAlignLeft={idx >= 6}
                  scrollWheelSide={settings.scrollWheelSideBySlot?.[idx] ?? 'auto'}
                  onFieldWheelStep={(dir) =>
                    handleFieldCardWheelStep(unit.uid, cardFromLibrary(unit.card), dir)
                  }
                  ariaLabel={`Enemy ${unit.card.name} in Slot ${idx + 1}, ${unit.currentHealth} Health`}
                />
              ) : (
                <div
                  key={`e-empty-${idx}`}
                  ref={(el) => {
                    enemySlotRefs.current[idx] = el;
                  }}
                >
                  <EmptyBoardSlot
                    slotNumber={idx + 1}
                    side="enemy"
                    isCenterHeroSlot={idx === 4}
                    monsterSlotScale={settings.monsterSlotScale}
                    heroSlotScale={settings.heroSlotScale}
                    isDraggingActive={isDraggingActive}
                  />
                </div>
              )
            )}
          </div>

          {/* MIDDLE SCREEN CRACKED STONE HORIZON RIDGE & CENTER RUNE CLASH SEAL */}
          <div
            data-testid="arena-center-divider"
            aria-hidden="true"
            className="relative w-full max-w-[1320px] h-6 sm:h-7 flex items-center justify-center pointer-events-none select-none"
          >
            {/* Cracked Stone Horizon Ledge & Glowing Runic Seam */}
            <div
              className="absolute inset-x-2 h-[3px] rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(168,125,68,0.45) 14%, rgba(245,185,66,0.75) 50%, rgba(168,125,68,0.45) 86%, transparent 100%)',
                boxShadow: '0 0 14px rgba(245,158,11,0.35)',
              }}
            />
            <div
              className="absolute inset-x-10 h-[10px] opacity-70"
              style={{
                background:
                  'linear-gradient(180deg, rgba(20,16,13,0) 0%, rgba(18,14,11,0.88) 50%, rgba(20,16,13,0) 100%)',
              }}
            />
            {/* Flanking Stone Rune Nodes */}
            <span className="absolute left-6 w-2.5 h-2.5 rotate-45 bg-[#2a2016] border border-amber-400/70 shadow-[0_0_8px_rgba(245,158,11,0.5)]" />
            <span className="absolute right-6 w-2.5 h-2.5 rotate-45 bg-[#2a2016] border border-amber-400/70 shadow-[0_0_8px_rgba(245,158,11,0.5)]" />

            {/* Center Carved Battlefield Rune Medallion between Hero Slots */}
            <div
              className={`relative z-10 w-9 h-9 rounded-full flex items-center justify-center border-2 transition-all duration-200 ${
                selectedAttackerSlot !== null
                  ? 'border-amber-300 bg-[#2d1f14] shadow-[0_0_20px_rgba(251,191,36,0.75)] scale-110'
                  : 'border-[#8f6c3f] bg-[#1a1511] shadow-[0_4px_14px_rgba(0,0,0,0.9)]'
              }`}
            >
              <svg viewBox="0 0 36 36" className="w-6 h-6">
                <circle cx="18" cy="18" r="14" fill="none" stroke="#c89a54" strokeWidth="1.1" opacity="0.7" />
                <polygon
                  points="18,5 21,15 31,18 21,21 18,31 15,21 5,18 15,15"
                  fill={selectedAttackerSlot !== null ? '#fbbf24' : '#b78947'}
                  opacity="0.9"
                />
              </svg>
            </div>
          </div>

          {/* PLAYER ROW (9 SLOTS) */}
          <div
            data-testid="player-board-row"
            className="flex items-center justify-center [transform-style:preserve-3d]"
            style={{ gap: slotGapValue }}
            aria-label="Player 9-Slot Battlefield Row"
          >
            {grid.playerBoard.map((unit, idx) =>
              (!introActive && unit) ? (
                <BattleCardTile
                  key={unit.uid}
                  card={cardFromLibrary(unit.card)}
                  cachedArtMap={cachedArtMap}
                  variant={idx === 4 ? 'hero' : 'board'}
                  ownerSide="player"
                  dataSlot={idx}
                  currentHealth={unit.currentHealth}
                  maxHealth={unit.maxHealth}
                  attackOverride={unit.attack}
                  isCommander={unit.isCommander}
                  isSelected={selectedAttackerSlot === idx}
                  isValidTarget={
                    phase === 'player' &&
                    selectedIsHealer &&
                    selectedAttackerSlot !== null &&
                    selectedAttackerSlot !== idx &&
                    unit.currentHealth > 0
                  }
                  targetColor={selectedTargetColor}
                  isSpent={unit.hasAttacked}
                  isDragOrigin={dragSource?.type === 'board' && dragSource.slot === idx}
                  canAcceptDrop={
                    phase === 'player' &&
                    dragSource?.type === 'board' &&
                    dragSource.slot !== idx
                  }
                  isDraggingActive={isDraggingActive}
                  draggable={phase === 'player' && !isPaused && !resultSnapshot}
                  onDragStart={(e) => {
                    closeHoverImmediately();
                    setSelectedAttackerSlot(null);
                    setSelectedHandIdx(null);
                    setDragSource({ type: 'board', slot: idx });
                    e.dataTransfer.setData(
                      'application/x-abyssal-drag',
                      JSON.stringify({ type: 'board', slot: idx })
                    );
                    e.dataTransfer.setData('text/plain', `board:${idx}`);
                    e.dataTransfer.effectAllowed = 'move';
                    setCombatLog(
                      unit.hasAttacked
                        ? `Drop ${unit.card.name} onto any Player Slot (1–9) to move or swap.`
                        : `Drop ${unit.card.name} onto any Player Slot to move/swap, or Enemy card to attack!`
                    );
                  }}
                  onDragEnd={() => {
                    setDragSource(null);
                  }}
                  onDropCard={(e) => handleDropOnPlayerSlot(idx, e)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    openRightClickPreview({
                      key: unit.uid,
                      card: unit.card,
                      currentHealth: unit.currentHealth,
                      maxHealth: unit.maxHealth,
                      attack: unit.attack,
                      label: `PLAYER FIELD · SLOT ${idx + 1}`,
                      rect,
                    });
                  }}
                  animState={
                    heroRevealActive && idx === 4
                      ? 'summon'
                      : summoningKeys[unit.uid]
                      ? 'summon'
                      : hitSlot?.side === 'player' && hitSlot.slot === idx
                      ? 'hit'
                      : attackingSlot?.side === 'player' && attackingSlot.slot === idx
                      ? 'lunge-up'
                      : 'idle'
                  }
                  effectOpen={Boolean(effectOpenKeys[unit.uid])}
                  onToggleEffect={() => toggleEffectKey(unit.uid)}
                  onClick={() => handlePlayerBoardCardClick(idx)}
                  onMouseDown={closeHoverImmediately}
                  onHoverStart={(el) => {
                    setHoverCardExplain(unit.card.name.toUpperCase());
                    openHoverPreview(
                      {
                        key: unit.uid,
                        card: unit.card,
                        currentHealth: unit.currentHealth,
                        maxHealth: unit.maxHealth,
                        attack: unit.attack,
                        source: 'player-board',
                        index: idx,
                      },
                      el
                    );
                  }}
                  onHoverEnd={() => {
                    setHoverCardExplain(null);
                    scheduleHoverClose(unit.uid);
                  }}
                  showHoverNameplate={settings.showCardHoverNameplates}
                  cardScale={idx === 4 ? settings.heroSlotScale : settings.monsterSlotScale}
                  tileRef={(el) => {
                    playerSlotRefs.current[idx] = el;
                  }}
                  boardTargetAttr={`player:${idx}`}
                  scrollWheelOpen={fieldWheel?.key === unit.uid}
                  scrollWheelIndex={fieldWheel?.key === unit.uid ? fieldWheel.index : 0}
                  activeEffectMode={activeFieldEffectModes[unit.uid] ?? null}
                  scrollWheelAlignLeft={idx >= 6}
                  scrollWheelSide={settings.scrollWheelSideBySlot?.[idx] ?? 'auto'}
                  onFieldWheelStep={(dir) =>
                    handleFieldCardWheelStep(unit.uid, cardFromLibrary(unit.card), dir)
                  }
                  ariaLabel={`Player ${unit.card.name} in Slot ${idx + 1}, ${unit.currentHealth} Health${
                    unit.hasAttacked ? ' (Acted)' : ' (Ready)'
                  }`}
                />
              ) : (
                <div
                  key={`p-empty-${idx}`}
                  data-player-slot={idx}
                  ref={(el) => {
                    playerSlotRefs.current[idx] = el;
                  }}
                  className={
                    handDrag?.hoverSlot === idx
                      ? 'rounded-[10px] ring-2 ring-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.85)]'
                      : undefined
                  }
                >
                  <EmptyBoardSlot
                    slotNumber={idx + 1}
                    side="player"
                    isCenterHeroSlot={idx === 4}
                    canSummonHere={canSummon}
                    dropMode={canMoveBoard ? 'move' : canSummon ? 'summon' : 'none'}
                    monsterSlotScale={settings.monsterSlotScale}
                    heroSlotScale={settings.heroSlotScale}
                    isDraggingActive={isDraggingActive}
                    onClick={() => handleSummonToSlot(idx)}
                    onDropCard={(e) => handleDropOnPlayerSlot(idx, e)}
                  />
                </div>
              )
            )}
          </div>
          </div>
        </div>

        {/* Cinematic battle-start: fade in, then hero portrait circles, then summon into field */}
        {introActive && (
          <div className="absolute inset-0 z-[70] pointer-events-none [transform-style:preserve-3d]">
            {(introPhase === 'portraits' || introPhase === 'transform' || introPhase === 'summon' || introPhase === 'fadein') && (
              <>
                {/* Enemy hero - top right */}
                <div
                  className="absolute top-6 right-6 sm:top-10 sm:right-10 flex flex-col items-center"
                  style={{
                    opacity: introPhase === 'fadein' ? 0 : 1,
                    transform: introPhase === 'summon' ? 'translate(-40vw, 40vh) scale(0.75)' : 'translate(0,0) scale(1)',
                    transition: `opacity ${Math.max(300, settings.introFadeInMs ?? 1000)}ms ease-in, transform ${Math.max(300, settings.heroSummonTransitionMs ?? 1200)}ms ease-in`,
                  }}
                >
                  {/* Hero card wrapped in rising smoke — no portrait circle */}
                  <div className="relative w-[150px] h-[208px] sm:w-[180px] sm:h-[248px]">
                    <div aria-hidden="true" className="pointer-events-none absolute -inset-10">
                      {[0, 1, 2, 3, 4].map((i) => (
                        <span
                          key={i}
                          className="absolute animate-intro-smoke rounded-full blur-2xl"
                          style={{
                            left: `${6 + i * 19}%`,
                            bottom: `${4 + (i % 3) * 18}%`,
                            width: '80%',
                            height: '80%',
                            background:
                              i % 2 === 0
                                ? 'radial-gradient(circle, rgba(148,163,184,0.5) 0%, rgba(148,163,184,0) 70%)'
                                : 'radial-gradient(circle, rgba(251,191,36,0.42) 0%, rgba(251,191,36,0) 70%)',
                            animationDelay: `${i * 0.18}s`,
                          }}
                        />
                      ))}
                    </div>
                    <div className="relative w-full h-full overflow-hidden rounded-[14px] border-2 border-amber-400/80 shadow-[0_0_60px_rgba(251,191,36,0.65)] bg-[#1a120c]">
                      {grid.enemyBoard[4] ? (
                        <div className="w-full h-full flex items-center justify-center" style={{ transform: 'scale(1.3)' }}>
                          <BattleCardTile
                            card={grid.enemyBoard[4].card}
                            cachedArtMap={cachedArtMap}
                            variant="hero"
                            ownerSide="enemy"
                            currentHealth={grid.enemyBoard[4].currentHealth}
                            maxHealth={grid.enemyBoard[4].maxHealth}
                            attackOverride={grid.enemyBoard[4].attack}
                            isCommander={grid.enemyBoard[4].isCommander}
                            cardScale={1}
                            animDurationMs={heroSummonDurationMs}
                          />
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-3 font-display text-lg sm:text-xl font-bold tracking-[0.18em] text-amber-200 drop-shadow-[0_0_18px_rgba(251,191,36,0.85)]">
                    {grid.enemyBoard[4]?.card?.name ?? 'Enemy Hero'}
                  </div>
                </div>
                {/* Player hero - bottom left */}
                <div
                  className="absolute bottom-6 left-6 sm:bottom-10 sm:left-10 flex flex-col items-center"
                  style={{
                    opacity: introPhase === 'fadein' ? 0 : 1,
                    transform: introPhase === 'summon' ? 'translate(40vw, -40vh) scale(0.75)' : 'translate(0,0) scale(1)',
                    transition: `opacity ${Math.max(300, settings.introFadeInMs ?? 1000)}ms ease-in, transform ${Math.max(300, settings.heroSummonTransitionMs ?? 1200)}ms ease-in`,
                  }}
                >
                  {/* Hero card wrapped in rising smoke — no portrait circle */}
                  <div className="relative w-[150px] h-[208px] sm:w-[180px] sm:h-[248px]">
                    <div aria-hidden="true" className="pointer-events-none absolute -inset-10">
                      {[0, 1, 2, 3, 4].map((i) => (
                        <span
                          key={i}
                          className="absolute animate-intro-smoke rounded-full blur-2xl"
                          style={{
                            left: `${6 + i * 19}%`,
                            bottom: `${4 + (i % 3) * 18}%`,
                            width: '80%',
                            height: '80%',
                            background:
                              i % 2 === 0
                                ? 'radial-gradient(circle, rgba(148,163,184,0.5) 0%, rgba(148,163,184,0) 70%)'
                                : 'radial-gradient(circle, rgba(251,191,36,0.42) 0%, rgba(251,191,36,0) 70%)',
                            animationDelay: `${i * 0.18}s`,
                          }}
                        />
                      ))}
                    </div>
                    <div className="relative w-full h-full overflow-hidden rounded-[14px] border-2 border-amber-400/80 shadow-[0_0_60px_rgba(251,191,36,0.65)] bg-[#1a120c]">
                      {grid.playerBoard[4] ? (
                        <div className="w-full h-full flex items-center justify-center" style={{ transform: 'scale(1.3)' }}>
                          <BattleCardTile
                            card={grid.playerBoard[4].card}
                            cachedArtMap={cachedArtMap}
                            variant="hero"
                            ownerSide="player"
                            currentHealth={grid.playerBoard[4].currentHealth}
                            maxHealth={grid.playerBoard[4].maxHealth}
                            attackOverride={grid.playerBoard[4].attack}
                            isCommander={grid.playerBoard[4].isCommander}
                            cardScale={1}
                            animDurationMs={heroSummonDurationMs}
                          />
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-3 font-display text-lg sm:text-xl font-bold tracking-[0.18em] text-amber-200 drop-shadow-[0_0_18px_rgba(251,191,36,0.85)]">
                    {grid.playerBoard[4]?.card?.name ?? 'Your Hero'}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </main>

      {/* BOTTOM ROW: PLAYER DECK | FANNED PLAYER HAND | TURN CONTROLS + PLAYER GRAVEYARD */}
      {/* The three footer zones sit in equal side columns so the hand is always
          centered: changing status text or button labels can never resize the
          hand's column and nudge the fanned cards. */}
      <footer className="relative z-30 pb-2 sm:pb-2.5 px-2.5 sm:px-6 flex flex-col md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-end gap-1.5 md:gap-3 shrink-0">
        {/* Mobile Compact Status & End-Turn Bar */}
        <div className="flex md:hidden items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5 text-[10px] font-display font-bold text-[#dfd0b4] font-mono-nums">
            <span className="px-2 py-0.5 rounded bg-[#151210]/90 border border-[#60a5fa]/70 text-sky-200">
              DK {grid.playerDeck.length}
            </span>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setInspectGraveyard('player');
              }}
              aria-label={`Inspect Player Graveyard (${grid.playerGraveyard.length} cards)`}
              className="px-2 py-0.5 rounded bg-[#151210]/90 border border-[#7b7585]/80 text-[#cfc6d8] cursor-pointer"
            >
              GY {grid.playerGraveyard.length}
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="px-2 py-0.5 rounded bg-[#171210]/90 border border-[#6e5638]/85 text-[10px] font-mono-nums font-bold text-amber-300 whitespace-nowrap">
              Summons: {grid.summonsRemaining}/2
            </span>
            <button
              type="button"
              disabled={phase !== 'player' || isPaused || Boolean(resultSnapshot)}
              onClick={handleEndTurn}
              className="btn-bronze-orange px-3 py-1 rounded font-display text-[10px] font-bold tracking-wider text-white cursor-pointer disabled:opacity-45 shrink-0 whitespace-nowrap shadow-lg"
            >
              {phase === 'enemy' ? 'Acting...' : 'End Turn'}
            </button>
          </div>
        </div>

        {/* Desktop Bottom-Left: Player Deck + Subtle Non-Blocking Status Hint */}
        <div className="hidden md:flex flex-col items-start gap-1.5 min-w-0">
          <div className="pointer-events-none w-full max-w-[270px] px-2.5 py-0.5 rounded bg-[#14100e]/85 border border-[#5e4a31]/80 text-[10px] font-medium text-[#dfd0b4] truncate shadow">
            {combatLog}
          </div>
          <div ref={playerDeckRef} data-testid="player-deck">
            <DeckPileWidget
              side="player"
              count={grid.playerDeck.length}
              cachedArtMap={cachedArtMap}
              pulse={deckPulse.player}
              scale={settings.deckScale}
            />
          </div>
        </div>

        {/* Bottom-Center: Symmetrical Fanned Player Hand */}
        <div
          ref={handRef}
          data-testid="player-hand"
          className="w-full md:w-auto flex items-end justify-center pb-0.5 min-w-0 overflow-x-auto md:overflow-visible no-scrollbar px-1 md:px-0"
          aria-label={`Player Hand (${grid.playerHand.length} cards)`}
        >
          {grid.playerHand.map((card, idx) => {
            if (introActive) return null;
            const handCount = grid.playerHand.length;
            const { deg, lift } = handFanPose(idx, handCount);
            // Balanced overlap: no crowding for small hands, progressive overlap for large ones.
            const cardOverlap =
              handCount <= 4
                ? '0px'
                : handCount <= 6
                ? 'clamp(-6px, -0.4vw, -2px)'
                : 'clamp(-16px, -1.1vw, -5px)';
            const hKey = `hand-${card.id}-${idx}`;
            const canDragCard =
              phase === 'player' &&
              grid.summonsRemaining > 0 &&
              !isPaused &&
              !resultSnapshot;
            // Hover styling only during the player's own phase: a stale or resting
            // hover during the enemy turn must never apply the transition class,
            // otherwise any hand re-layout (e.g. the end-of-turn draw) slides cards.
            const isHovered = phase === 'player' && hoveredHandIdx === idx;
            const enlargeMode = settings.handPreviewMode === 'enlarge';

            return (
              <div
                key={hKey}
                data-hand-idx={idx}
                onMouseDown={(e) => beginHandDrag(e, idx, card)}
                onDragStartCapture={(e) => e.preventDefault()}
                className={`shrink-0 hand-card-wrapper ${
                  isHovered ? 'z-50 drop-shadow-[0_18px_26px_rgba(0,0,0,0.82)] hand-card-wrapper--hovered' : 'hover:z-30'
                } ${landedHandIdx === idx ? 'animate-draw-land' : ''}`}
                style={{
                  marginLeft: idx === 0 ? 0 : cardOverlap,
                  transform: isHovered
                    ? `translateY(-18px) rotate(0deg) scale(${enlargeMode ? 1.02 : 1.14})`
                    : `translateY(${lift}px) rotate(${deg}deg)`,
                  transformOrigin: 'bottom center',
                  // Hearthstone-style draw: while a card flies in from the
                  // deck, its hand slot stays reserved (layout intact) but
                  // invisible — the card "exists" only as the flying clone and
                  // is revealed the instant it lands. For a multi-draw, each
                  // not-yet-landed slot stays hidden until its own flight ends.
                  visibility:
                    drawFlight && idx >= drawFlight.idx && idx < drawFlight.total
                      ? 'hidden'
                      : undefined,
                }}
              >
                <BattleCardTile
                  card={card}
                  cachedArtMap={cachedArtMap}
                  variant="hand"
                  isPlayable={canDragCard}
                  isSelected={selectedHandIdx === idx}
                  isDragOrigin={dragSource?.type === 'hand' && dragSource.index === idx}
                  isDraggingActive={isDraggingActive}
                  effectOpen={Boolean(effectOpenKeys[hKey])}
                  draggable={false}
                  onDragStart={(e) => {
                    closeHoverImmediately();
                    setHoveredHandIdx(null);
                    setSelectedAttackerSlot(null);
                    setDragSource({ type: 'hand', index: idx });
                    setSelectedHandIdx(idx);
                    e.dataTransfer.setData(
                      'application/x-abyssal-drag',
                      JSON.stringify({ type: 'hand', index: idx })
                    );
                    e.dataTransfer.setData('text/plain', String(idx));
                    e.dataTransfer.effectAllowed = 'move';
                    setCombatLog(`Drop ${card.name} onto any open Slot (1–9)!`);
                  }}
                  onDragEnd={() => {
                    setDragSource(null);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    openRightClickPreview({
                      key: hKey,
                      card,
                      currentHealth: card.health,
                      maxHealth: card.health,
                      attack: card.attack,
                      label: 'PLAYER HAND',
                      rect,
                    });
                  }}
                  onMouseDown={() => {
                    setHoveredHandIdx(null);
                    closeHoverImmediately();
                  }}
                  onToggleEffect={() => toggleEffectKey(hKey)}
                  onClick={() => {
                    if (suppressHandClickRef.current) return;
                    handleHandCardClick(idx);
                  }}
                  onDoubleClick={() => {
                    if (suppressHandClickRef.current) return;
                    handleHandCardDoubleClick(idx);
                  }}
                  onHoverStart={(el) => {
                    setHoveredHandIdx(idx);
                    setHoverCardExplain(card.name.toUpperCase());
                    openHoverPreview(
                      {
                        key: hKey,
                        card,
                        currentHealth: card.health,
                        maxHealth: card.health,
                        attack: card.attack,
                        source: 'hand',
                        index: idx,
                      },
                      el
                    );
                  }}
                  onHoverEnd={() => {
                    setHoveredHandIdx((cur) => (cur === idx ? null : cur));
                    setHoverCardExplain(null);
                    scheduleHoverClose(hKey);
                  }}
                  showHoverNameplate={settings.showCardHoverNameplates}
                  enlargeOnHover={settings.handPreviewMode === 'enlarge'}
                  enlargeScale={settings.handEnlargeScale}
                  cardScale={settings.handCardScale}
                  ariaLabel={`Hand card ${card.name} (${card.attack} Attack, ${card.health} Health)`}
                />
              </div>
            );
          })}
        </div>

        {/* Desktop Bottom-Right: Summons + End Turn Action Dock & Player Graveyard */}
        <div className="hidden md:flex flex-col items-end gap-1.5 min-w-0">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-[#171210]/90 border border-[#6e5638]/85 text-[10px] font-mono-nums font-bold text-amber-300 whitespace-nowrap">
              Summons: {grid.summonsRemaining}/2
            </span>
            <button
              type="button"
              disabled={phase !== 'player' || isPaused || Boolean(resultSnapshot)}
              onClick={handleEndTurn}
              className="btn-bronze-orange px-3.5 py-1 rounded font-display text-[11px] font-bold tracking-wider text-white cursor-pointer disabled:opacity-45 shrink-0 whitespace-nowrap shadow-lg"
            >
              {phase === 'enemy' ? 'Enemy Acting...' : 'End Turn'}
            </button>
          </div>
          <GraveyardPileWidget
            side="player"
            count={grid.playerGraveyard.length}
            cachedArtMap={cachedArtMap}
            pulse={graveyardPulse.player}
            onClick={() => setInspectGraveyard('player')}
            scale={settings.graveyardScale}
          />
        </div>
      </footer>

      {/* FLOATING 3D HAND CARD — centered under the hidden cursor while dragging */}
      {handDrag && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[70] [transform-style:preserve-3d]"
          style={{
            left: `${handDrag.x}px`,
            top: `${handDrag.y}px`,
            transform: `translate(-50%, -50%) perspective(1100px) rotateX(${
              handDrag.tiltX + 8
            }deg) rotateY(${handDrag.tiltY}deg) translateZ(80px) scale(1.2)`,
            transition: 'transform 70ms ease-out',
            filter:
              'drop-shadow(0 30px 28px rgba(0,0,0,0.82)) drop-shadow(0 0 22px rgba(253,224,71,0.4))',
            willChange: 'transform',
          }}
        >
          <BattleCardTile
            card={handDrag.card}
            cachedArtMap={cachedArtMap}
            variant="hand"
            isPlayable
            cardScale={settings.handCardScale}
          />
        </div>
      )}

      {/* IN-PLACE 3D ZOOMED HOVER CARD PREVIEW (1s hand / 2s field dwell, fade in/out) */}
      {hoverPreview && phase === 'player' && !isPaused && !resultSnapshot &&
        createPortal(
          <div
          data-testid="hover-card-preview"
          onMouseEnter={() => {
            if (hoverCloseTimerRef.current !== null) {
              clearTimeout(hoverCloseTimerRef.current);
              hoverCloseTimerRef.current = null;
            }
            setHoverPreviewVisible(true);
          }}
          onMouseLeave={(e) => {
            // Moving from the preview back onto the card itself should keep it open.
            const r = hoverPreview.rect;
            const insideCard =
              e.clientX >= r.left &&
              e.clientX <= r.left + r.width &&
              e.clientY >= r.top &&
              e.clientY <= r.top + r.height;
            if (!insideCard) scheduleHoverClose(hoverPreview?.key);
          }}
          onClick={handleZoomCardBodyClick}
          onContextMenu={(e) => {
            e.preventDefault();
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
            openRightClickPreview({
              key: hoverPreview.key,
              card: hoverPreview.card,
              currentHealth: hoverPreview.currentHealth,
              maxHealth: hoverPreview.maxHealth,
              attack: hoverPreview.attack,
              label: hoverPreview.source === 'hand' ? 'PLAYER HAND' : 
                     hoverPreview.source === 'player-board' ? `PLAYER FIELD · SLOT ${hoverPreview.index + 1}` :
                     `ENEMY FIELD · SLOT ${hoverPreview.index + 1}`,
              rect,
            });
          }}
          onMouseDown={(e) => {
            // Start drag from preview for hand cards
            if (hoverPreview.source === 'hand' && e.button === 0) {
              if (phase !== 'player' || isPaused || resultSnapshot) return;
              if (grid.summonsRemaining <= 0) return;
              const card = grid.playerHand[hoverPreview.index];
              if (!card) return;
              beginHandDrag(e, hoverPreview.index, card);
            }
          }}
          draggable={hoverPreview.source === 'hand' && phase === 'player' && grid.summonsRemaining > 0 && !isPaused && !resultSnapshot}
          onDragStart={(e) => {
            if (hoverPreview.source !== 'hand') return;
            closeHoverImmediately();
            setHoveredHandIdx(null);
            setSelectedAttackerSlot(null);
            setDragSource({ type: 'hand', index: hoverPreview.index });
            setSelectedHandIdx(hoverPreview.index);
            e.dataTransfer.setData(
              'application/x-abyssal-drag',
              JSON.stringify({ type: 'hand', index: hoverPreview.index })
            );
            e.dataTransfer.setData('text/plain', String(hoverPreview.index));
            e.dataTransfer.effectAllowed = 'move';
            const card = grid.playerHand[hoverPreview.index];
            if (card) {
              setCombatLog(`Drop ${card.name} onto any open Slot (1–9)!`);
            }
          }}
          onDragEnd={() => {
            setDragSource(null);
          }}
          style={{
            left: `${hoverCenterX}px`,
            top: `${hoverCenterY}px`,
            width: `${hoverCardW}px`,
            height: `${hoverCardH}px`,
            transform: `translate(-50%, -50%) scale(${hoverCardScale})`,
            transformOrigin: 'center center',
            opacity: hoverPreviewVisible ? 1 : 0,
            transition: `opacity ${
              hoverPreviewVisible
                ? hoverPreview.source === 'hand'
                  ? settings.handPreviewFadeInMs
                  : settings.fieldPreviewFadeInMs
                : hoverPreview.source === 'hand'
                ? settings.handPreviewFadeOutMs
                : settings.fieldPreviewFadeOutMs
            }ms ease`,
            pointerEvents: 'auto',
          }}
          className={`fixed z-40 drop-shadow-[0_18px_40px_rgba(0,0,0,0.95)]${
            hoverPreview?.source === 'hand' ? ' cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          <GameCard
            card={hoverPreview.card}
            cachedArtMap={cachedArtMap}
            currentHealth={hoverPreview.currentHealth}
            maxHealth={hoverPreview.maxHealth}
            attackOverride={hoverPreview.attack}
            socketLayout="none"
            enableTilt
            idleBreathe
            compact
            effectOpen={Boolean(effectOpenKeys[hoverPreview.key])}
            onToggleEffect={() => toggleEffectKey(hoverPreview.key)}
          />
          </div>,
          document.body
        )}

      {/* FLYING CARD DRAW OVERLAY (deck -> 3D flip arc -> hand) */}
      {drawFlight && (
        <div
          ref={drawFlightRef}
          className="pointer-events-none fixed left-0 top-0 z-[60] animate-draw-flash [perspective:1050px]"
          style={
            {
              opacity: 0,
              willChange: 'transform, opacity',
              '--draw-speed': `${settings.cardDrawSpeedMs}ms`,
            } as React.CSSProperties
          }
        >
          <div className="relative animate-draw-flip [transform-style:preserve-3d]">
            {/* Front face (revealed mid-flight) */}
            <div style={{ backfaceVisibility: 'hidden' }}>
              <BattleCardTile card={drawFlight.card} cachedArtMap={cachedArtMap} variant="hand" cardScale={settings.handCardScale} />
            </div>
            {/* Back face (shown leaving the deck) */}
            <div
              className="absolute inset-0"
              style={{ transform: 'rotateY(180deg)', backfaceVisibility: 'hidden' }}
              aria-hidden="true"
            >
              <div
                className="relative w-full h-full rounded-[10px] p-[3.5px] border-2 border-[#8b8f96] shadow-[inset_0_0_18px_rgba(0,0,0,0.65)]"
                style={{ background: 'linear-gradient(165deg, #4a4d52 0%, #23272c 50%, #3d4045 100%)' }}
              >
                <div className="relative w-full h-full rounded-[7px] overflow-hidden bg-[#121014] border border-[#5b4831]">
                  <img
                    src={cachedArtMap['card-back'] || BUNDLED_ART_URLS.cardBack}
                    alt=""
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(125deg, rgba(255,224,158,0.16) 0%, transparent 45%, rgba(0,0,0,0.4) 100%)',
                    }}
                  />
                </div>
                <div className="pointer-events-none absolute -left-[4.5px] top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 border border-slate-200/70 bg-[#8b8f96]" />
                <div className="pointer-events-none absolute -right-[4.5px] top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 border border-slate-200/70 bg-[#8b8f96]" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ENEMY DRAW FLIGHT OVERLAY */}
      {enemyDrawFlight && (
        <div
          ref={enemyDrawFlightRef}
          className="pointer-events-none fixed left-0 top-0 z-[60]"
          style={{ opacity: 0, willChange: 'transform, opacity' }}
          aria-hidden="true"
        >
          <OrnateCardBack cachedArtMap={cachedArtMap} scale={settings.enemyHandCardScale} side="enemy" />
        </div>
      )}

      {/* ENEMY SUMMON DRAG FLIGHT OVERLAY */}
      {enemySummonFlight && (
        <div
          ref={enemySummonFlightRef}
          className="pointer-events-none fixed left-0 top-0 z-[60]"
          style={{ opacity: 0, willChange: 'transform, opacity' }}
          aria-hidden="true"
        >
          <div className="relative">
            <OrnateCardBack cachedArtMap={cachedArtMap} scale={settings.enemyHandCardScale} side="enemy" />
            <div className="pointer-events-none absolute -top-2 -left-2 w-6 h-6">
              <svg viewBox="0 0 24 24" className="w-6 h-6 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]" fill="none">
                <path d="M3 2 L3 18 L8 14 L11 20 L14 19 L11 13 L17 13 Z" fill="#f5cf87" stroke="#1c1612" strokeWidth="1.2" />
              </svg>
            </div>
          </div>
        </div>
      )}

      {/* 3D SUMMONING PORTAL & RIFT OVERLAY */}
      {summonFxList.map((summonFx) => (
        <div
          key={summonFx.key}
          className="pointer-events-none fixed z-[45]"
          style={{ left: summonFx.x, top: summonFx.y }}
          aria-hidden="true"
        >
          <div
            className="absolute left-0 top-0"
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
      ))}

      {/* PAUSE MODAL */}
      {isPaused && !resultSnapshot && !introActive && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
          role="dialog"
          aria-modal="true"
          aria-label="Battle Paused"
        >
          <div className="fantasy-panel rounded-xl p-6 w-full max-w-sm max-h-[90dvh] overflow-y-auto text-center space-y-5">
            <h2 className="font-display text-2xl font-bold tracking-widest text-[#f3cf88]">
              PAUSED
            </h2>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setIsPaused(false);
                }}
                className="w-full btn-bronze-orange py-2.5 rounded-lg font-display text-sm font-bold tracking-wider text-white flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Resume Battle
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  resetMatch();
                }}
                className="w-full btn-bronze-gold py-2.5 rounded-lg font-display text-sm font-bold tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Restart Match
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onExitToMenu();
                }}
                className="w-full btn-bronze-stone py-2.5 rounded-lg font-display text-sm font-bold tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                <Home className="w-4 h-4" />
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY / DEFEAT MODAL */}
      {resultSnapshot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85"
          role="dialog"
          aria-modal="true"
          aria-label={resultSnapshot.victory ? 'Victory' : 'Defeat'}
        >
          <div className="fantasy-panel rounded-xl p-7 w-full max-w-md text-center space-y-5">
            <div className="flex justify-center">
              {resultSnapshot.victory ? (
                <Trophy className="w-12 h-12 text-amber-300" />
              ) : (
                <Skull className="w-12 h-12 text-rose-400" />
              )}
            </div>

            <h2
              className={`font-display text-3xl font-extrabold tracking-widest ${
                resultSnapshot.victory ? 'text-amber-300' : 'text-rose-400'
              }`}
            >
              {resultSnapshot.victory ? 'VICTORY' : 'DEFEATED'}
            </h2>

            <div className="grid grid-cols-2 gap-3 text-left">
              <div className="fantasy-inset rounded-lg p-3">
                <div className="text-[10px] font-display text-[#b8aa93]">TURNS</div>
                <div className="font-mono-nums text-xl font-bold text-[#f3ead8]">
                  {resultSnapshot.turns}
                </div>
              </div>
              <div className="fantasy-inset rounded-lg p-3">
                <div className="text-[10px] font-display text-[#b8aa93]">DAMAGE DEALT</div>
                <div className="font-mono-nums text-xl font-bold text-amber-300">
                  {resultSnapshot.totalDamageDealt}
                </div>
              </div>
              <div className="fantasy-inset rounded-lg p-3">
                <div className="text-[10px] font-display text-[#b8aa93]">SUMMONED</div>
                <div className="font-mono-nums text-xl font-bold text-sky-300">
                  {resultSnapshot.unitsSummoned}
                </div>
              </div>
              <div className="fantasy-inset rounded-lg p-3">
                <div className="text-[10px] font-display text-[#b8aa93]">FOES DEFEATED</div>
                <div className="font-mono-nums text-xl font-bold text-emerald-300">
                  {resultSnapshot.enemiesDefeated}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                type="button"
                data-start="true"
                onClick={() => {
                  soundEngine.playClick();
                  resetMatch();
                }}
                className="flex-1 btn-bronze-orange py-3 rounded-lg font-display text-sm font-bold tracking-wider text-white cursor-pointer flex items-center justify-center gap-2"
              >
                <Swords className="w-4 h-4" />
                Play Again
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onExitToMenu();
                }}
                className="flex-1 btn-bronze-stone py-3 rounded-lg font-display text-sm font-bold tracking-wider cursor-pointer"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
      {/* GRAVEYARD INSPECTOR MODAL */}
      {inspectGraveyard && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/82"
          role="dialog"
          aria-modal="true"
          aria-label={`${inspectGraveyard === 'enemy' ? 'Enemy' : 'Player'} Graveyard`}
        >
          <div className="fantasy-panel rounded-xl p-5 sm:p-6 w-full max-w-2xl max-h-[85dvh] overflow-y-auto space-y-4 text-[#f3ead8]">
            <div className="flex items-center justify-between gap-3 border-b border-[#5b472f] pb-3">
              <div className="flex items-center gap-2.5">
                <Skull className="w-5 h-5 text-purple-300" />
                <h2 className="font-display text-lg font-bold tracking-wider text-[#f3cf88]">
                  {inspectGraveyard === 'enemy' ? 'ENEMY GRAVEYARD' : 'PLAYER GRAVEYARD'} (
                  {(inspectGraveyard === 'enemy'
                    ? grid.enemyGraveyard
                    : grid.playerGraveyard
                  ).length}
                  )
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setInspectGraveyard(null);
                }}
                aria-label="Close graveyard"
                className="w-8 h-8 rounded flex items-center justify-center bg-[#2a211b] border border-[#8e6e43] text-amber-100 hover:border-amber-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(inspectGraveyard === 'enemy' ? grid.enemyGraveyard : grid.playerGraveyard).length ===
            0 ? (
              <div className="fantasy-inset rounded-lg py-10 px-4 text-center text-sm text-[#b8aa93]">
                No fallen cards rest in this Graveyard yet.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 justify-items-center">
                {(inspectGraveyard === 'enemy' ? grid.enemyGraveyard : grid.playerGraveyard).map(
                  (c, idx) => (
                    <div key={`gy-${inspectGraveyard}-${c.id}-${idx}`} className="pointer-events-none">
                      <BattleCardTile
                        card={c}
                        cachedArtMap={cachedArtMap}
                        variant="hand"
                        cardScale={settings.handCardScale}
                      />
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* RIGHT-CLICK CARD PREVIEW — enlarged in place, following the source card */}
      {inspectedCardPreview && (() => {
        const baseCardW = 228;
        const baseCardH = 324;
        const previewPosition = computeZoomPreviewPosition(
          {
            key: inspectedCardPreview.key,
            card: inspectedCardPreview.card,
            currentHealth: inspectedCardPreview.currentHealth,
            maxHealth: inspectedCardPreview.maxHealth,
            attack: inspectedCardPreview.attack,
            source: 'player-board',
            index: 0,
            rect: inspectedCardPreview.rect,
          },
          settings.rightClickPreviewScale,
          settings.previewPositionMode
        );

        // Render directly under body and scale around the exact viewport center.
        // This prevents app/arena transforms and size changes from shifting the
        // right-click preview toward the upper-left.
        return createPortal(
          <div
            data-testid="right-click-card-preview"
            role="dialog"
            aria-modal="true"
            aria-label={`Card Preview: ${inspectedCardPreview.card.name}`}
            onClick={() => setInspectedCardPreview(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setInspectedCardPreview(null);
            }}
            className="fixed inset-0 z-[100] cursor-pointer pointer-events-auto"
            style={{ background: 'rgba(0,0,0,0.28)' }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute animate-scale-in"
              style={{
                left: `${previewPosition.centerX}px`,
                top: `${previewPosition.centerY}px`,
                width: `${baseCardW}px`,
                height: `${baseCardH}px`,
                transform:
                  `translate(-50%, -50%) scale(${previewPosition.scale}) perspective(920px) rotateX(-5deg) rotateY(7deg) translateZ(24px)`,
                transformOrigin: 'center center',
                filter: 'drop-shadow(0 26px 44px rgba(0,0,0,0.88))',
              }}
            >
              <GameCard
                card={inspectedCardPreview.card}
                cachedArtMap={cachedArtMap}
                currentHealth={inspectedCardPreview.currentHealth}
                maxHealth={inspectedCardPreview.maxHealth}
                attackOverride={inspectedCardPreview.attack}
                socketLayout="none"
                enableTilt
                idleBreathe
                compact
                showPowerLabel
                effectOpen={Boolean(effectOpenKeys[inspectedCardPreview.key])}
                onToggleEffect={() => toggleEffectKey(inspectedCardPreview.key)}
              />
            </div>
          </div>,
          document.body
        );
      })()}
    </div>
  );
};
