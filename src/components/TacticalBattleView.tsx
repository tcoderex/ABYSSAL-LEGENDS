import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Heart, Home, LogOut, Play, RotateCcw, Skull, Swords, Trophy, X } from 'lucide-react';
import type {
  BattleGridSnapshot,
  CardData,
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
  summonCardToSlot,
  type BattleGridState,
  type GridCombatHitEvent,
} from '../game/battleGridLogic';
import {
  BattleCardTile,
  DeckPileWidget,
  EmptyBoardSlot,
  GraveyardPileWidget,
  OrnateCardBack,
} from './BattleCardTile';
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

function computeZoomPreviewPosition(target: HoverPreviewTarget) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const maxScaleW = Math.max(0.68, (vw - 24) / 240);
  const zoomScale = Math.min(maxScaleW, Math.max(0.7, Math.min(1, vh / 860)));
  const cardW = Math.round(240 * zoomScale);
  const cardH = Math.round(346 * zoomScale);
  const pad = 12;

  // Hand cards: anchor cleanly just above so the hand stays exposed for dragging.
  if (target.source === 'hand') {
    const centerX = target.rect.left + target.rect.width * 0.5;
    const left = Math.max(pad, Math.min(vw - cardW - pad, centerX - cardW * 0.5));
    const top = Math.max(pad, Math.min(vh - cardH - pad, target.rect.top - cardH + 2));
    return { left, top, zoomScale };
  }

  // Field cards: center the enlarged preview over the hovered card so it reads
  // as an in-place zoom instead of a separate side panel.
  const centerX = target.rect.left + target.rect.width * 0.5;
  const centerY = target.rect.top + target.rect.height * 0.5;
  const left = Math.max(pad, Math.min(vw - cardW - pad, centerX - cardW * 0.5));
  const top = Math.max(pad, Math.min(vh - cardH - pad, centerY - cardH * 0.5));

  return { left, top, zoomScale };
}

export const TacticalBattleView: React.FC<TacticalBattleViewProps> = ({
  allCards,
  chosenHeroIds,
  battleDeckCardIds,
  battleLeadHeroId,
  cachedArtMap,
  settings,
  onExitToMenu,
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
  const [hoverPreview, setHoverPreview] = useState<HoverPreviewTarget | null>(null);
  const [hoverPreviewVisible, setHoverPreviewVisible] = useState(false);
  const [hoveredHandIdx, setHoveredHandIdx] = useState<number | null>(null);
  const [drawFlight, setDrawFlight] = useState<{ card: CardData; key: string } | null>(null);
  const [landedHandIdx, setLandedHandIdx] = useState<number | null>(null);
  const [summonFx, setSummonFx] = useState<{
    key: string;
    x: number;
    y: number;
    w: number;
    h: number;
    color: string;
    secondary: string;
  } | null>(null);
  const drawFlightRef = useRef<HTMLDivElement | null>(null);
  const handRef = useRef<HTMLDivElement | null>(null);
  const prevHandLenRef = useRef<number | null>(null);
  const [inspectedCardPreview, setInspectedCardPreview] = useState<{
    key: string;
    card: CardData;
    currentHealth: number;
    maxHealth: number;
    attack: number;
    label: string;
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

  // Detect a single card draw and launch the arc flight from deck to hand.
  useEffect(() => {
    const len = grid.playerHand.length;
    const prevLen = prevHandLenRef.current;
    prevHandLenRef.current = len;
    if (prevLen === null || len !== prevLen + 1) return;
    const card = grid.playerHand[0];
    if (!card) return;
    setHoveredHandIdx(null);
    setDrawFlight({ card, key: `draw-${Date.now()}-${len}` });
  }, [grid.playerHand]);

  // Animate the flying card along a quadratic arc into the player's hand.
  useEffect(() => {
    if (!drawFlight) return;
    
    // Wait for DOM to be ready after React render
    const runAnimation = () => {
      const el = drawFlightRef.current;
      const handEl = handRef.current;
      const deckEl = document.querySelector(
        '[data-testid="player-deck"]'
      ) as HTMLElement | null;
      if (!el || !handEl) {
        setDrawFlight(null);
        return;
      }

      const reduceMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduceMotion) {
        setDrawFlight(null);
        setLandedHandIdx(0);
        return;
      }

      // Destination: your FIRST (leftmost) hand card — where the newest draw lands.
      const targetEl = (handEl.firstElementChild as HTMLElement | null) ?? handEl;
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
      const anim = el.animate(frames, {
        duration: 2800,
        easing: 'linear',
        fill: 'forwards',
      });
      const landIdx = 0; // newest draw is the first (leftmost) hand card
      anim.onfinish = () => {
        soundEngine.playCardDrawSettle();
        vfxRef.current?.spawnShockwave(
          endX + ownRect.width / 2,
          endY + ownRect.height / 2,
          drawBeam.color
        );
        setDrawFlight(null);
        setLandedHandIdx(landIdx);
      };
      return () => {
        anim.cancel();
      };
    };

    // Delay animation to ensure DOM is ready
    const raf1 = requestAnimationFrame(() => {
      const raf2 = requestAnimationFrame(runAnimation);
      timeoutsRef.current.push(raf2 as unknown as number);
    });
    timeoutsRef.current.push(raf1 as unknown as number);
  }, [drawFlight]);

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
    };
  }, []);

  useEffect(() => {
    if (resultSnapshot) {
      onGameStateChange('gameover');
    } else if (isPaused) {
      onGameStateChange('paused');
    } else {
      onGameStateChange('playing');
    }
  }, [isPaused, resultSnapshot, onGameStateChange]);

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
    const r = anchorEl.getBoundingClientRect();
    const nextTarget: HoverPreviewTarget = {
      ...target,
      rect: { left: r.left, top: r.top, width: r.width, height: r.height },
    };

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

  const scheduleHoverClose = () => {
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
        setHoverPreview(null);
        hoverCloseTimerRef.current = null;
      }, fadeOutMs);
    }, disappearMs);
  };

  const closeHoverImmediately = () => {
    cancelHoverTimers();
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

  const playHitVfx = useCallback((ev: GridCombatHitEvent, cardElement: CardData['element']) => {
    const targetSide = ev.heal ? ev.side : ev.side === 'player' ? 'enemy' : 'player';
    const fromPos = getSlotCenter(ev.side, ev.fromSlot);
    const toPos = getSlotCenter(targetSide, ev.toSlot);

    const vfxType = mapElementToVfx(cardElement);
    soundEngine.playAbility(vfxType, ev.ko);

    setAttackingSlot({ side: ev.side, slot: ev.fromSlot });
    scheduleTimeout(() => setAttackingSlot(null), 360);

    vfxRef.current?.spawnShockwave(fromPos.x, fromPos.y, ev.color);
    vfxRef.current?.triggerBeam({
      fromX: fromPos.x,
      fromY: fromPos.y,
      toX: toPos.x,
      toY: toPos.y,
      beamColor: ev.color,
      beamSecondary: ev.secondary,
      vfxType,
      damageText: ev.damage > 0 ? `-${ev.damage}` : undefined,
      healText: ev.heal ? `+${ev.heal}` : undefined,
      isCrit: ev.ko,
      spawnSkulls: cardElement === 'DARK' || cardElement === 'POISON / DARK' || ev.ko,
    });

    if (ev.damage > 0) {
      setHitSlot({ side: targetSide, slot: ev.toSlot });
      setArenaShake(true);
      scheduleTimeout(() => setHitSlot(null), 320);
      scheduleTimeout(() => setArenaShake(false), 300);
    }
  }, []);

  const toggleEffectKey = (key: string) => {
    setEffectOpenKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const resetMatch = () => {
    timeoutsRef.current.forEach((id) => clearTimeout(id));
    timeoutsRef.current = [];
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
    setSelectedHandIdx(null);
    setDragSource(null);
    setSelectedAttackerSlot(null);
    setHitSlot(null);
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
    element: CardData['element']
  ) => {
    const el =
      side === 'player' ? playerSlotRefs.current[slot] : enemySlotRefs.current[slot];
    if (!el) return;
    const r = el.getBoundingClientRect();
    const beam = getElementBeamColors(element);
    const key = `summon-fx-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setSummonFx({
      key,
      x: r.left + r.width / 2,
      y: r.top + r.height / 2,
      w: r.width,
      h: r.height,
      color: beam.color,
      secondary: beam.secondary,
    });
    scheduleTimeout(() => {
      setSummonFx((cur) => (cur && cur.key === key ? null : cur));
    }, 1150);
  };

  const executeSummon = (handIndex: number, slotIndex: number) => {
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    const card = grid.playerHand[handIndex];
    if (!card) return;

    const uid = `p-u-${uidCounterRef.current++}`;
    const res = summonCardToSlot(grid, 'player', handIndex, slotIndex, uid);
    if (!res.summoned) return;

    soundEngine.playCardSlam();
    closeHoverImmediately();
    setGrid(res.nextState);
    setSelectedHandIdx(null);
    setDragSource(null);
    spawnSummonPortal('player', slotIndex, card.element);

    scheduleTimeout(() => {
      const pos = getSlotCenter('player', slotIndex);
      const beam = getElementBeamColors(card.element);
      vfxRef.current?.spawnSummonPuff(pos.x, pos.y, beam.color, beam.secondary);
      res.events.forEach((ev) => playHitVfx(ev, card.element));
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
    const res = resolveBoardUnitAttack(grid, 'player', attackerSlot, targetSlot);
    if (!res.event || !attacker) return;

    setGrid(res.nextState);
    setSelectedAttackerSlot(null);
    setDragSource(null);
    playHitVfx(res.event, attacker.card.element);
    setCombatLog(
      `${attacker.card.name} struck for ${res.event.damage} damage${res.event.ko ? ' (KO!)' : ''}!`
    );

    scheduleTimeout(() => {
      finishIfEnded(res.nextState);
    }, 420);
  };

  const handlePlayerBoardCardClick = (slotIndex: number) => {
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    closeHoverImmediately();
    const unit = grid.playerBoard[slotIndex];
    if (!unit) return;
    setSelectedHandIdx(null);
    if (unit.hasAttacked) {
      setCombatLog(`${unit.card.name} already attacked this turn — drag it to reposition.`);
      return;
    }
    soundEngine.playClick();
    setSelectedAttackerSlot((prev) => (prev === slotIndex ? null : slotIndex));
    setCombatLog(
      `⚔ READY: ${unit.card.name} — now LEFT CLICK an Enemy card to strike!`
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
  }) => {
    closeHoverImmediately();
    soundEngine.playCardOverlay();
    setInspectedCardPreview(params);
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

  const handleEndTurn = () => {
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    soundEngine.playClick();
    closeHoverImmediately();
    setSelectedHandIdx(null);
    setDragSource(null);
    setSelectedAttackerSlot(null);
    setPhase('enemy');
    setCombatLog('Enemy Turn — Dark forces advance...');

    let working = drawCardForSide(grid, 'enemy');

    scheduleTimeout(() => {
      const summonSlot = pickEnemySummonSlot(working);
      if (summonSlot !== null && working.enemyHand.length > 0) {
        const summonCard = working.enemyHand[0];
        const sumRes = summonCardToSlot(
          working,
          'enemy',
          0,
          summonSlot,
          `e-u-${uidCounterRef.current++}`
        );
        if (sumRes.summoned) {
          working = sumRes.nextState;
          soundEngine.playCardSlam();
          setGrid(working);
          spawnSummonPortal('enemy', summonSlot, summonCard.element);
          const pos = getSlotCenter('enemy', summonSlot);
          const beam = getElementBeamColors(summonCard.element);
          vfxRef.current?.spawnSummonPuff(pos.x, pos.y, beam.color, beam.secondary);
          sumRes.events.forEach((ev) => playHitVfx(ev, summonCard.element));
          setCombatLog(`Enemy summoned ${summonCard.name} to Slot ${summonSlot + 1}!`);
        }
      }

      if (finishIfEnded(working)) return;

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
          }, 420);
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
        playHitVfx(atkRes.event, atkUnit.card.element);
        setCombatLog(
          `${atkUnit.card.name} dealt ${atkRes.event.damage} damage${atkRes.event.ko ? ' (KO!)' : ''}!`
        );

        scheduleTimeout(() => {
          if (finishIfEnded(updated)) return;
          executeNextEnemyAttack(updated, attacksDone + 1);
        }, 560);
      };

      scheduleTimeout(() => executeNextEnemyAttack(working, 0), 520);
    }, 520);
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
  const getTargetColor = (card: CardData | undefined | null): 'red' | 'green' | 'blue' | 'purple' => {
    if (!card) return 'red';
    const sockets = card.sockets || [];
    if (sockets.some((sid) => sid === 'poison' || sid === 'curse')) return 'purple';
    if (sockets.some((sid) => (POWER_SOCKETS[sid]?.healAmount ?? 0) > 0)) return 'green';
    if (card.element === 'LIGHT' || card.element === 'EARTH') return 'green';
    if (card.element === 'DARK' || card.element === 'POISON / DARK') return 'blue';
    return 'red';
  };
  const selectedTargetColor = getTargetColor(selectedAttackerUnit?.card);
  const selectedIsHealer = selectedTargetColor === 'green';
  const draggingBoardUnit =
    dragSource?.type === 'board' ? grid.playerBoard[dragSource.slot] : null;
  const canSummon =
    phase === 'player' &&
    (selectedHandIdx !== null || isDraggingHand) &&
    grid.summonsRemaining > 0 &&
    !isPaused;
  const canMoveBoard = phase === 'player' && isDraggingBoard && !isPaused;
  const zoomPos = hoverPreview ? computeZoomPreviewPosition(hoverPreview) : null;

  return (
    <div
      className={`relative h-[100dvh] w-full overflow-hidden flex flex-col justify-between bg-[#0c0e13] ${
        arenaShake ? 'animate-arena-shake' : ''
      }`}
    >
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
      <div className="fixed top-0 right-0 w-12 h-12 z-50 flex items-start justify-end p-1.5 group">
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
          className="w-7 h-7 rounded-md flex items-center justify-center bg-[#1c1612]/90 border border-[#8a6a3e]/85 text-[#e7cf9e] opacity-25 md:opacity-15 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-200 cursor-pointer shadow-lg"
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* TOP EDGE & TOP ROW: Enemy Deck | Turn Banner overlapping Enemy Hand | Enemy Graveyard */}
      <header className="relative z-30 pt-1 pl-2.5 pr-10 md:px-6 flex items-start justify-between gap-2 shrink-0">
        <div className="hidden md:flex">
          <DeckPileWidget
            side="enemy"
            count={grid.enemyDeck.length}
            cachedArtMap={cachedArtMap}
            pulse={deckPulse.enemy}
          />
        </div>
        <div className="md:hidden px-2 py-1 rounded bg-[#181310]/90 border border-[#d18a3f]/75 text-[10px] font-display font-bold text-[#f3ead8] font-mono-nums whitespace-nowrap shrink-0 mt-1">
          DK {grid.enemyDeck.length}
        </div>

        <div className="flex flex-col items-center min-w-0">
          <div className="relative z-20 -mb-1.5 sm:-mb-2.5 px-4 sm:px-7 py-0.5 rounded-md bg-gradient-to-b from-[#3b2f24] to-[#1e1813] border-2 border-[#b78c4f] shadow-[0_6px_18px_rgba(0,0,0,0.85)]">
            <h1
              data-testid="battle-mode-turn-banner"
              className="font-display text-[11px] sm:text-sm md:text-[15px] font-extrabold tracking-[0.12em] sm:tracking-[0.14em] text-[#f7d894] whitespace-nowrap"
            >
              TURN {grid.turnNumber} - BATTLE MODE
            </h1>
          </div>

          <div
            data-testid="enemy-hand"
            className="relative z-10 flex items-start justify-center"
            aria-label={`Enemy Hand (${grid.enemyHand.length} cards)`}
          >
            {grid.enemyHand.map((_, idx) => {
              const mid = (grid.enemyHand.length - 1) / 2;
              const deg = (idx - mid) * 3.5;
              const arcY = -Math.abs(idx - mid) * 1.5;
              return (
                <div
                  key={`eh-${idx}`}
                  className={idx > 0 ? '-ml-2 sm:-ml-2.5' : ''}
                  style={{ transform: `translateY(${arcY}px) rotate(${deg}deg)` }}
                >
                  <OrnateCardBack cachedArtMap={cachedArtMap} />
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
          />
        </div>
        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            setInspectGraveyard('enemy');
          }}
          aria-label={`Inspect Enemy Graveyard (${grid.enemyGraveyard.length} cards)`}
          className="md:hidden px-2 py-1 rounded bg-[#181310]/90 border border-[#7b7585]/80 text-[10px] font-display font-bold text-[#cfc6d8] font-mono-nums whitespace-nowrap shrink-0 mt-1 cursor-pointer"
        >
          GY {grid.enemyGraveyard.length}
        </button>
      </header>

      {/* MIDDLE: MIRRORED 9-SLOT ARENA + CENTER CARVED STONE BATTLEFIELD DIVIDER */}
      <main className="relative z-20 flex-1 min-h-0 flex flex-col items-center justify-center px-1 sm:px-3 py-0.5 [perspective:1400px]">
        <div
          ref={arenaScrollRef}
          className="w-full overflow-x-auto lg:overflow-visible no-scrollbar px-2 lg:px-0 py-4 sm:py-3 flex lg:justify-center lg:[transform:rotateX(5deg)] [transform-style:preserve-3d]"
        >
          <div className="flex flex-col items-center gap-1.5 sm:gap-2 mx-auto w-max [transform-style:preserve-3d]">
          {/* ENEMY ROW (9 SLOTS) */}
          <div
            data-testid="enemy-board-row"
            className="flex items-center justify-center gap-1.5 sm:gap-2 md:gap-2.5 lg:gap-3 xl:gap-3.5 2xl:gap-4 [transform-style:preserve-3d]"
            aria-label="Enemy 9-Slot Battlefield Row"
          >
            {grid.enemyBoard.map((unit, idx) =>
              unit ? (
                <BattleCardTile
                  key={unit.uid}
                  card={unit.card}
                  cachedArtMap={cachedArtMap}
                  variant={idx === 4 ? 'hero' : 'board'}
                  ownerSide="enemy"
                  currentHealth={unit.currentHealth}
                  maxHealth={unit.maxHealth}
                  attackOverride={unit.attack}
                  isCommander={unit.isCommander}
                  isValidTarget={
                    phase === 'player' &&
                    !selectedIsHealer &&
                    (selectedAttackerSlot !== null ||
                      (Boolean(draggingBoardUnit) && !draggingBoardUnit?.hasAttacked))
                  }
                  targetColor={selectedTargetColor}
                  isDraggingActive={isDraggingActive}
                  animState={
                    hitSlot?.side === 'enemy' && hitSlot.slot === idx
                      ? 'hit'
                      : attackingSlot?.side === 'enemy' && attackingSlot.slot === idx
                      ? 'lunge-down'
                      : 'idle'
                  }
                  effectOpen={Boolean(effectOpenKeys[unit.uid])}
                  onToggleEffect={() => toggleEffectKey(unit.uid)}
                  onClick={() => handleEnemyBoardCardClick(idx)}
                  onDropCard={(e) => handleDropOnEnemyCard(idx, e)}
                  onContextMenu={() =>
                    openRightClickPreview({
                      key: unit.uid,
                      card: unit.card,
                      currentHealth: unit.currentHealth,
                      maxHealth: unit.maxHealth,
                      attack: unit.attack,
                      label: `ENEMY FIELD · SLOT ${idx + 1}`,
                    })
                  }
                  onMouseDown={closeHoverImmediately}
                  onHoverStart={(el) =>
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
                    )
                  }
                  onHoverEnd={scheduleHoverClose}
                  tileRef={(el) => {
                    enemySlotRefs.current[idx] = el;
                  }}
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
            className="flex items-center justify-center gap-1.5 sm:gap-2 md:gap-2.5 lg:gap-3 xl:gap-3.5 2xl:gap-4 [transform-style:preserve-3d]"
            aria-label="Player 9-Slot Battlefield Row"
          >
            {grid.playerBoard.map((unit, idx) =>
              unit ? (
                <BattleCardTile
                  key={unit.uid}
                  card={unit.card}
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
                  onContextMenu={() =>
                    openRightClickPreview({
                      key: unit.uid,
                      card: unit.card,
                      currentHealth: unit.currentHealth,
                      maxHealth: unit.maxHealth,
                      attack: unit.attack,
                      label: `PLAYER FIELD · SLOT ${idx + 1}`,
                    })
                  }
                  animState={
                    hitSlot?.side === 'player' && hitSlot.slot === idx
                      ? 'hit'
                      : attackingSlot?.side === 'player' && attackingSlot.slot === idx
                      ? 'lunge-up'
                      : 'idle'
                  }
                  effectOpen={Boolean(effectOpenKeys[unit.uid])}
                  onToggleEffect={() => toggleEffectKey(unit.uid)}
                  onClick={() => handlePlayerBoardCardClick(idx)}
                  onMouseDown={closeHoverImmediately}
                  onHoverStart={(el) =>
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
                    )
                  }
                  onHoverEnd={scheduleHoverClose}
                  tileRef={(el) => {
                    playerSlotRefs.current[idx] = el;
                  }}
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
      </main>

      {/* BOTTOM ROW: PLAYER DECK | FANNED PLAYER HAND | TURN CONTROLS + PLAYER GRAVEYARD */}
      <footer className="relative z-30 pb-2 sm:pb-2.5 px-2.5 sm:px-6 flex flex-col md:flex-row md:items-end justify-between gap-1.5 md:gap-3 shrink-0">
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
        <div className="hidden md:flex flex-col items-start gap-1.5">
          <div className="pointer-events-none px-2.5 py-0.5 rounded bg-[#14100e]/85 border border-[#5e4a31]/80 text-[10px] font-medium text-[#dfd0b4] max-w-[270px] truncate shadow">
            {combatLog}
          </div>
          <DeckPileWidget
            side="player"
            count={grid.playerDeck.length}
            cachedArtMap={cachedArtMap}
            pulse={deckPulse.player}
          />
        </div>

        {/* Bottom-Center: Symmetrical Fanned Player Hand */}
        <div
          ref={handRef}
          data-testid="player-hand"
          className="w-full md:w-auto flex-1 flex items-end justify-center pb-0.5 min-w-0 overflow-x-auto md:overflow-visible no-scrollbar px-1 md:px-0"
          aria-label={`Player Hand (${grid.playerHand.length} cards)`}
        >
          {grid.playerHand.map((card, idx) => {
            const handCount = grid.playerHand.length;
            const mid = (handCount - 1) / 2;
            // Wider fan angle when few cards, tighter when the hand is full.
            const deg = (idx - mid) * (handCount <= 4 ? 4.2 : handCount <= 7 ? 3.4 : 2.7);
            const lift = Math.abs(idx - mid) * (handCount <= 4 ? 4 : handCount <= 7 ? 3.5 : 2.8);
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
            const isHovered = hoveredHandIdx === idx;
            const enlargeMode = settings.handPreviewMode === 'enlarge';

            return (
              <div
                key={hKey}
                data-hand-idx={idx}
                onMouseDown={(e) => beginHandDrag(e, idx, card)}
                onDragStartCapture={(e) => e.preventDefault()}
                className={`shrink-0 ${
                  isHovered ? 'z-50 drop-shadow-[0_18px_26px_rgba(0,0,0,0.82)]' : 'hover:z-30'
                } ${landedHandIdx === idx ? 'animate-draw-land' : ''}`}
                style={{
                  marginLeft: idx === 0 ? 0 : cardOverlap,
                  transform: isHovered
                    ? `translateY(-18px) rotate(0deg) scale(${enlargeMode ? 1.02 : 1.14})`
                    : `translateY(${lift}px) rotate(${deg}deg)`,
                  transition: 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1)',
                  transformOrigin: 'bottom center',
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
                  onContextMenu={() =>
                    openRightClickPreview({
                      key: hKey,
                      card,
                      currentHealth: card.health,
                      maxHealth: card.health,
                      attack: card.attack,
                      label: 'PLAYER HAND',
                    })
                  }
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
                    scheduleHoverClose();
                  }}
                  enlargeOnHover={settings.handPreviewMode === 'enlarge'}
                  ariaLabel={`Hand card ${card.name} (${card.attack} Attack, ${card.health} Health)`}
                />
              </div>
            );
          })}
        </div>

        {/* Desktop Bottom-Right: Summons + End Turn Action Dock & Player Graveyard */}
        <div className="hidden md:flex flex-col items-end gap-1.5">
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
          />
        </div>
      )}

      {/* IN-PLACE 3D ZOOMED HOVER CARD PREVIEW (1s hand / 2s field dwell, fade in/out) */}
      {hoverPreview && zoomPos && phase === 'player' && !isPaused && !resultSnapshot && (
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
            if (!insideCard) scheduleHoverClose();
          }}
          onClick={handleZoomCardBodyClick}
          style={{
            left: `${zoomPos.left}px`,
            top: `${zoomPos.top}px`,
            transform: `scale(${zoomPos.zoomScale})`,
            transformOrigin: 'top left',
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
          }}
          className="fixed z-40 cursor-pointer drop-shadow-[0_18px_40px_rgba(0,0,0,0.95)]"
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
        </div>
      )}

      {/* FLYING CARD DRAW OVERLAY (deck -> 3D flip arc -> hand) */}
      {drawFlight && (
        <div
          ref={drawFlightRef}
          className="pointer-events-none fixed left-0 top-0 z-[60] animate-draw-flash [perspective:1050px]"
          style={{ opacity: 0, willChange: 'transform, opacity' }}
        >
          <div className="relative animate-draw-flip [transform-style:preserve-3d]">
            {/* Front face (revealed mid-flight) */}
            <div style={{ backfaceVisibility: 'hidden' }}>
              <BattleCardTile card={drawFlight.card} cachedArtMap={cachedArtMap} variant="hand" />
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

      {/* 3D SUMMONING PORTAL & RIFT OVERLAY */}
      {summonFx && (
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
      )}

      {/* PAUSE MODAL */}
      {isPaused && !resultSnapshot && (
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
                      />
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* RIGHT-CLICK CARD PREVIEW MATCHING SCREENSHOT 2 */}
      {inspectedCardPreview && (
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
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-transparent cursor-pointer pointer-events-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-[250px] sm:w-[280px] md:w-[305px] aspect-[1/1.42] rounded-[16px] p-[4px] select-none [transform-style:preserve-3d] shadow-[0_24px_65px_rgba(0,0,0,0.88),0_0_36px_rgba(148,163,184,0.55)] cursor-default animate-scale-in"
            style={{
              background: 'linear-gradient(165deg, #4a4d52 0%, #241d17 48%, #3d4045 100%)',
              border: '2.5px solid #8b8f96',
            }}
          >
            {/* Dynamic Side Diamond Rivets */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-[4.5px] top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 border border-slate-200/80 bg-[#8b8f96] z-20 shadow-[0_0_8px_rgba(148,163,184,0.8)]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-[4.5px] top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 border border-slate-200/80 bg-[#8b8f96] z-20 shadow-[0_0_8px_rgba(148,163,184,0.8)]"
            />

            <div className="relative w-full h-full rounded-[10px] overflow-hidden bg-[#100d14] border border-[#6b5232] flex flex-col justify-between">
              {/* Top Header matching Screenshot 2: Type on Left with Name & Subtitle, Blue Power Orb on Right */}
              <div className="relative flex items-center justify-between px-2.5 pt-2 pb-1.5 z-20 bg-gradient-to-b from-[#16110d]/95 via-[#140f0c]/85 to-transparent">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#1b1512] border border-amber-400/90 flex items-center justify-center shrink-0 shadow">
                    <ElementEmblem
                      element={inspectedCardPreview.card.element}
                      className="w-3.5 h-3.5 sm:w-4 sm:h-4"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-display font-bold text-[#fde68a] text-[11px] sm:text-[12.5px] leading-tight truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                      {inspectedCardPreview.card.name}
                    </div>
                    <div className="font-semibold tracking-widest text-purple-200 uppercase text-[7px] sm:text-[8px] leading-none mt-0.5">
                      {inspectedCardPreview.card.element}
                    </div>
                  </div>
                </div>

                {/* Top-Right Blue POWER Orb (0-100) */}
                <div
                  className="w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center border border-amber-300 shadow-[0_0_12px_rgba(59,130,246,0.95)] shrink-0 ml-1.5"
                  style={{
                    background:
                      'radial-gradient(circle at 35% 30%, #60a5fa 0%, #1d4ed8 58%, #0f172a 100%)',
                  }}
                >
                  <span className="font-display font-extrabold text-[10px] sm:text-[11.5px] text-white tabular-nums leading-none">
                    {inspectedCardPreview.card.power}
                  </span>
                </div>
              </div>

              {/* Painted Creature / Hero Artwork filling the card body */}
              <div className="absolute inset-0 z-0 overflow-hidden">
                <FantasyArt
                  artKey={inspectedCardPreview.card.artKey}
                  customArtUrl={inspectedCardPreview.card.customArtUrl}
                  cachedArtMap={cachedArtMap}
                  alt={inspectedCardPreview.card.name}
                  className="animate-card-breathe"
                />
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(to bottom, rgba(16,13,18,0.75) 0%, transparent 22%, transparent 58%, rgba(16,13,18,0.88) 100%)',
                  }}
                />
              </div>

              {/* Lower Overlay CARD EFFECT Box (Shown only when 'i' button is toggled) */}
              {Boolean(effectOpenKeys[inspectedCardPreview.key]) && (
                <div className="relative mx-2 sm:mx-2.5 mb-1.5 z-20 rounded-md p-2 bg-[#0c0a10]/95 border border-amber-400/80 shadow-[0_4px_16px_rgba(0,0,0,0.92)] animate-scale-in">
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="font-display font-bold text-[9px] sm:text-[10px] text-[#fcd34d] tracking-wider">
                      CARD EFFECT:
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleEffectKey(inspectedCardPreview.key);
                      }}
                      className="w-4 h-4 rounded-full border border-amber-400 bg-amber-400/20 text-amber-200 text-[9px] flex items-center justify-center font-bold cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                  <p className="font-sans text-[8.5px] sm:text-[9.5px] text-[#f3efe8] leading-snug">
                    {inspectedCardPreview.card.effectText}
                  </p>
                </div>
              )}

              {/* Bottom Stat Bar: / ATTACK | RARITY JEWEL | HEALTH ♥ */}
              <div className="relative grid grid-cols-[1fr_auto_1fr] items-center px-2.5 py-1.5 bg-gradient-to-b from-[#2e231c] to-[#15110d] border-t border-[#735938] shrink-0 z-20">
                <span className="justify-self-start font-display font-bold text-white text-[11px] sm:text-[12px] tracking-tight whitespace-nowrap leading-none">
                  / {inspectedCardPreview.attack}
                </span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    soundEngine.playCardOverlay();
                    toggleEffectKey(inspectedCardPreview.key);
                  }}
                  title="Toggle Card Effect"
                  aria-label="Toggle Card Effect"
                  className="justify-self-center flex items-center gap-1 px-1.5 py-0.5 rounded border border-amber-400/80 bg-gradient-to-b from-[#3a2d21] to-[#1a140f] hover:border-amber-200 cursor-pointer shadow focus-visible:outline-none"
                >
                  <div className="scale-65 origin-center">
                    <RarityGemIcon rarity={inspectedCardPreview.card.rarity} />
                  </div>
                </button>

                <span className="justify-self-end font-display font-bold text-white text-[11px] sm:text-[12px] tracking-tight whitespace-nowrap leading-none flex items-center gap-1">
                  {inspectedCardPreview.currentHealth}
                  <Heart className="w-3 h-3 text-rose-500 fill-rose-600 inline shrink-0" />
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
