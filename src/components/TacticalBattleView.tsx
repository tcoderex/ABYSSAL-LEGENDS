import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Home, LogOut, Play, RotateCcw, Skull, Swords, Trophy } from 'lucide-react';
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
import { GameCard } from './GameCard';
import { BattleVfxCanvas, type BattleVfxHandle } from './BattleVfxCanvas';
import { BUNDLED_ART_URLS } from '../data/artRegistry';
import { soundEngine } from '../audio/soundEngine';

interface TacticalBattleViewProps {
  allCards: CardData[];
  chosenHeroIds: string[];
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

  const centerX = target.rect.left + target.rect.width * 0.5;
  const left = Math.max(pad, Math.min(vw - cardW - pad, centerX - cardW * 0.5));
  // Anchor cleanly just above the hovered Hand card so the hand card underneath remains exposed for dragging/clicking
  const rawTop = target.rect.top - cardH + 2;
  const top = Math.max(pad, Math.min(vh - cardH - pad, rawTop));

  return { left, top, zoomScale };
}

export const TacticalBattleView: React.FC<TacticalBattleViewProps> = ({
  allCards,
  chosenHeroIds,
  cachedArtMap,
  onExitToMenu,
  onGameStateChange,
}) => {
  const [grid, setGrid] = useState<BattleGridState>(() =>
    createInitialBattleGridState(allCards, chosenHeroIds)
  );
  const [phase, setPhase] = useState<'player' | 'enemy'>('player');
  const [isPaused, setIsPaused] = useState(false);
  const [resultSnapshot, setResultSnapshot] = useState<BattleGridSnapshot | null>(null);

  const [selectedHandIdx, setSelectedHandIdx] = useState<number | null>(null);
  const [draggingHandIdx, setDraggingHandIdx] = useState<number | null>(null);
  const [selectedAttackerSlot, setSelectedAttackerSlot] = useState<number | null>(null);
  const [effectOpenKeys, setEffectOpenKeys] = useState<Record<string, boolean>>({});
  const [hoverPreview, setHoverPreview] = useState<HoverPreviewTarget | null>(null);
  const [hitSlot, setHitSlot] = useState<{ side: 'player' | 'enemy'; slot: number } | null>(null);
  const [attackingSlot, setAttackingSlot] = useState<{ side: 'player' | 'enemy'; slot: number } | null>(null);
  const [arenaShake, setArenaShake] = useState(false);
  const [combatLog, setCombatLog] = useState<string>(
    'Drag, double-click, or click Hand to summon.'
  );

  const vfxRef = useRef<BattleVfxHandle | null>(null);
  const arenaScrollRef = useRef<HTMLDivElement | null>(null);
  const playerSlotRefs = useRef<(HTMLElement | null)[]>([]);
  const enemySlotRefs = useRef<(HTMLElement | null)[]>([]);
  const timeoutsRef = useRef<number[]>([]);
  const hoverOpenTimerRef = useRef<number | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const uidCounterRef = useRef(1);

  const scheduleTimeout = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timeoutsRef.current.push(id);
    return id;
  };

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
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setHoverPreview(null);
        setIsPaused((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [resultSnapshot]);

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
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    if (draggingHandIdx !== null) return;
    // Only spawn the large detailed GameCard zoom popup for Hand cards (field units scale & inspect in-place)
    if (target.source !== 'hand') return;

    cancelHoverTimers();
    const r = anchorEl.getBoundingClientRect();
    const nextTarget: HoverPreviewTarget = {
      ...target,
      rect: { left: r.left, top: r.top, width: r.width, height: r.height },
    };

    hoverOpenTimerRef.current = window.setTimeout(() => {
      setHoverPreview(nextTarget);
      hoverOpenTimerRef.current = null;
    }, 135);
  };

  const scheduleHoverClose = () => {
    if (hoverOpenTimerRef.current !== null) {
      clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
    if (hoverCloseTimerRef.current !== null) {
      clearTimeout(hoverCloseTimerRef.current);
    }
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setHoverPreview(null);
      hoverCloseTimerRef.current = null;
    }, 75);
  };

  const closeHoverImmediately = () => {
    cancelHoverTimers();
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
    setGrid(createInitialBattleGridState(allCards, chosenHeroIds));
    setPhase('player');
    setIsPaused(false);
    setResultSnapshot(null);
    setSelectedHandIdx(null);
    setDraggingHandIdx(null);
    setSelectedAttackerSlot(null);
    setHitSlot(null);
    setCombatLog('Drag, double-click, or click Hand to summon.');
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
    setDraggingHandIdx(null);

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

  const handleDropOnSlot = (slotIndex: number, e: React.DragEvent<HTMLButtonElement>) => {
    const rawIdx = e.dataTransfer.getData('text/plain');
    const parsedIdx = rawIdx !== '' ? Number(rawIdx) : draggingHandIdx;
    if (parsedIdx === null || Number.isNaN(parsedIdx)) return;
    executeSummon(parsedIdx, slotIndex);
  };

  const handlePlayerBoardCardClick = (slotIndex: number) => {
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    closeHoverImmediately();
    const unit = grid.playerBoard[slotIndex];
    if (!unit) return;
    setSelectedHandIdx(null);
    if (unit.hasAttacked) {
      setCombatLog(`${unit.card.name} already attacked this turn.`);
      return;
    }
    setSelectedAttackerSlot((prev) => (prev === slotIndex ? null : slotIndex));
    setCombatLog(`Selected ${unit.card.name} — click any Enemy card on the top row to attack!`);
  };

  const handleEnemyBoardCardClick = (targetSlot: number) => {
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    closeHoverImmediately();
    if (selectedAttackerSlot === null) {
      setCombatLog('Click a ready unit on your Player Row first to choose an attacker.');
      return;
    }

    const attacker = grid.playerBoard[selectedAttackerSlot];
    const res = resolveBoardUnitAttack(grid, 'player', selectedAttackerSlot, targetSlot);
    if (!res.event || !attacker) return;

    setGrid(res.nextState);
    setSelectedAttackerSlot(null);
    playHitVfx(res.event, attacker.card.element);
    setCombatLog(
      `${attacker.card.name} struck for ${res.event.damage} damage${res.event.ko ? ' (KO!)' : ''}!`
    );

    scheduleTimeout(() => {
      finishIfEnded(res.nextState);
    }, 420);
  };

  const handleEndTurn = () => {
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    soundEngine.playClick();
    closeHoverImmediately();
    setSelectedHandIdx(null);
    setDraggingHandIdx(null);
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
  const canSummon =
    phase === 'player' &&
    (selectedHandIdx !== null || draggingHandIdx !== null) &&
    grid.summonsRemaining > 0 &&
    !isPaused;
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
            'radial-gradient(circle at 50% 48%, rgba(8,10,14,0.14) 0%, rgba(7,8,11,0.72) 100%)',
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
          <DeckPileWidget side="enemy" count={grid.enemyDeck.length} />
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
                  <OrnateCardBack />
                </div>
              );
            })}
          </div>
        </div>

        <div className="hidden md:flex">
          <GraveyardPileWidget side="enemy" count={grid.enemyGraveyard.length} />
        </div>
        <div className="md:hidden px-2 py-1 rounded bg-[#181310]/90 border border-[#7b7585]/80 text-[10px] font-display font-bold text-[#cfc6d8] font-mono-nums whitespace-nowrap shrink-0 mt-1">
          GY {grid.enemyGraveyard.length}
        </div>
      </header>

      {/* MIDDLE: MIRRORED 9-SLOT ARENA + CENTER CARVED STONE BATTLEFIELD DIVIDER */}
      <main className="relative z-20 flex-1 min-h-0 flex flex-col items-center justify-center px-1 sm:px-3 py-0.5">
        <div
          ref={arenaScrollRef}
          className="w-full overflow-x-auto lg:overflow-visible no-scrollbar px-2 lg:px-0 flex lg:justify-center"
        >
          <div className="flex flex-col items-center gap-1 sm:gap-1.5 mx-auto w-max">
          {/* ENEMY ROW (9 SLOTS) */}
          <div
            data-testid="enemy-board-row"
            className="flex items-center justify-center gap-1 sm:gap-1.5 md:gap-2"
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
                  isValidTarget={selectedAttackerSlot !== null && phase === 'player'}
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
                  />
                </div>
              )
            )}
          </div>

          {/* MIDDLE SCREEN CRACKED STONE HORIZON RIDGE & CENTER RUNE CLASH SEAL */}
          <div
            data-testid="arena-center-divider"
            aria-hidden="true"
            className="relative w-full max-w-[1140px] h-6 sm:h-7 flex items-center justify-center pointer-events-none select-none"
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
            className="flex items-center justify-center gap-1 sm:gap-1.5 md:gap-2"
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
                  currentHealth={unit.currentHealth}
                  maxHealth={unit.maxHealth}
                  attackOverride={unit.attack}
                  isCommander={unit.isCommander}
                  isSelected={selectedAttackerSlot === idx}
                  isSpent={unit.hasAttacked}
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
                  ref={(el) => {
                    playerSlotRefs.current[idx] = el;
                  }}
                >
                  <EmptyBoardSlot
                    slotNumber={idx + 1}
                    side="player"
                    isCenterHeroSlot={idx === 4}
                    canSummonHere={canSummon}
                    onClick={() => handleSummonToSlot(idx)}
                    onDropCard={(e) => handleDropOnSlot(idx, e)}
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
            <span className="px-2 py-0.5 rounded bg-[#151210]/90 border border-[#7b7585]/80 text-[#cfc6d8]">
              GY {grid.playerGraveyard.length}
            </span>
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
          <DeckPileWidget side="player" count={grid.playerDeck.length} />
        </div>

        {/* Bottom-Center: Symmetrical Fanned Player Hand */}
        <div
          data-testid="player-hand"
          className="w-full md:w-auto flex-1 flex items-end justify-center pb-0.5 min-w-0 overflow-x-auto md:overflow-visible no-scrollbar px-1 md:px-0"
          aria-label={`Player Hand (${grid.playerHand.length} cards)`}
        >
          {grid.playerHand.map((card, idx) => {
            const mid = (grid.playerHand.length - 1) / 2;
            const deg = (idx - mid) * 3.4;
            const lift = Math.abs(idx - mid) * 3.5;
            const hKey = `hand-${card.id}-${idx}`;
            const canDragCard =
              phase === 'player' &&
              grid.summonsRemaining > 0 &&
              !isPaused &&
              !resultSnapshot;

            return (
              <div
                key={hKey}
                className={`${idx > 0 ? '-ml-2.5 sm:-ml-2' : ''} hover:z-30 transition-transform duration-150 shrink-0`}
                style={{
                  transform: `translateY(${lift}px) rotate(${deg}deg)`,
                }}
              >
                <BattleCardTile
                  card={card}
                  cachedArtMap={cachedArtMap}
                  variant="hand"
                  isSelected={selectedHandIdx === idx}
                  effectOpen={Boolean(effectOpenKeys[hKey])}
                  draggable={canDragCard}
                  onDragStart={(e) => {
                    closeHoverImmediately();
                    setSelectedAttackerSlot(null);
                    setDraggingHandIdx(idx);
                    setSelectedHandIdx(idx);
                    e.dataTransfer.setData('text/plain', String(idx));
                    e.dataTransfer.effectAllowed = 'move';
                    setCombatLog(`Drop ${card.name} onto any open Slot (1–9)!`);
                  }}
                  onDragEnd={() => {
                    setDraggingHandIdx(null);
                  }}
                  onMouseDown={closeHoverImmediately}
                  onToggleEffect={() => toggleEffectKey(hKey)}
                  onClick={() => handleHandCardClick(idx)}
                  onDoubleClick={() => handleHandCardDoubleClick(idx)}
                  onHoverStart={(el) =>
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
                    )
                  }
                  onHoverEnd={scheduleHoverClose}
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
          <GraveyardPileWidget side="player" count={grid.playerGraveyard.length} />
        </div>
      </footer>

      {/* IN-PLACE 3D ZOOMED HOVER CARD PREVIEW (Dwells 135ms, scales smoothly to viewport, never blocks summoning) */}
      {hoverPreview && zoomPos && phase === 'player' && !isPaused && !resultSnapshot && (
        <div
          data-testid="hover-card-preview"
          onMouseEnter={() => {
            if (hoverCloseTimerRef.current !== null) {
              clearTimeout(hoverCloseTimerRef.current);
              hoverCloseTimerRef.current = null;
            }
          }}
          onMouseLeave={closeHoverImmediately}
          onClick={handleZoomCardBodyClick}
          style={{
            left: `${zoomPos.left}px`,
            top: `${zoomPos.top}px`,
            transform: `scale(${zoomPos.zoomScale})`,
            transformOrigin: 'top left',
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
    </div>
  );
};
