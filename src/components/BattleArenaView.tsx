import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  Swords,
  Volume2,
  VolumeX,
  AudioLines,
  Trophy,
  Skull,
  Home,
} from 'lucide-react';
import type {
  BattleStatsSnapshot,
  CardData,
  CombatTriggerCallout,
  CombatantState,
  GameSettings,
} from '../types/game';
import { POWER_SOCKETS } from '../data/powerSockets';
import {
  applyTurnStartStatusTicks,
  buildEnemyEncounterSquad,
  chooseEnemyAction,
  createCombatant,
  resolveBasicStrike,
  resolveSocketAbility,
  tickSocketCooldowns,
} from '../game/cardLogic';
import { GameCard } from './GameCard';
import { FantasyArt } from './FantasyArt';
import { BattleVfxCanvas, type BattleVfxHandle } from './BattleVfxCanvas';
import { BUNDLED_ART_URLS } from '../data/artRegistry';
import { soundEngine } from '../audio/soundEngine';

interface BattleArenaViewProps {
  allCards: CardData[];
  chosenHeroIds: string[];
  cachedArtMap: Record<string, string>;
  settings: GameSettings;
  onToggleMute: () => void;
  onToggleAmbient: () => void;
  onExitToMenu: () => void;
  onGameStateChange: (state: 'playing' | 'paused' | 'gameover') => void;
}

export const BattleArenaView: React.FC<BattleArenaViewProps> = ({
  allCards,
  chosenHeroIds,
  cachedArtMap,
  settings,
  onToggleMute,
  onToggleAmbient,
  onExitToMenu,
  onGameStateChange,
}) => {
  const initEncounter = useCallback(() => {
    const heroCards = chosenHeroIds
      .map((id) => allCards.find((c) => c.id === id))
      .filter((c): c is CardData => Boolean(c));
    const finalHeroes = heroCards.length > 0 ? heroCards : [allCards[0]];
    const enemyCards = buildEnemyEncounterSquad(
      allCards,
      finalHeroes.map((h) => h.id)
    );
    return {
      heroes: finalHeroes.map(createCombatant),
      enemies: enemyCards.map(createCombatant),
    };
  }, [allCards, chosenHeroIds]);

  const initial = initEncounter();

  const [heroes, setHeroes] = useState<CombatantState[]>(initial.heroes);
  const [activeHeroIdx, setActiveHeroIdx] = useState(0);
  const [enemies, setEnemies] = useState<CombatantState[]>(initial.enemies);
  const [activeEnemyIdx, setActiveEnemyIdx] = useState(0);

  const [turnNumber, setTurnNumber] = useState(1);
  const [phase, setPhase] = useState<'player' | 'resolving' | 'enemy'>('player');
  const [isPaused, setIsPaused] = useState(false);
  const [resultSnapshot, setResultSnapshot] = useState<BattleStatsSnapshot | null>(null);

  const [playerAnim, setPlayerAnim] = useState<'idle' | 'hit' | 'lunge-right'>('idle');
  const [enemyAnim, setEnemyAnim] = useState<'idle' | 'hit' | 'lunge-left'>('idle');
  const [playerEntranceKey, setPlayerEntranceKey] = useState(1);
  const [enemyEntranceKey, setEnemyEntranceKey] = useState(1);
  const [playerChargingSocket, setPlayerChargingSocket] = useState<number | null>(null);
  const [enemyChargingSocket, setEnemyChargingSocket] = useState<number | null>(null);
  const [arenaShake, setArenaShake] = useState(false);
  const [callout, setCallout] = useState<CombatTriggerCallout | null>(null);

  const [totalDamageDealt, setTotalDamageDealt] = useState(0);
  const [abilitiesTriggered, setAbilitiesTriggered] = useState(0);

  const vfxRef = useRef<BattleVfxHandle | null>(null);
  const playerCardRef = useRef<HTMLDivElement | null>(null);
  const enemyCardRef = useRef<HTMLDivElement | null>(null);
  const playerSocketRefs = useRef<(HTMLElement | null)[]>([]);
  const enemySocketRefs = useRef<(HTMLElement | null)[]>([]);
  const timeoutsRef = useRef<number[]>([]);

  const scheduleTimeout = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timeoutsRef.current.push(id);
    return id;
  };

  useEffect(() => {
    return () => {
      timeoutsRef.current.forEach((id) => clearTimeout(id));
      timeoutsRef.current = [];
    };
  }, []);

  // Sync game state to body attribute for accessibility/testability
  useEffect(() => {
    if (resultSnapshot) {
      onGameStateChange('gameover');
    } else if (isPaused) {
      onGameStateChange('paused');
    } else {
      onGameStateChange('playing');
    }
  }, [isPaused, resultSnapshot, onGameStateChange]);

  // Escape / P pause hotkey
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (resultSnapshot) return;
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setIsPaused((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [resultSnapshot]);

  // Entrance slam shockwave when hero enters
  useEffect(() => {
    const id = window.setTimeout(() => {
      const rect = playerCardRef.current?.getBoundingClientRect();
      if (rect) {
        vfxRef.current?.spawnShockwave(rect.left + rect.width * 0.5, rect.bottom - 18, '#f59e0b');
        soundEngine.playCardSlam();
      }
    }, 180);
    return () => clearTimeout(id);
  }, [playerEntranceKey]);

  // Entrance slam shockwave when enemy enters
  useEffect(() => {
    const id = window.setTimeout(() => {
      const rect = enemyCardRef.current?.getBoundingClientRect();
      if (rect) {
        vfxRef.current?.spawnShockwave(rect.left + rect.width * 0.5, rect.bottom - 18, '#a855f7');
      }
    }, 220);
    return () => clearTimeout(id);
  }, [enemyEntranceKey]);

  const activeHero = heroes[activeHeroIdx];
  const activeEnemy = enemies[activeEnemyIdx];

  const getElementCenter = (el: HTMLElement | null, fallbackX: number, fallbackY: number) => {
    if (!el) return { x: fallbackX, y: fallbackY };
    const rect = el.getBoundingClientRect();
    return {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
    };
  };

  const resetBattle = () => {
    timeoutsRef.current.forEach((id) => clearTimeout(id));
    timeoutsRef.current = [];
    const fresh = initEncounter();
    setHeroes(fresh.heroes);
    setEnemies(fresh.enemies);
    setActiveHeroIdx(0);
    setActiveEnemyIdx(0);
    setTurnNumber(1);
    setPhase('player');
    setIsPaused(false);
    setResultSnapshot(null);
    setCallout(null);
    setTotalDamageDealt(0);
    setAbilitiesTriggered(0);
    setPlayerAnim('idle');
    setEnemyAnim('idle');
    setPlayerChargingSocket(null);
    setEnemyChargingSocket(null);
    setPlayerEntranceKey((k) => k + 1);
    setEnemyEntranceKey((k) => k + 1);
  };

  const triggerEnemyTurn = (
    latestHeroes: CombatantState[],
    latestHeroIdx: number,
    latestEnemies: CombatantState[],
    latestEnemyIdx: number,
    currentTurn: number,
    dmgAcc: number,
    abilAcc: number
  ) => {
    setPhase('enemy');

    scheduleTimeout(() => {
      const rawEnemy = latestEnemies[latestEnemyIdx];
      const currentHero = latestHeroes[latestHeroIdx];
      if (!rawEnemy || !currentHero || rawEnemy.currentHealth <= 0) {
        setPhase('player');
        return;
      }

      // Tick enemy cooldowns & status effects at start of enemy turn
      const cdTickedEnemy = tickSocketCooldowns(rawEnemy);
      const enemyTick = applyTurnStartStatusTicks(cdTickedEnemy);
      const tickedEnemy = enemyTick.updated;

      if (enemyTick.tickDamage > 0) {
        const rect = enemyCardRef.current?.getBoundingClientRect();
        const tx = rect ? rect.left + rect.width * 0.5 : window.innerWidth * 0.72;
        const ty = rect ? rect.top - 12 : window.innerHeight * 0.25;
        vfxRef.current?.spawnFloatingText(tx, ty, `-${enemyTick.tickDamage}`, '#fb923c');
      }

      if (tickedEnemy.currentHealth <= 0) {
        const updatedEnemiesAfterTick = latestEnemies.map((e, idx) =>
          idx === latestEnemyIdx ? tickedEnemy : e
        );
        setEnemies(updatedEnemiesAfterTick);

        const nextAliveEnemyIdx = updatedEnemiesAfterTick.findIndex((e) => e.currentHealth > 0);
        if (nextAliveEnemyIdx === -1) {
          soundEngine.playVictory();
          setResultSnapshot({
            turns: currentTurn,
            totalDamageDealt: dmgAcc + enemyTick.tickDamage,
            abilitiesTriggered: abilAcc,
            enemiesDefeated: updatedEnemiesAfterTick.length,
            totalEnemies: updatedEnemiesAfterTick.length,
            heroesRemaining: latestHeroes.filter((h) => h.currentHealth > 0).length,
            victory: true,
          });
          return;
        }
        setActiveEnemyIdx(nextAliveEnemyIdx);
        setEnemyEntranceKey((k) => k + 1);
        setTurnNumber((t) => t + 1);
        setPhase('player');
        return;
      }

      const action = chooseEnemyAction(tickedEnemy, currentHero);
      const enemyEchoCount = Math.max(1, latestEnemies.length - 1);
      const res =
        action.type === 'socket'
          ? resolveSocketAbility(tickedEnemy, currentHero, action.socketIndex, {
              allyEchoCount: enemyEchoCount,
            })
          : resolveBasicStrike(tickedEnemy, currentHero);

      const socketDef =
        action.type === 'socket'
          ? POWER_SOCKETS[tickedEnemy.card.sockets[action.socketIndex]]
          : null;

      const fromEl =
        action.type === 'socket'
          ? enemySocketRefs.current[action.socketIndex] || enemyCardRef.current
          : enemyCardRef.current;
      const fromPos = getElementCenter(fromEl, window.innerWidth * 0.62, window.innerHeight * 0.44);
      const toPos = getElementCenter(playerCardRef.current, window.innerWidth * 0.3, window.innerHeight * 0.46);

      // Step 1: 0.25s Anticipation Charge-Up
      if (action.type === 'socket') {
        setEnemyChargingSocket(action.socketIndex);
        soundEngine.playSkillCharge(socketDef?.vfxType || 'dark');
        vfxRef.current?.triggerChargeUp({
          x: fromPos.x,
          y: fromPos.y,
          color: socketDef?.beamColor || '#a855f7',
          secondary: socketDef?.beamSecondary || '#f3e8ff',
        });
      }

      scheduleTimeout(() => {
        setEnemyChargingSocket(null);
        // Step 2: Launch Projectile / Beam
        soundEngine.playAbility(socketDef?.vfxType || 'slash', res.isCrit);
        setEnemyAnim('lunge-left');

        vfxRef.current?.triggerBeam({
          fromX: fromPos.x,
          fromY: fromPos.y,
          toX: toPos.x,
          toY: toPos.y,
          beamColor: socketDef?.beamColor || '#a855f7',
          beamSecondary: socketDef?.beamSecondary || '#f3e8ff',
          vfxType: socketDef?.vfxType || 'slash',
          damageText: res.isCrit ? `CRIT -${res.finalDamage}!` : `-${res.finalDamage}`,
          healText: res.healAmount > 0 ? `+${res.healAmount}` : undefined,
          shieldText: res.armorGained > 0 ? `SHIELD +${res.armorGained}` : undefined,
          reflectText:
            res.reflectedDamage > 0 ? `REFLECT -${res.reflectedDamage}` : undefined,
          isCrit: res.isCrit,
          spawnSkulls:
            socketDef?.vfxType === 'skull' ||
            socketDef?.vfxType === 'dark' ||
            socketDef?.vfxType === 'flame',
        });

        setCallout({
          id: Date.now(),
          side: 'enemy',
          abilityName: res.abilityName,
          damage: res.finalDamage,
          heal: res.healAmount,
          armor: res.armorGained,
          reflectedDamage: res.reflectedDamage,
          bonusStrikeDamage: res.bonusStrikeDamage,
          statusText: res.statusLabel,
          isCrit: res.isCrit,
        });

        // Step 3: Impact + Screen Shake + Hit Flash
        scheduleTimeout(() => {
          setEnemyAnim('idle');
          setPlayerAnim('hit');
          setArenaShake(true);
          scheduleTimeout(() => setArenaShake(false), 360);

          // Tick down player cooldowns ready for upcoming player turn
          const readyHero = tickSocketCooldowns(res.updatedDefender);
          const nextEnemies = latestEnemies.map((e, idx) =>
            idx === latestEnemyIdx ? res.updatedAttacker : e
          );
          const nextHeroes = latestHeroes.map((h, idx) =>
            idx === latestHeroIdx ? readyHero : h
          );
          setEnemies(nextEnemies);
          setHeroes(nextHeroes);

          // Step 4: Aftermath & Hero Swap / Game Over Check
          scheduleTimeout(() => {
            setPlayerAnim('idle');

            if (res.updatedAttacker.currentHealth <= 0) {
              const nextEnemyIdx = nextEnemies.findIndex((e) => e.currentHealth > 0);
              if (nextEnemyIdx === -1) {
                soundEngine.playVictory();
                setResultSnapshot({
                  turns: currentTurn,
                  totalDamageDealt: dmgAcc + res.reflectedDamage,
                  abilitiesTriggered: abilAcc,
                  enemiesDefeated: nextEnemies.length,
                  totalEnemies: nextEnemies.length,
                  heroesRemaining: nextHeroes.filter((h) => h.currentHealth > 0).length,
                  victory: true,
                });
                return;
              }
              setActiveEnemyIdx(nextEnemyIdx);
              setEnemyEntranceKey((k) => k + 1);
            }

            if (readyHero.currentHealth <= 0) {
              const nextAliveHeroIdx = nextHeroes.findIndex((h) => h.currentHealth > 0);
              if (nextAliveHeroIdx === -1) {
                soundEngine.playDefeat();
                setResultSnapshot({
                  turns: currentTurn,
                  totalDamageDealt: dmgAcc,
                  abilitiesTriggered: abilAcc,
                  enemiesDefeated: nextEnemies.filter((e) => e.currentHealth <= 0).length,
                  totalEnemies: nextEnemies.length,
                  heroesRemaining: 0,
                  victory: false,
                });
                return;
              }
              setActiveHeroIdx(nextAliveHeroIdx);
              setPlayerEntranceKey((k) => k + 1);
            }

            setTurnNumber((t) => t + 1);
            setPhase('player');
          }, 420);
        }, 380);
      }, action.type === 'socket' ? 250 : 40);
    }, 520);
  };

  const executePlayerAction = (mode: { type: 'socket'; index: number } | { type: 'strike' }) => {
    if (phase !== 'player' || isPaused || resultSnapshot || !activeHero || !activeEnemy) {
      return;
    }

    setPhase('resolving');

    // Status tick on player at start of player action
    const playerTick = applyTurnStartStatusTicks(activeHero);
    const tickedHero = playerTick.updated;
    if (playerTick.tickDamage > 0) {
      const pPos = getElementCenter(playerCardRef.current, window.innerWidth * 0.28, window.innerHeight * 0.45);
      vfxRef.current?.spawnFloatingText(pPos.x, pPos.y - 40, `-${playerTick.tickDamage}`, '#fb923c');
    }

    if (tickedHero.currentHealth <= 0) {
      const updatedHeroes = heroes.map((h, idx) =>
        idx === activeHeroIdx ? tickedHero : h
      );
      setHeroes(updatedHeroes);
      const nextAlive = updatedHeroes.findIndex((h) => h.currentHealth > 0);
      if (nextAlive === -1) {
        soundEngine.playDefeat();
        setResultSnapshot({
          turns: turnNumber,
          totalDamageDealt,
          abilitiesTriggered,
          enemiesDefeated: enemies.filter((e) => e.currentHealth <= 0).length,
          totalEnemies: enemies.length,
          heroesRemaining: 0,
          victory: false,
        });
        return;
      }
      setActiveHeroIdx(nextAlive);
      setPlayerEntranceKey((k) => k + 1);
      setPhase('player');
      return;
    }

    const allyEchoCount = Math.max(1, heroes.length - 1);
    const res =
      mode.type === 'socket'
        ? resolveSocketAbility(tickedHero, activeEnemy, mode.index, { allyEchoCount })
        : resolveBasicStrike(tickedHero, activeEnemy);

    const socketDef =
      mode.type === 'socket'
        ? POWER_SOCKETS[tickedHero.card.sockets[mode.index]]
        : null;

    const fromEl =
      mode.type === 'socket'
        ? playerSocketRefs.current[mode.index] || playerCardRef.current
        : playerCardRef.current;
    const fromPos = getElementCenter(fromEl, window.innerWidth * 0.38, window.innerHeight * 0.42);
    const toPos = getElementCenter(enemyCardRef.current, window.innerWidth * 0.68, window.innerHeight * 0.46);

    // Step 1: 0.25s Anticipation Charge-Up
    if (mode.type === 'socket') {
      setPlayerChargingSocket(mode.index);
      soundEngine.playSkillCharge(socketDef?.vfxType || 'flame');
      vfxRef.current?.triggerChargeUp({
        x: fromPos.x,
        y: fromPos.y,
        color: socketDef?.beamColor || '#f59e0b',
        secondary: socketDef?.beamSecondary || '#fef08a',
      });
    }

    const nextTotalDmg = totalDamageDealt + res.finalDamage;
    const nextAbilitiesCount = abilitiesTriggered + (mode.type === 'socket' ? 1 : 0);
    setTotalDamageDealt(nextTotalDmg);
    setAbilitiesTriggered(nextAbilitiesCount);

    scheduleTimeout(() => {
      setPlayerChargingSocket(null);
      // Step 2: Dynamic Projectile / Beam
      soundEngine.playAbility(socketDef?.vfxType || 'slash', res.isCrit);
      setPlayerAnim('lunge-right');

      vfxRef.current?.triggerBeam({
        fromX: fromPos.x,
        fromY: fromPos.y,
        toX: toPos.x,
        toY: toPos.y,
        beamColor: socketDef?.beamColor || '#f59e0b',
        beamSecondary: socketDef?.beamSecondary || '#fef08a',
        vfxType: socketDef?.vfxType || 'slash',
        damageText: res.isCrit ? `CRIT -${res.finalDamage}!` : `-${res.finalDamage}`,
        healText: res.healAmount > 0 ? `+${res.healAmount}` : undefined,
        shieldText: res.armorGained > 0 ? `SHIELD +${res.armorGained}` : undefined,
        reflectText:
          res.reflectedDamage > 0 ? `REFLECT -${res.reflectedDamage}` : undefined,
        isCrit: res.isCrit,
        spawnSkulls:
          socketDef?.vfxType === 'flame' ||
          socketDef?.vfxType === 'skull' ||
          socketDef?.vfxType === 'dark' ||
          socketDef?.vfxType === 'void',
      });

      setCallout({
        id: Date.now(),
        side: 'player',
        abilityName: res.abilityName,
        damage: res.finalDamage,
        heal: res.healAmount,
        armor: res.armorGained,
        reflectedDamage: res.reflectedDamage,
        bonusStrikeDamage: res.bonusStrikeDamage,
        statusText: res.statusLabel,
        isCrit: res.isCrit,
      });

      // Step 3: Impact + Screen Shake + Hit Flash
      scheduleTimeout(() => {
        setPlayerAnim('idle');
        setEnemyAnim('hit');
        setArenaShake(true);
        scheduleTimeout(() => setArenaShake(false), 360);

        const nextHeroes = heroes.map((h, idx) =>
          idx === activeHeroIdx ? res.updatedAttacker : h
        );
        const nextEnemies = enemies.map((e, idx) =>
          idx === activeEnemyIdx ? res.updatedDefender : e
        );
        setHeroes(nextHeroes);
        setEnemies(nextEnemies);

        // Step 4: Aftermath
        scheduleTimeout(() => {
          setEnemyAnim('idle');

          if (res.updatedDefender.currentHealth <= 0) {
            const nextEnemyIdx = nextEnemies.findIndex((e) => e.currentHealth > 0);
            if (nextEnemyIdx === -1) {
              soundEngine.playVictory();
              setResultSnapshot({
                turns: turnNumber,
                totalDamageDealt: nextTotalDmg,
                abilitiesTriggered: nextAbilitiesCount,
                enemiesDefeated: nextEnemies.length,
                totalEnemies: nextEnemies.length,
                heroesRemaining: nextHeroes.filter((h) => h.currentHealth > 0).length,
                victory: true,
              });
              return;
            }

            setActiveEnemyIdx(nextEnemyIdx);
            setEnemyEntranceKey((k) => k + 1);
            setTurnNumber((t) => t + 1);
            setPhase('player');
            return;
          }

          triggerEnemyTurn(
            nextHeroes,
            activeHeroIdx,
            nextEnemies,
            activeEnemyIdx,
            turnNumber,
            nextTotalDmg,
            nextAbilitiesCount
          );
        }, 420);
      }, 380);
    }, mode.type === 'socket' ? 250 : 40);
  };

  const handleSwitchHero = (idx: number) => {
    if (phase !== 'player' || isPaused || resultSnapshot) return;
    if (idx === activeHeroIdx || heroes[idx]?.currentHealth <= 0) return;
    soundEngine.playClick();
    setActiveHeroIdx(idx);
    setPlayerEntranceKey((k) => k + 1);
    setCallout({
      id: Date.now(),
      side: 'player',
      abilityName: `${heroes[idx].card.name} DEPLOYED!`,
      damage: 0,
      statusText: 'ACTIVE HERO SWITCHED',
    });
  };

  const aliveHeroesCount = heroes.filter((h) => h.currentHealth > 0).length;
  const remainingEnemiesCount = enemies.filter((e) => e.currentHealth > 0).length;
  const arenaBgSrc = cachedArtMap['bg-arena'] || BUNDLED_ART_URLS.arenaBg;

  return (
    <div
      className={`relative min-h-[100dvh] w-full overflow-x-hidden overflow-y-auto lg:overflow-hidden flex flex-col justify-between bg-[#0c0e13] ${
        arenaShake ? 'animate-arena-shake' : ''
      }`}
    >
      {/* Painted Dark Fantasy Underground Cavern Arena Backdrop */}
      <img
        src={arenaBgSrc}
        alt="Underground Cavern Battlefield"
        referrerPolicy="no-referrer"
        className="pointer-events-none fixed inset-0 w-full h-full object-cover"
      />
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(8,10,14,0.22) 0%, rgba(7,8,11,0.72) 100%)',
        }}
      />

      {/* Full-Screen 60FPS Additive Canvas VFX Overlay */}
      <BattleVfxCanvas ref={vfxRef} />

      {/* Top HUD Bar */}
      <header className="relative z-30 pt-2.5 sm:pt-4 px-3 sm:px-6 flex items-center justify-between gap-2 shrink-0">
        <div className="hidden md:flex items-center gap-3 text-xs font-display font-bold tracking-wider text-[#cfc1a8]">
          <span>FOES LEFT: {remainingEnemiesCount}/{enemies.length}</span>
        </div>

        <div className="mx-auto px-4 sm:px-10 py-1.5 sm:py-2 rounded-lg bg-gradient-to-b from-[#3b2f24] to-[#1e1813] border-2 border-[#b78c4f] shadow-[0_6px_22px_rgba(0,0,0,0.85)]">
          <div
            data-testid="turn-banner"
            className="font-display text-sm sm:text-lg lg:text-xl font-extrabold tracking-[0.12em] sm:tracking-[0.14em] text-[#f7d894] whitespace-nowrap"
          >
            {phase === 'enemy' ? `ENEMY TURN ${turnNumber}` : `TURN ${turnNumber} START`}
          </div>
        </div>

        {/* Top-Right Utility Buttons: Ambient Toggle + Mute + Pause */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              soundEngine.playClick();
              onToggleAmbient();
            }}
            aria-label={settings.ambientEnabled ? 'Disable Ambient Audio' : 'Enable Ambient Audio'}
            title={settings.ambientEnabled ? 'Ambient Soundscape: ON' : 'Ambient Soundscape: OFF'}
            className={`btn-bronze-stone w-9 h-9 rounded-md flex items-center justify-center cursor-pointer ${
              settings.ambientEnabled ? 'ring-1 ring-amber-400/50' : 'opacity-65'
            }`}
          >
            <AudioLines
              className={`w-4 h-4 ${
                settings.ambientEnabled ? 'text-amber-300' : 'text-[#8e8270]'
              }`}
            />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={settings.soundVolume === 0 ? 'Unmute Sound' : 'Mute Sound'}
            title={settings.soundVolume === 0 ? 'Unmute Sound' : 'Mute Sound'}
            className="btn-bronze-stone w-9 h-9 rounded-md flex items-center justify-center cursor-pointer"
          >
            {settings.soundVolume === 0 ? (
              <VolumeX className="w-4 h-4 text-rose-300" />
            ) : (
              <Volume2 className="w-4 h-4 text-amber-200" />
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              soundEngine.playModalOpen();
              setIsPaused(true);
            }}
            aria-label="Pause Battle"
            title="Pause Battle (Esc / P)"
            className="btn-bronze-stone w-9 h-9 rounded-md flex items-center justify-center cursor-pointer"
          >
            <Pause className="w-4 h-4 text-amber-200" />
          </button>
        </div>
      </header>

      {/* Center Battlefield */}
      <main className="relative z-20 flex-1 flex flex-col items-center justify-center px-3 sm:px-4 py-1 sm:py-3">
        <div className="w-full max-w-[1160px] flex flex-col lg:flex-row items-center justify-center gap-2.5 sm:gap-5 lg:gap-12">
          {/* LEFT: Player Active Hero Card */}
          {activeHero && (
            <div className="relative flex flex-col items-center">
              <GameCard
                card={activeHero.card}
                cachedArtMap={cachedArtMap}
                currentHealth={activeHero.currentHealth}
                maxHealth={activeHero.maxHealth}
                statuses={activeHero.statuses}
                usedSocketIndices={activeHero.usedSocketIndices}
                socketCooldowns={activeHero.socketCooldowns}
                chargingSocketIndex={playerChargingSocket}
                socketLayout="right"
                interactiveSockets
                showSocketTooltips={phase === 'player' && !isPaused && !resultSnapshot}
                socketsDisabled={phase !== 'player' || isPaused || Boolean(resultSnapshot)}
                onSocketClick={(idx) => executePlayerAction({ type: 'socket', index: idx })}
                socketRefs={playerSocketRefs}
                cardRef={playerCardRef}
                animState={playerAnim}
                entranceKey={`hero-${activeHero.card.id}-${playerEntranceKey}`}
                idleBreathe={phase === 'player' && playerAnim === 'idle'}
                isActiveTurn={phase === 'player'}
              />
            </div>
          )}

          {/* CENTER CLASH COLUMN */}
          <div className="flex flex-col items-center gap-3 min-w-[215px] z-30">
            <button
              type="button"
              disabled={phase !== 'player' || isPaused || Boolean(resultSnapshot)}
              onClick={() => executePlayerAction({ type: 'strike' })}
              className="btn-bronze-orange px-6 py-2.5 rounded-lg flex items-center gap-2 font-display text-sm font-bold tracking-wider text-white disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              <Swords className="w-4 h-4" />
              Basic Strike
            </button>

            <span className="text-[11px] text-[#cbbd9f] text-center max-w-[220px]">
              {phase === 'player'
                ? 'Hover a Power Circle to inspect · Click to unleash'
                : 'Resolving arcane combat...'}
            </span>

            {callout && (
              <div
                data-testid="ability-callout"
                className="mt-1 px-4 py-2.5 rounded-lg bg-[#140e12]/92 border border-amber-400/75 text-center shadow-[0_8px_24px_rgba(0,0,0,0.85)]"
              >
                <div className="text-[10px] font-display font-bold tracking-widest text-amber-300">
                  ABILITY TRIGGERED:
                </div>
                <div className="font-display text-sm font-extrabold text-white">
                  {callout.abilityName}
                </div>
                {callout.damage > 0 && (
                  <div
                    className={`font-mono-nums text-xs font-bold ${
                      callout.isCrit ? 'text-amber-300' : 'text-rose-400'
                    }`}
                  >
                    {callout.isCrit ? `CRIT -${callout.damage} DAMAGE!` : `-${callout.damage} DAMAGE`}
                  </div>
                )}
                {callout.heal ? (
                  <div className="font-mono-nums text-xs font-bold text-emerald-400">
                    +{callout.heal} HEALTH
                  </div>
                ) : null}
                {callout.reflectedDamage ? (
                  <div className="font-mono-nums text-xs font-bold text-sky-300">
                    -{callout.reflectedDamage} REFLECTED
                  </div>
                ) : null}
                {callout.statusText && (
                  <div className="text-[11px] font-bold text-emerald-300">
                    {callout.statusText}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT: Enemy Card */}
          {activeEnemy && (
            <div className="relative flex flex-col items-center">
              <GameCard
                card={activeEnemy.card}
                cachedArtMap={cachedArtMap}
                currentHealth={activeEnemy.currentHealth}
                maxHealth={activeEnemy.maxHealth}
                statuses={activeEnemy.statuses}
                usedSocketIndices={activeEnemy.usedSocketIndices}
                socketCooldowns={activeEnemy.socketCooldowns}
                chargingSocketIndex={enemyChargingSocket}
                socketLayout="left"
                interactiveSockets={false}
                showSocketTooltips={phase === 'player' && !isPaused && !resultSnapshot}
                socketRefs={enemySocketRefs}
                cardRef={enemyCardRef}
                animState={enemyAnim}
                entranceKey={`enemy-${activeEnemy.card.id}-${enemyEntranceKey}`}
                idleBreathe={phase === 'enemy' && enemyAnim === 'idle'}
                isActiveTurn={phase === 'enemy'}
              />
            </div>
          )}
        </div>
      </main>

      {/* Bottom Dock: CHOSEN HEROES (1 OF 3) */}
      <footer className="relative z-30 pb-3 sm:pb-4 px-3 sm:px-4 flex justify-center shrink-0">
        <div className="fantasy-panel rounded-xl px-4 sm:px-5 py-2.5 sm:py-3 flex flex-col items-center gap-2">
          <div className="font-display text-[11px] sm:text-xs font-bold tracking-[0.14em] text-[#f3cf88]">
            CHOSEN HEROES ({aliveHeroesCount} OF {heroes.length})
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {[0, 1, 2].map((slotIdx) => {
              const h = heroes[slotIdx];
              const isActive = slotIdx === activeHeroIdx;
              const isDead = h && h.currentHealth <= 0;
              return (
                <button
                  key={slotIdx}
                  type="button"
                  disabled={!h || isDead || phase !== 'player' || isActive}
                  onClick={() => handleSwitchHero(slotIdx)}
                  aria-label={
                    h
                      ? `${h.card.name} (${isActive ? 'Active' : isDead ? 'Defeated' : 'Switch In'})`
                      : `Empty Hero Slot ${slotIdx + 1}`
                  }
                  className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-lg overflow-hidden border-2 transition-all ${
                    isActive
                      ? 'border-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.6)] scale-105'
                      : h && !isDead
                      ? 'border-[#6d5639] hover:border-amber-400 cursor-pointer opacity-85 hover:opacity-100'
                      : 'border-[#3a2f24] bg-[#14110f] opacity-55 cursor-default'
                  }`}
                >
                  {h ? (
                    <>
                      <FantasyArt
                        artKey={h.card.artKey}
                        customArtUrl={h.card.customArtUrl}
                        cachedArtMap={cachedArtMap}
                        alt={h.card.name}
                        className={isDead ? 'grayscale opacity-40' : ''}
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-black/80 px-1 py-0.5 text-[8.5px] sm:text-[9px] font-mono-nums font-bold text-center text-[#f3ead8] truncate">
                        {isDead ? 'KO' : isActive ? 'ACTIVE' : `HP ${h.currentHealth}`}
                      </div>
                    </>
                  ) : (
                    <div className="w-full h-full flex items-center justify-center font-display text-[10px] sm:text-[11px] font-bold text-[#8a7d6a]">
                      HERO {slotIdx + 1}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </footer>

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
                  resetBattle();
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

      {/* VICTORY / GAME OVER MODAL */}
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
                <div className="text-[10px] font-display text-[#b8aa93]">ABILITIES USED</div>
                <div className="font-mono-nums text-xl font-bold text-sky-300">
                  {resultSnapshot.abilitiesTriggered}
                </div>
              </div>
              <div className="fantasy-inset rounded-lg p-3">
                <div className="text-[10px] font-display text-[#b8aa93]">FOES DEFEATED</div>
                <div className="font-mono-nums text-xl font-bold text-emerald-300">
                  {resultSnapshot.enemiesDefeated}/{resultSnapshot.totalEnemies}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                type="button"
                data-start="true"
                onClick={() => {
                  soundEngine.playClick();
                  resetBattle();
                }}
                className="flex-1 btn-bronze-orange py-3 rounded-lg font-display text-sm font-bold tracking-wider text-white cursor-pointer"
              >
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
