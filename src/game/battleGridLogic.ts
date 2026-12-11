import { clampNumber, getElementalMultiplier } from './cardLogic';
import { resolveBattleModeActionVisual } from './attackVisuals';
import type { BattleBoardUnit, CardData, EffectModeId } from '../types/game';

export const GRID_SLOT_COUNT = 9;
export const CENTER_SLOT_INDEX = 4; // Slot 5 of 1..9
export const MAX_HAND_SIZE = 6;
export const MAX_SUMMONS_PER_TURN = 2;

export interface BattleGridState {
  turnNumber: number;
  summonsRemaining: number;
  playerBoard: (BattleBoardUnit | null)[];
  enemyBoard: (BattleBoardUnit | null)[];
  playerHand: CardData[];
  enemyHand: CardData[];
  playerDeck: CardData[];
  enemyDeck: CardData[];
  playerGraveyard: CardData[];
  enemyGraveyard: CardData[];
  totalDamageDealt: number;
  unitsSummoned: number;
  enemiesDefeated: number;
}

export interface GridCombatHitEvent {
  side: 'player' | 'enemy';
  fromSlot: number;
  toSlot: number;
  damage: number;
  heal?: number;
  selfHeal?: number;
  shieldAmount?: number;
  mode?: EffectModeId;
  label: string;
  color: string;
  secondary: string;
  ko: boolean;
}

function buildDeckPool(seedCards: CardData[], targetSize: number, priorityIds: string[] = []): CardData[] {
  const pool: CardData[] = [];
  const usedIds = new Set<string>();
  const priorityCards = priorityIds
    .map((id) => seedCards.find((c) => c.id === id))
    .filter((c): c is CardData => Boolean(c));

  for (const c of priorityCards) {
    if (!usedIds.has(c.id)) {
      usedIds.add(c.id);
      pool.push({ ...c, sockets: [...c.sockets] });
    }
  }

  for (const c of seedCards) {
    if (pool.length >= targetSize) break;
    if (!usedIds.has(c.id)) {
      usedIds.add(c.id);
      pool.push({ ...c, sockets: [...c.sockets] });
    }
  }

  let cursor = 0;
  while (pool.length < targetSize && seedCards.length > 0) {
    const src = seedCards[cursor % seedCards.length];
    pool.push({ ...src, sockets: [...src.sockets] });
    cursor++;
  }
  return pool.slice(0, targetSize);
}

export function createBoardUnit(card: CardData, uid: string, isCommander = false): BattleBoardUnit {
  const hp = clampNumber(card.health, 1, 1000);
  return {
    uid,
    card: { ...card, sockets: [...card.sockets] },
    currentHealth: hp,
    maxHealth: hp,
    attack: clampNumber(card.attack, 0, 1000),
    isCommander,
    hasAttacked: false,
  };
}

export interface BattleDeckInput {
  leadHeroId?: string | null;
  /** Expanded decklist (duplicates allowed) from the Battle Deck Builder. */
  cardIds?: string[];
}

export function createInitialBattleGridState(
  allCards: CardData[],
  chosenHeroIds: string[],
  battleDeck?: BattleDeckInput | null
): BattleGridState {
  const fallbackCard = allCards[0];
  const heroCards = chosenHeroIds
    .map((id) => allCards.find((c) => c.id === id))
    .filter((c): c is CardData => Boolean(c));

  // An equipped Battle Deck Builder deck overrides the commander + reserve pool:
  // its Lead Hero takes Slot 5 and its card list (copies included) forms the draw pool.
  const battleLeadCard = battleDeck?.leadHeroId
    ? allCards.find((c) => c.id === battleDeck.leadHeroId)
    : undefined;
  const primaryHero = battleLeadCard || heroCards[0] || fallbackCard;

  const enemyCommander =
    allCards.find((c) => c.id === 'card-abyssal-titan' && c.id !== primaryHero.id) ||
    allCards.find((c) => c.id !== primaryHero.id) ||
    fallbackCard;

  const playerBoard: (BattleBoardUnit | null)[] = Array(GRID_SLOT_COUNT).fill(null);
  const enemyBoard: (BattleBoardUnit | null)[] = Array(GRID_SLOT_COUNT).fill(null);

  // Place initial Hero & Enemy Commander in Center Slot 5 (index 4)
  playerBoard[CENTER_SLOT_INDEX] = createBoardUnit(primaryHero, 'p-cmd-0', true);
  enemyBoard[CENTER_SLOT_INDEX] = createBoardUnit(enemyCommander, 'e-cmd-0', true);

  // Build Player reserve deck -> draw 5 into hand -> rest stays in DECK.
  // Default pool is 25 cards (20 left); an equipped Battle Deck uses its own size.
  const otherPlayerPool = allCards.filter((c) => c.id !== primaryHero.id);
  const battlePoolSource = otherPlayerPool.length > 0 ? otherPlayerPool : allCards;

  const battleDeckCards = (battleDeck?.cardIds ?? [])
    .map((id) => battlePoolSource.find((c) => c.id === id))
    .filter((c): c is CardData => Boolean(c))
    .map((c) => ({ ...c, sockets: [...c.sockets] }));

  let fullPlayerPool: CardData[];
  if (battleDeckCards.length >= 6) {
    fullPlayerPool = battleDeckCards;
    // Pad tiny decks up to a playable 25-card pool by cycling the card collection
    let padCursor = 0;
    while (fullPlayerPool.length < 25 && battlePoolSource.length > 0) {
      const src = battlePoolSource[padCursor % battlePoolSource.length];
      fullPlayerPool.push({ ...src, sockets: [...src.sockets] });
      padCursor++;
    }
  } else {
    const reserveIds = heroCards.slice(1).map((c) => c.id);
    fullPlayerPool = buildDeckPool(battlePoolSource, 25, reserveIds);
  }
  const playerHand = fullPlayerPool.slice(0, 5);
  const playerDeck = fullPlayerPool.slice(5);

  // Build Enemy 29-card reserve deck -> draw 5 into hand -> 24 left in DECK
  const otherEnemyPool = allCards.filter((c) => c.id !== enemyCommander.id);
  const fullEnemyPool = buildDeckPool(
    otherEnemyPool.length > 0 ? otherEnemyPool : allCards,
    29
  );
  const enemyHand = fullEnemyPool.slice(0, 5);
  const enemyDeck = fullEnemyPool.slice(5); // 24 cards

  return {
    turnNumber: 1,
    summonsRemaining: MAX_SUMMONS_PER_TURN,
    playerBoard,
    enemyBoard,
    playerHand,
    enemyHand,
    playerDeck,
    enemyDeck,
    playerGraveyard: [],
    enemyGraveyard: [],
    totalDamageDealt: 0,
    unitsSummoned: 0,
    enemiesDefeated: 0,
  };
}

export function getElementBeamColors(element: CardData['element']): { color: string; secondary: string } {
  switch (element) {
    case 'FIRE':
      return { color: '#f97316', secondary: '#fde047' };
    case 'LIGHT':
      return { color: '#eab308', secondary: '#fef9c3' };
    case 'LIGHTNING':
      return { color: '#38bdf8', secondary: '#e0f2fe' };
    case 'POISON / DARK':
      return { color: '#22c55e', secondary: '#c084fc' };
    case 'FROST':
      return { color: '#7dd3fc', secondary: '#ffffff' };
    case 'EARTH':
      return { color: '#d97706', secondary: '#fde68a' };
    case 'DARK':
    default:
      return { color: '#a855f7', secondary: '#f3e8ff' };
  }
}

export function checkBattleGridVictory(state: BattleGridState): {
  finished: boolean;
  victory: boolean;
} {
  const playerCommanderAlive = state.playerBoard.some((u) => u?.isCommander && u.currentHealth > 0);
  const anyPlayerAlive = state.playerBoard.some((u) => u && u.currentHealth > 0);
  const enemyCommanderAlive = state.enemyBoard.some((u) => u?.isCommander && u.currentHealth > 0);
  const anyEnemyAlive = state.enemyBoard.some((u) => u && u.currentHealth > 0);

  if (!enemyCommanderAlive || !anyEnemyAlive) {
    return { finished: true, victory: true };
  }
  if (!playerCommanderAlive || !anyPlayerAlive) {
    return { finished: true, victory: false };
  }
  return { finished: false, victory: false };
}

export function summonCardToSlot(
  state: BattleGridState,
  side: 'player' | 'enemy',
  handIndex: number,
  slotIndex: number,
  uid: string,
  skipDraw: boolean = false
): {
  nextState: BattleGridState;
  summoned: boolean;
  events: GridCombatHitEvent[];
  /** Number of cards drawn by this summon (on-summon draw effect). */
  drawn: number;
  /** Intended draw count when skipDraw is true (so callers can draw sequentially). */
  intendedDraw: number;
} {
  if (slotIndex < 0 || slotIndex >= GRID_SLOT_COUNT) {
    return { nextState: state, summoned: false, events: [], drawn: 0, intendedDraw: 0 };
  }

  const hand = side === 'player' ? state.playerHand : state.enemyHand;
  const board = side === 'player' ? [...state.playerBoard] : [...state.enemyBoard];
  const enemyBoard = side === 'player' ? [...state.enemyBoard] : [...state.playerBoard];
  const enemyGraveyard =
    side === 'player' ? [...state.enemyGraveyard] : [...state.playerGraveyard];

  if (handIndex < 0 || handIndex >= hand.length) {
    return { nextState: state, summoned: false, events: [], drawn: 0, intendedDraw: 0 };
  }
  if (side === 'player' && state.summonsRemaining <= 0) {
    return { nextState: state, summoned: false, events: [], drawn: 0, intendedDraw: 0 };
  }
  if (board[slotIndex] !== null) {
    return { nextState: state, summoned: false, events: [], drawn: 0, intendedDraw: 0 };
  }

  const card = hand[handIndex];
  const nextHand = hand.filter((_, idx) => idx !== handIndex);
  const unit = createBoardUnit(card, uid, false);
  board[slotIndex] = unit;

  // On-Summon draw effect (ORACLE WYRM draws 3 cards). Respects the hand limit.
  const sourceDeck = side === 'player' ? state.playerDeck : state.enemyDeck;
  const roomInHand = Math.max(0, MAX_HAND_SIZE - nextHand.length);
  const intendedDrawCount = Math.min(
    Math.max(0, Math.floor(card.drawOnSummon ?? 0)),
    sourceDeck.length,
    roomInHand
  );
  const drawCount = skipDraw ? 0 : intendedDrawCount;
  // Sequential draws put the last drawn card first, matching drawCardForSide.
  const drawnCards = sourceDeck.slice(0, drawCount).reverse();
  const handAfterDraw = [...drawnCards, ...nextHand];
  const deckAfterDraw = sourceDeck.slice(drawCount);

  const events: GridCombatHitEvent[] = [];
  const beam = getElementBeamColors(card.element);
  let dmgAcc = 0;
  let killsAcc = 0;

  // On-Summon Tactical Effects
  if (card.element === 'LIGHT' || card.element === 'EARTH') {
    // Mend adjacent allies +110 HP
    for (const adj of [slotIndex - 1, slotIndex + 1]) {
      const ally = adj >= 0 && adj < GRID_SLOT_COUNT ? board[adj] : null;
      if (ally && ally.currentHealth > 0) {
        const healed = Math.min(110, ally.maxHealth - ally.currentHealth);
        if (healed > 0) {
          board[adj] = { ...ally, currentHealth: ally.currentHealth + healed };
          events.push({
            side,
            fromSlot: slotIndex,
            toSlot: adj,
            damage: 0,
            heal: healed,
            label: `${card.name} BLESSING`,
            color: beam.color,
            secondary: beam.secondary,
            ko: false,
          });
        }
      }
    }
  } else {
    // Dark / Fire / Lightning / Poison / Frost deal on-summon burst to opposing & adjacent enemy slots
    const candidateSlots =
      card.element === 'DARK' || card.element === 'POISON / DARK'
        ? [slotIndex - 1, slotIndex, slotIndex + 1]
        : [slotIndex];

    const onSummonDmg = card.element === 'DARK' ? 150 : 120;
    for (const targetSlot of candidateSlots) {
      if (targetSlot < 0 || targetSlot >= GRID_SLOT_COUNT) continue;
      const target = enemyBoard[targetSlot];
      if (!target || target.currentHealth <= 0) continue;

      const nextHp = Math.max(0, target.currentHealth - onSummonDmg);
      const ko = nextHp <= 0;
      dmgAcc += onSummonDmg;
      if (ko) {
        enemyBoard[targetSlot] = null;
        enemyGraveyard.push(target.card);
        if (side === 'player') killsAcc++;
      } else {
        enemyBoard[targetSlot] = { ...target, currentHealth: nextHp };
      }
      events.push({
        side,
        fromSlot: slotIndex,
        toSlot: targetSlot,
        damage: onSummonDmg,
        label: `${card.name} SUMMON SURGE`,
        color: beam.color,
        secondary: beam.secondary,
        ko,
      });
    }
  }

  const nextState: BattleGridState = {
    ...state,
    summonsRemaining:
      side === 'player' ? Math.max(0, state.summonsRemaining - 1) : state.summonsRemaining,
    playerBoard: side === 'player' ? board : enemyBoard,
    enemyBoard: side === 'player' ? enemyBoard : board,
    playerHand: side === 'player' ? handAfterDraw : state.playerHand,
    enemyHand: side === 'player' ? state.enemyHand : handAfterDraw,
    playerDeck: side === 'player' ? deckAfterDraw : state.playerDeck,
    enemyDeck: side === 'player' ? state.enemyDeck : deckAfterDraw,
    playerGraveyard: side === 'player' ? state.playerGraveyard : enemyGraveyard,
    enemyGraveyard: side === 'player' ? enemyGraveyard : state.enemyGraveyard,
    totalDamageDealt: state.totalDamageDealt + (side === 'player' ? dmgAcc : 0),
    unitsSummoned: state.unitsSummoned + (side === 'player' ? 1 : 0),
    enemiesDefeated: state.enemiesDefeated + killsAcc,
  };

  return { nextState, summoned: true, events, drawn: drawCount, intendedDraw: intendedDrawCount };
}

export function moveOrSwapBoardUnit(
  state: BattleGridState,
  side: 'player' | 'enemy',
  fromSlot: number,
  toSlot: number
): {
  nextState: BattleGridState;
  moved: boolean;
  action: 'move' | 'swap' | 'none';
} {
  if (
    fromSlot < 0 ||
    fromSlot >= GRID_SLOT_COUNT ||
    toSlot < 0 ||
    toSlot >= GRID_SLOT_COUNT ||
    fromSlot === toSlot
  ) {
    return { nextState: state, moved: false, action: 'none' };
  }

  const board = side === 'player' ? [...state.playerBoard] : [...state.enemyBoard];
  // Do not allow moving the Hero / Commander in center Slot 5 (index 4)
  if (side === 'player' && fromSlot === 4) {
    return { nextState: state, moved: false, action: 'none' };
  }
  const sourceUnit = board[fromSlot];
  if (!sourceUnit || sourceUnit.currentHealth <= 0) {
    return { nextState: state, moved: false, action: 'none' };
  }

  const targetUnit = board[toSlot];
  board[toSlot] = sourceUnit;
  board[fromSlot] = targetUnit;

  return {
    nextState: {
      ...state,
      playerBoard: side === 'player' ? board : state.playerBoard,
      enemyBoard: side === 'player' ? state.enemyBoard : board,
    },
    moved: true,
    action: targetUnit ? 'swap' : 'move',
  };
}

export function resolveBoardUnitAttack(
  state: BattleGridState,
  attackerSide: 'player' | 'enemy',
  attackerSlot: number,
  targetSlot: number,
  modeOverride?: EffectModeId
): {
  nextState: BattleGridState;
  event: GridCombatHitEvent | null;
} {
  const atkBoard = attackerSide === 'player' ? [...state.playerBoard] : [...state.enemyBoard];
  const defBoard = attackerSide === 'player' ? [...state.enemyBoard] : [...state.playerBoard];
  const defGraveyard =
    attackerSide === 'player' ? [...state.enemyGraveyard] : [...state.playerGraveyard];

  const attacker = atkBoard[attackerSlot];
  const defender = defBoard[targetSlot];
  if (!attacker || !defender || attacker.hasAttacked || attacker.currentHealth <= 0 || defender.currentHealth <= 0) {
    return { nextState: state, event: null };
  }

  const mode: EffectModeId =
    modeOverride ?? attacker.card.attackMode ?? attacker.card.effectTrigger?.mode ?? 'strike';
  const elemMult = getElementalMultiplier(attacker.card.element, defender.card.element);
  const rawBase = Math.round(attacker.attack * 0.42 * elemMult);
  const modeFactor =
    mode === 'lightning'
      ? 1.15
      : mode === 'heal'
      ? 0.85
      : mode === 'shield'
      ? 0.9
      : 1;
  const damage = clampNumber(Math.round(rawBase * modeFactor), 45, 560);
  const nextHp = Math.max(0, defender.currentHealth - damage);
  const ko = nextHp <= 0;

  let selfHeal = 0;
  let shieldAmount = 0;
  let nextAttackerHp = attacker.currentHealth;
  if (mode === 'heal') {
    selfHeal = Math.min(attacker.maxHealth - attacker.currentHealth, Math.max(45, Math.round(damage * 0.45)));
    nextAttackerHp = attacker.currentHealth + selfHeal;
  } else if (mode === 'shield') {
    shieldAmount = Math.max(40, Math.round(attacker.card.power * 0.65));
    nextAttackerHp = Math.min(attacker.maxHealth, attacker.currentHealth + Math.round(shieldAmount * 0.5));
  }

  atkBoard[attackerSlot] = {
    ...attacker,
    currentHealth: nextAttackerHp,
    hasAttacked: true,
  };
  if (ko) {
    defBoard[targetSlot] = null;
    defGraveyard.push(defender.card);
  } else {
    const nextDefAtk =
      mode === 'curse' ? Math.max(50, Math.round(defender.attack * 0.9)) : defender.attack;
    defBoard[targetSlot] = { ...defender, currentHealth: nextHp, attack: nextDefAtk };
  }

  const spec = resolveBattleModeActionVisual(attacker.card, mode);
  const modeLabel =
    mode === 'heal'
      ? `${attacker.card.name} LIFE DRAIN`
      : mode === 'shield'
      ? `${attacker.card.name} SHIELD BASH`
      : mode === 'lightning'
      ? `${attacker.card.name} STORM BOLT`
      : mode === 'curse'
      ? `${attacker.card.name} HEX CURSE`
      : `${attacker.card.name} STRIKE`;

  const event: GridCombatHitEvent = {
    side: attackerSide,
    fromSlot: attackerSlot,
    toSlot: targetSlot,
    damage,
    selfHeal: selfHeal > 0 ? selfHeal : undefined,
    shieldAmount: shieldAmount > 0 ? shieldAmount : undefined,
    mode,
    label: modeLabel,
    color: spec.beamColor,
    secondary: spec.beamSecondary,
    ko,
  };

  const nextState: BattleGridState = {
    ...state,
    playerBoard: attackerSide === 'player' ? atkBoard : defBoard,
    enemyBoard: attackerSide === 'player' ? defBoard : atkBoard,
    playerGraveyard: attackerSide === 'player' ? state.playerGraveyard : defGraveyard,
    enemyGraveyard: attackerSide === 'player' ? defGraveyard : state.enemyGraveyard,
    totalDamageDealt: state.totalDamageDealt + (attackerSide === 'player' ? damage : 0),
    enemiesDefeated: state.enemiesDefeated + (attackerSide === 'player' && ko ? 1 : 0),
  };

  return { nextState, event };
}

export function resolveBoardUnitSupportAction(
  state: BattleGridState,
  side: 'player' | 'enemy',
  casterSlot: number,
  targetSlot: number,
  mode: 'heal' | 'shield'
): {
  nextState: BattleGridState;
  event: GridCombatHitEvent | null;
} {
  const board = side === 'player' ? [...state.playerBoard] : [...state.enemyBoard];
  const caster = board[casterSlot];
  const target = board[targetSlot];
  if (!caster || !target || caster.hasAttacked || caster.currentHealth <= 0 || target.currentHealth <= 0) {
    return { nextState: state, event: null };
  }

  const potency = clampNumber(
    Math.round(caster.attack * 0.25 + caster.card.power * 1.4),
    80,
    260
  );
  const healGain = mode === 'heal' ? potency : Math.round(potency * 0.55);
  const actualHeal = Math.max(0, Math.min(target.maxHealth - target.currentHealth, healGain));
  const shieldAmount = mode === 'shield' ? potency : 0;

  if (casterSlot === targetSlot) {
    board[casterSlot] = {
      ...caster,
      currentHealth: caster.currentHealth + actualHeal,
      hasAttacked: true,
    };
  } else {
    board[casterSlot] = { ...caster, hasAttacked: true };
    board[targetSlot] = {
      ...target,
      currentHealth: target.currentHealth + actualHeal,
    };
  }

  const spec = resolveBattleModeActionVisual(caster.card, mode);
  const event: GridCombatHitEvent = {
    side,
    fromSlot: casterSlot,
    toSlot: targetSlot,
    damage: 0,
    heal: actualHeal > 0 ? actualHeal : healGain,
    shieldAmount: shieldAmount > 0 ? shieldAmount : undefined,
    mode,
    label: mode === 'shield' ? `${caster.card.name} AEGIS WARD` : `${caster.card.name} HEALING`,
    color: spec.beamColor,
    secondary: spec.beamSecondary,
    ko: false,
  };

  return {
    nextState: {
      ...state,
      playerBoard: side === 'player' ? board : state.playerBoard,
      enemyBoard: side === 'player' ? state.enemyBoard : board,
    },
    event,
  };
}

export function drawCardForSide(state: BattleGridState, side: 'player' | 'enemy'): BattleGridState {
  const deck = side === 'player' ? state.playerDeck : state.enemyDeck;
  const hand = side === 'player' ? state.playerHand : state.enemyHand;
  if (deck.length === 0 || hand.length >= MAX_HAND_SIZE) {
    return state;
  }
  const [drawn, ...restDeck] = deck;
  // Newest draw becomes the first (leftmost) hand card, so it can fly in from the deck onto it.
  const nextHand = [drawn, ...hand];
  return {
    ...state,
    playerDeck: side === 'player' ? restDeck : state.playerDeck,
    enemyDeck: side === 'player' ? state.enemyDeck : restDeck,
    playerHand: side === 'player' ? nextHand : state.playerHand,
    enemyHand: side === 'player' ? state.enemyHand : nextHand,
  };
}

export function beginNextPlayerTurn(state: BattleGridState): BattleGridState {
  const drawn = drawCardForSide(state, 'player');
  return {
    ...drawn,
    turnNumber: state.turnNumber + 1,
    summonsRemaining: MAX_SUMMONS_PER_TURN,
    playerBoard: drawn.playerBoard.map((u) => (u ? { ...u, hasAttacked: false } : null)),
    enemyBoard: drawn.enemyBoard.map((u) => (u ? { ...u, hasAttacked: false } : null)),
  };
}

export function pickEnemySummonSlot(state: BattleGridState): number | null {
  // Prefer open slots opposite occupied player units, then center-out flanks (3, 5, 2, 6, 1, 7, 0, 8)
  const openSlots = state.enemyBoard
    .map((u, idx) => (u === null ? idx : -1))
    .filter((idx) => idx !== -1);
  if (openSlots.length === 0) return null;

  const opposingOpen = openSlots.filter((idx) => state.playerBoard[idx] !== null);
  if (opposingOpen.length > 0) {
    // Sort closest to center slot 4
    opposingOpen.sort((a, b) => Math.abs(a - CENTER_SLOT_INDEX) - Math.abs(b - CENTER_SLOT_INDEX));
    return opposingOpen[0];
  }

  openSlots.sort((a, b) => Math.abs(a - CENTER_SLOT_INDEX) - Math.abs(b - CENTER_SLOT_INDEX));
  return openSlots[0];
}

export function pickEnemyAttackPair(
  state: BattleGridState
): { attackerSlot: number; targetSlot: number } | null {
  const attackerSlot = state.enemyBoard.findIndex(
    (u) => u !== null && u.currentHealth > 0 && !u.hasAttacked
  );
  if (attackerSlot === -1) return null;

  // Prefer directly opposing player unit, otherwise nearest occupied player unit (tie-break: lowest HP)
  const directTarget = state.playerBoard[attackerSlot];
  if (directTarget && directTarget.currentHealth > 0) {
    return { attackerSlot, targetSlot: attackerSlot };
  }

  const occupiedPlayerSlots = state.playerBoard
    .map((u, idx) => (u && u.currentHealth > 0 ? idx : -1))
    .filter((idx) => idx !== -1);
  if (occupiedPlayerSlots.length === 0) return null;

  occupiedPlayerSlots.sort((a, b) => {
    const distDiff = Math.abs(a - attackerSlot) - Math.abs(b - attackerSlot);
    if (distDiff !== 0) return distDiff;
    return (state.playerBoard[a]?.currentHealth ?? 9999) - (state.playerBoard[b]?.currentHealth ?? 9999);
  });

  return { attackerSlot, targetSlot: occupiedPlayerSlots[0] };
}
