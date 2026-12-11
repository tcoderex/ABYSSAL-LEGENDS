import { POWER_SOCKETS } from '../data/powerSockets';
import { DEFAULT_CHOSEN_HERO_IDS, SEED_CARDS } from '../data/seedCards';
import type {
  BattleDecksState,
  CardData,
  CombatantState,
  ElementType,
  GameSettings,
  PowerSocketId,
  RarityTier,
  StatusState,
} from '../types/game';

export const STORAGE_KEYS = {
  CARDS: 'abyssal_legends_cards_v1',
  DECK: 'abyssal_legends_deck_v1',
  SETTINGS: 'abyssal_legends_settings_v1',
  BATTLE_DECKS: 'abyssal_legends_battle_decks_v1',
};

/** Battle Deck Builder limits (see BattleDeckBuilderView). */
export const MAX_BATTLE_DECK_SIZE = 50;
export const MIN_EQUIPPABLE_BATTLE_DECK = 10;
export const MAX_BATTLE_DECK_COPIES = 4;

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export interface CardValidationResult {
  valid: boolean;
  errors: string[];
  sanitized?: CardData;
}

export function validateAndBuildCustomCard(input: {
  id?: string;
  name: string;
  element: ElementType;
  power: number;
  attack: number;
  health: number;
  rarity: RarityTier;
  effectText: string;
  artKey: CardData['artKey'];
  customArtUrl?: string;
  sockets: PowerSocketId[];
}): CardValidationResult {
  const errors: string[] = [];
  const trimmedName = input.name.trim().toUpperCase();
  const trimmedEffect = input.effectText.trim();

  if (trimmedName.length < 2) {
    errors.push('Card name must be at least 2 characters.');
  }
  if (trimmedEffect.length < 6) {
    errors.push('Card effect description must be at least 6 characters.');
  }
  if (input.sockets.length === 0 || input.sockets.length > 5) {
    errors.push('Assign between 1 and 5 power-up sockets.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const sanitized: CardData = {
    id: input.id || `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: trimmedName.slice(0, 26),
    element: input.element,
    power: clampNumber(input.power, 0, 100),
    attack: clampNumber(input.attack, 0, 1000),
    health: clampNumber(input.health, 1, 1000),
    rarity: input.rarity,
    effectText: trimmedEffect.slice(0, 220),
    artKey: input.artKey,
    customArtUrl: input.customArtUrl || undefined,
    sockets: input.sockets.slice(0, 5),
    isCustom: true,
    createdAt: Date.now(),
  };

  return { valid: true, errors: [], sanitized };
}

export function createEmptyStatuses(): StatusState {
  return {
    burn: 0,
    burnTurns: 0,
    curse: 0,
    poison: 0,
    poisonTurns: 0,
    armor: 0,
    reflectRatio: 0,
    haste: 0,
  };
}

export function createCombatant(card: CardData): CombatantState {
  return {
    card: { ...card, sockets: [...card.sockets] },
    currentHealth: clampNumber(card.health, 1, 1000),
    maxHealth: clampNumber(card.health, 1, 1000),
    usedSocketIndices: [],
    socketCooldowns: {},
    statuses: createEmptyStatuses(),
  };
}

export function syncUsedSocketIndices(cooldowns: Record<number, number>): number[] {
  return Object.entries(cooldowns)
    .filter(([, cd]) => cd > 0)
    .map(([idx]) => Number(idx))
    .sort((a, b) => a - b);
}

export function tickSocketCooldowns(combatant: CombatantState): CombatantState {
  const nextCooldowns: Record<number, number> = {};
  for (const [idxStr, cd] of Object.entries(combatant.socketCooldowns)) {
    const nextVal = Math.max(0, cd - 1);
    if (nextVal > 0) {
      nextCooldowns[Number(idxStr)] = nextVal;
    }
  }
  return {
    ...combatant,
    socketCooldowns: nextCooldowns,
    usedSocketIndices: syncUsedSocketIndices(nextCooldowns),
  };
}

export function getElementalMultiplier(
  attacker: ElementType,
  defender: ElementType
): number {
  if (attacker === 'FIRE' && (defender === 'FROST' || defender === 'POISON / DARK')) {
    return 1.15;
  }
  if (attacker === 'LIGHT' && (defender === 'DARK' || defender === 'POISON / DARK')) {
    return 1.2;
  }
  if (attacker === 'DARK' && defender === 'LIGHT') {
    return 1.15;
  }
  if (attacker === 'LIGHTNING' && (defender === 'FROST' || defender === 'EARTH')) {
    return 1.15;
  }
  if (attacker === 'POISON / DARK' && defender === 'EARTH') {
    return 1.15;
  }
  return 1.0;
}

export interface AbilityContext {
  allyEchoCount?: number; // fallen + waiting heroes in 3-hero roster for Graveyard Echo
}

export interface AbilityResolution {
  updatedAttacker: CombatantState;
  updatedDefender: CombatantState;
  finalDamage: number;
  healAmount: number;
  armorGained: number;
  reflectedDamage: number;
  soulHexLeech: number;
  overcharged: boolean;
  bonusStrikeDamage: number;
  abilityName: string;
  statusLabel?: string;
  isCrit: boolean;
}

export function resolveSocketAbility(
  attacker: CombatantState,
  defender: CombatantState,
  socketIndex: number,
  context?: AbilityContext
): AbilityResolution {
  const socketId = attacker.card.sockets[socketIndex];
  const def = POWER_SOCKETS[socketId];
  if (!def) {
    return resolveBasicStrike(attacker, defender);
  }

  const hasteBonus = 1 + attacker.statuses.haste / 100;
  // Skull Curse reduces cursed attacker's damage by 25%
  const curseWeakness = attacker.statuses.curse > 0 ? 0.75 : 1.0;
  const elemMult = getElementalMultiplier(attacker.card.element, defender.card.element);

  let rawBase = def.baseDamage + (def.attackScaling ? Math.round(attacker.card.attack * def.attackScaling) : 0);

  // Graveyard Echo (drain): 90 void damage per fallen or waiting hero in 3-hero roster
  if (socketId === 'drain') {
    const echoCount = Math.max(1, context?.allyEchoCount ?? 2);
    rawBase = 90 * echoCount;
  }

  // Executioner's Rend (crit): 2x CRITICAL EXECUTION if target HP < 40% OR afflicted by Skull Curse / Burn
  const targetLowHp = defender.currentHealth < defender.maxHealth * 0.4;
  const targetAfflicted = defender.statuses.curse > 0 || defender.statuses.burn > 0;
  const isExecuteCrit = socketId === 'crit' && (targetLowHp || targetAfflicted);
  const isFuryCrit = socketId === 'fury' && attacker.statuses.haste >= 20;
  const isCrit = isExecuteCrit || isFuryCrit;

  let rawDamage = Math.round(rawBase * hasteBonus * curseWeakness * elemMult);
  if (isExecuteCrit) {
    rawDamage = Math.round(rawDamage * 2);
  } else if (isFuryCrit) {
    rawDamage = Math.round(rawDamage * 1.25);
  }

  // Storm Surge (haste): Overcharge if defender's Power stat is lower than attacker's
  const overcharged = socketId === 'haste' && defender.card.power < attacker.card.power;
  let bonusStrikeDamage = 0;
  if (overcharged) {
    bonusStrikeDamage = Math.max(
      25,
      Math.round((attacker.card.attack * 0.14 + attacker.card.power * 0.35) * curseWeakness * elemMult)
    );
  }

  const totalIncoming = rawDamage + bonusStrikeDamage;
  const absorbed = Math.min(defender.statuses.armor, totalIncoming);
  const finalDamage = Math.max(8, totalIncoming - absorbed);
  const remainingArmor = Math.max(0, defender.statuses.armor - absorbed);

  // Aegis / Spike Carapace reflection: 30% of raw incoming damage reflected back while defender shield was active
  const reflectedDamage =
    defender.statuses.armor > 0 && defender.statuses.reflectRatio > 0
      ? Math.round(totalIncoming * defender.statuses.reflectRatio)
      : 0;

  // Skull Curse Soul Hex: if attacker was cursed, casting an ability steals 60 HP back to the defender
  const soulHexLeech = attacker.statuses.curse > 0 ? 60 : 0;

  const healAmount = def.healAmount ?? 0;
  const armorGained = def.armorGain ?? 0;

  // Update cooldowns; if Overcharged by Storm Surge, refresh all OTHER socket cooldowns
  const nextCooldowns: Record<number, number> = overcharged
    ? {}
    : { ...attacker.socketCooldowns };
  nextCooldowns[socketIndex] = def.cooldownTurns;

  const nextAttackerStatuses: StatusState = {
    ...attacker.statuses,
    armor: attacker.statuses.armor + armorGained,
    reflectRatio:
      armorGained > 0
        ? Math.max(attacker.statuses.reflectRatio, def.reflectRatio ?? 0)
        : attacker.statuses.reflectRatio,
    haste:
      def.statusApplied?.kind === 'haste'
        ? Math.min(60, attacker.statuses.haste + def.statusApplied.stacks)
        : Math.max(0, attacker.statuses.haste - 5),
  };

  const nextDefenderStatuses: StatusState = {
    ...defender.statuses,
    armor: remainingArmor,
    reflectRatio: remainingArmor > 0 ? defender.statuses.reflectRatio : 0,
    burn: def.statusApplied?.kind === 'burn' ? def.statusApplied.stacks : defender.statuses.burn,
    burnTurns:
      def.statusApplied?.kind === 'burn'
        ? def.statusApplied.turns ?? 2
        : defender.statuses.burnTurns,
    poison:
      def.statusApplied?.kind === 'poison'
        ? def.statusApplied.stacks
        : defender.statuses.poison,
    poisonTurns:
      def.statusApplied?.kind === 'poison'
        ? def.statusApplied.turns ?? 2
        : defender.statuses.poisonTurns,
    curse:
      def.statusApplied?.kind === 'curse'
        ? Math.min(2, Math.max(defender.statuses.curse, def.statusApplied.stacks))
        : defender.statuses.curse,
  };

  // Apply self-heal minus reflect/soul-hex backlash to attacker
  const attackerHpAfterHeal = Math.min(attacker.maxHealth, attacker.currentHealth + healAmount);
  const attackerBacklash = reflectedDamage + soulHexLeech;
  const attackerFinalHp = Math.max(0, attackerHpAfterHeal - attackerBacklash);

  // Apply damage minus soul-hex leech to defender
  const defenderHpAfterHit = Math.max(0, defender.currentHealth - finalDamage);
  const defenderFinalHp =
    defenderHpAfterHit > 0 && soulHexLeech > 0
      ? Math.min(defender.maxHealth, defenderHpAfterHit + soulHexLeech)
      : defenderHpAfterHit;

  const updatedAttacker: CombatantState = {
    ...attacker,
    currentHealth: attackerFinalHp,
    socketCooldowns: nextCooldowns,
    usedSocketIndices: syncUsedSocketIndices(nextCooldowns),
    statuses: nextAttackerStatuses,
  };

  const updatedDefender: CombatantState = {
    ...defender,
    currentHealth: defenderFinalHp,
    statuses: nextDefenderStatuses,
  };

  let statusLabel = def.statusApplied?.label;
  if (overcharged) {
    statusLabel = `OVERCHARGE! COOLDOWNS REFRESHED (+${bonusStrikeDamage})`;
  } else if (isExecuteCrit) {
    statusLabel = 'CRITICAL EXECUTION (2× DMG)!';
  }

  return {
    updatedAttacker,
    updatedDefender,
    finalDamage,
    healAmount,
    armorGained,
    reflectedDamage,
    soulHexLeech,
    overcharged,
    bonusStrikeDamage,
    abilityName: def.triggerTitle,
    statusLabel,
    isCrit,
  };
}

export function resolveBasicStrike(
  attacker: CombatantState,
  defender: CombatantState
): AbilityResolution {
  const elemMult = getElementalMultiplier(attacker.card.element, defender.card.element);
  const curseWeakness = attacker.statuses.curse > 0 ? 0.75 : 1.0;
  const hasteBonus = 1 + attacker.statuses.haste / 100;
  const rawDamage = Math.round(
    (attacker.card.attack * 0.16 + attacker.card.power * 0.4) *
      elemMult *
      curseWeakness *
      hasteBonus
  );

  const absorbed = Math.min(defender.statuses.armor, rawDamage);
  const finalDamage = Math.max(15, rawDamage - absorbed);
  const remainingArmor = Math.max(0, defender.statuses.armor - absorbed);
  const reflectedDamage =
    defender.statuses.armor > 0 && defender.statuses.reflectRatio > 0
      ? Math.round(rawDamage * defender.statuses.reflectRatio)
      : 0;

  return {
    updatedAttacker: {
      ...attacker,
      currentHealth: Math.max(0, attacker.currentHealth - reflectedDamage),
    },
    updatedDefender: {
      ...defender,
      currentHealth: Math.max(0, defender.currentHealth - finalDamage),
      statuses: {
        ...defender.statuses,
        armor: remainingArmor,
        reflectRatio: remainingArmor > 0 ? defender.statuses.reflectRatio : 0,
      },
    },
    finalDamage,
    healAmount: 0,
    armorGained: 0,
    reflectedDamage,
    soulHexLeech: 0,
    overcharged: false,
    bonusStrikeDamage: 0,
    abilityName: `${attacker.card.name} STRIKE!`,
    isCrit: false,
  };
}

export function applyTurnStartStatusTicks(combatant: CombatantState): {
  updated: CombatantState;
  tickDamage: number;
  tickLabels: string[];
} {
  const burnDmg = combatant.statuses.burnTurns > 0 ? combatant.statuses.burn : 0;
  const poisonDmg = combatant.statuses.poisonTurns > 0 ? combatant.statuses.poison : 0;
  const tickDamage = burnDmg + poisonDmg;

  const tickLabels: string[] = [];
  if (burnDmg > 0) tickLabels.push(`Burn -${burnDmg}`);
  if (poisonDmg > 0) tickLabels.push(`Poison -${poisonDmg}`);

  const nextBurnTurns = Math.max(0, combatant.statuses.burnTurns - 1);
  const nextPoisonTurns = Math.max(0, combatant.statuses.poisonTurns - 1);

  const updated: CombatantState = {
    ...combatant,
    currentHealth: Math.max(0, combatant.currentHealth - tickDamage),
    statuses: {
      ...combatant.statuses,
      burnTurns: nextBurnTurns,
      burn: nextBurnTurns > 0 ? combatant.statuses.burn : 0,
      poisonTurns: nextPoisonTurns,
      poison: nextPoisonTurns > 0 ? combatant.statuses.poison : 0,
    },
  };

  return { updated, tickDamage, tickLabels };
}

export function chooseEnemyAction(
  enemy: CombatantState,
  player: CombatantState
): { type: 'socket'; socketIndex: number } | { type: 'strike' } {
  const available = enemy.card.sockets
    .map((_, idx) => idx)
    .filter((idx) => (enemy.socketCooldowns[idx] ?? 0) === 0);

  if (available.length === 0) {
    return { type: 'strike' };
  }

  const lowHp = enemy.currentHealth < enemy.maxHealth * 0.45;
  const playerLowOrAfflicted =
    player.currentHealth < player.maxHealth * 0.4 ||
    player.statuses.burn > 0 ||
    player.statuses.curse > 0;

  let bestIdx = available[0];
  let bestScore = -1;

  for (const idx of available) {
    const def = POWER_SOCKETS[enemy.card.sockets[idx]];
    if (!def) continue;
    let score = def.powerValue;
    if (lowHp && (def.healAmount || def.armorGain)) {
      score += 95;
    }
    if (def.id === 'crit' && playerLowOrAfflicted) {
      score += 110;
    }
    if (def.id === 'curse' && player.statuses.curse === 0) {
      score += 55;
    }
    if (def.id === 'haste' && player.card.power < enemy.card.power) {
      score += 60;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }

  return { type: 'socket', socketIndex: bestIdx };
}

export function toggleHeroInDeck(currentIds: string[], cardId: string): string[] {
  if (currentIds.includes(cardId)) {
    return currentIds.filter((id) => id !== cardId);
  }
  if (currentIds.length >= 3) {
    return [...currentIds.slice(0, 2), cardId];
  }
  return [...currentIds, cardId];
}

export function buildEnemyEncounterSquad(
  allCards: CardData[],
  playerHeroIds: string[]
): CardData[] {
  const nonPlayer = allCards.filter((c) => !playerHeroIds.includes(c.id));
  const pool = nonPlayer.length >= 2 ? nonPlayer : allCards;
  const titan = pool.find((c) => c.id === 'card-abyssal-titan');
  const others = pool.filter((c) => c.id !== 'card-abyssal-titan');
  const squad: CardData[] = [];
  if (titan) squad.push(titan);
  for (const c of others) {
    if (squad.length >= 3) break;
    squad.push(c);
  }
  while (squad.length < 3 && allCards.length > 0) {
    squad.push(allCards[squad.length % allCards.length]);
  }
  return squad;
}

export function loadPersistedCards(): CardData[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CARDS);
    if (!raw) return SEED_CARDS;
    const parsed = JSON.parse(raw) as CardData[];
    if (!Array.isArray(parsed) || parsed.length === 0) return SEED_CARDS;
    // Merge seed cards added after the save was written (e.g. new monsters).
    const savedIds = new Set(parsed.map((c) => c?.id).filter(Boolean));
    const missingSeeds = SEED_CARDS.filter((c) => !savedIds.has(c.id));
    return missingSeeds.length > 0 ? [...parsed, ...missingSeeds] : parsed;
  } catch {
    return SEED_CARDS;
  }
}

export function savePersistedCards(cards: CardData[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.CARDS, JSON.stringify(cards));
  } catch {
    // Ignore quota errors
  }
}

export function loadPersistedDeck(allCards: CardData[]): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.DECK);
    if (!raw) return DEFAULT_CHOSEN_HERO_IDS;
    const parsed = JSON.parse(raw) as string[];
    const validIds = parsed.filter((id) => allCards.some((c) => c.id === id)).slice(0, 3);
    return validIds.length > 0 ? validIds : DEFAULT_CHOSEN_HERO_IDS;
  } catch {
    return DEFAULT_CHOSEN_HERO_IDS;
  }
}

export function savePersistedDeck(ids: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.DECK, JSON.stringify(ids.slice(0, 3)));
  } catch {
    // Ignore
  }
}

function sanitizeBattleDecksState(raw: unknown, allCards: CardData[]): BattleDecksState | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as Partial<BattleDecksState>;
  if (!Array.isArray(parsed.decks) || parsed.decks.length === 0) return null;

  const validId = (id: unknown): id is string =>
    typeof id === 'string' && allCards.some((c) => c.id === id);

  const decks = parsed.decks.slice(0, 12).map((deck, idx) => {
    const entry = (deck ?? {}) as Partial<BattleDecksState['decks'][number]>;
    const leadHeroId = validId(entry.leadHeroId) ? entry.leadHeroId : allCards[0]?.id ?? '';
    const cardIds = Array.isArray(entry.cardIds)
      ? entry.cardIds.filter(validId).slice(0, MAX_BATTLE_DECK_SIZE)
      : [];
    const name =
      typeof entry.name === 'string' && entry.name.trim()
        ? entry.name.trim().toUpperCase().slice(0, 24)
        : `DECK ${idx + 1}`;
    return { name, leadHeroId, cardIds };
  });

  const equippedIndex =
    typeof parsed.equippedIndex === 'number' &&
    Number.isFinite(parsed.equippedIndex) &&
    parsed.equippedIndex >= 0 &&
    parsed.equippedIndex < decks.length
      ? Math.floor(parsed.equippedIndex)
      : 0;

  return { decks, equippedIndex };
}

export function loadPersistedBattleDecks(
  allCards: CardData[],
  defaultLeadHeroId?: string
): BattleDecksState {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.BATTLE_DECKS);
    if (raw) {
      const sanitized = sanitizeBattleDecksState(JSON.parse(raw), allCards);
      if (sanitized) return sanitized;
    }
  } catch {
    // Fall through to the default deck below
  }

  const lead = allCards.find((c) => c.id === defaultLeadHeroId) ?? allCards[0];
  const others = allCards.filter((c) => c.id !== lead?.id);
  const cardIds: string[] = [];
  if (others.length > 0 && lead) {
    // Starter army: three copies of every non-lead card (e.g. 27 cards with the seed pool)
    for (let round = 0; round < 3 && cardIds.length < MAX_BATTLE_DECK_SIZE; round++) {
      for (const c of others) {
        if (cardIds.length >= MAX_BATTLE_DECK_SIZE) break;
        cardIds.push(c.id);
      }
    }
  }

  return {
    decks: [{ name: 'ABYSSAL HORDE', leadHeroId: lead?.id ?? '', cardIds }],
    equippedIndex: 0,
  };
}

export function savePersistedBattleDecks(state: BattleDecksState): void {
  try {
    localStorage.setItem(STORAGE_KEYS.BATTLE_DECKS, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

/** Which Options blocks start open. Saved per block id in settings. */
export const DEFAULT_OPTIONS_SECTIONS_OPEN: Record<string, boolean> = {
  sound: true,
  'explain-banner': true,
  'scroll-wheel': true,
  'hand-card-hover': true,
  'card-preview-timing': true,
  'fade-options': false,
  'speed-draw-card': false,
  'ai-control-speed': false,
  'battle-start-intro': false,
  admin: true,
};

/** Default values for every option. RESET ALL writes these back. */
export const DEFAULT_SETTINGS: GameSettings = {
  soundVolume: 70,
  ambientEnabled: true,
  adminActivated: false,
  handPreviewMode: 'preview',
  handEnlargeScale: 1.3,
  handPreviewFadeInMs: 400,
  handPreviewFadeOutMs: 400,
  fieldPreviewFadeInMs: 1000,
  fieldPreviewFadeOutMs: 500,
  handPreviewAppearMs: 1000,
  handPreviewDisappearMs: 300,
  fieldPreviewAppearMs: 2000,
  fieldPreviewDisappearMs: 500,
  cardDrawSpeedMs: 2800,
  handSpreadSpeedMs: 2600,
  monsterSlotScale: 1.0,
  heroSlotScale: 1.0,
  handCardScale: 1.0,
  enemyHandCardScale: 1.0,
  deckScale: 1.0,
  graveyardScale: 1.0,
  slotGapScale: 1.0,
  rightClickPreviewScale: 1.0,
  hoverPreviewScale: 1.0,
  powerBadgeScale: 1.0,
  powerBadgeOffsetX: 0,
  powerBadgeOffsetY: 0,
  previewPositionMode: 'center',
  aiControlSpeedMs: 520,
  aiSummonDelayMs: 520,
  aiAttackDelayMs: 560,
  aiTransitionDelayMs: 420,
  cardDragSpeedMs: 450,
  drawMultipleSpeed: 2,
  heroStartSpeedMs: 900,
  startAlertSpeedMs: 2200,
  startAlertSize: 1.0,
  playBattleIntro: true,
  summonEnlargeDelayMs: 150,
  introFadeInMs: 1000,
  heroPortraitShowMs: 3000,
  heroCardTransformMs: 700,
  heroSummonTransitionMs: 1200,
  introTextOffsetX: 0,
  introTextOffsetY: 0,
  introTextDepth: 0,
  introTextRotateX: 0,
  introTextRotateY: 0,
  introTextRotateZ: 0,
  scrollWheelDurationMs: 2000,
  scrollWheelScale: 1.0,
  scrollWheelOpacity: 1.0,
  scrollWheelSideBySlot: ['auto', 'auto', 'auto', 'auto', 'auto', 'auto', 'auto', 'auto', 'auto'],
  explainTextStyle: 'hover-nameplate',
  explainTextFont: 'display',
  explainTextHoverEnabled: true,
  showCardHoverNameplates: false,
  optionsSectionsOpen: { ...DEFAULT_OPTIONS_SECTIONS_OPEN },
};

function loadOptionsSectionsOpen(saved: unknown): Record<string, boolean> {
  const sectionsOpen: Record<string, boolean> = { ...DEFAULT_OPTIONS_SECTIONS_OPEN };
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
    for (const [id, value] of Object.entries(saved as Record<string, unknown>)) {
      if (typeof value === 'boolean') sectionsOpen[id] = value;
    }
  }
  return sectionsOpen;
}

export function loadPersistedSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** Validate and fill missing settings from defaults for local or imported data. */
export function sanitizeSettings(input: unknown): GameSettings {
  const parsed = input && typeof input === 'object' ? (input as Partial<GameSettings>) : {};
  return {
      soundVolume: clampNumber(parsed.soundVolume ?? 70, 0, 100),
      ambientEnabled: parsed.ambientEnabled !== undefined ? Boolean(parsed.ambientEnabled) : true,
      adminActivated: Boolean(parsed.adminActivated),
      handPreviewMode: parsed.handPreviewMode === 'enlarge' ? 'enlarge' : 'preview',
      handEnlargeScale: Math.max(1.0, Math.min(2.0, parsed.handEnlargeScale ?? 1.3)),
      handPreviewFadeInMs: clampNumber(parsed.handPreviewFadeInMs ?? 400, 0, 2000),
      handPreviewFadeOutMs: clampNumber(parsed.handPreviewFadeOutMs ?? 400, 0, 2000),
      fieldPreviewFadeInMs: clampNumber(parsed.fieldPreviewFadeInMs ?? 1000, 0, 2000),
      fieldPreviewFadeOutMs: clampNumber(parsed.fieldPreviewFadeOutMs ?? 500, 0, 2000),
      handPreviewAppearMs: clampNumber(parsed.handPreviewAppearMs ?? 1000, 0, 3000),
      handPreviewDisappearMs: clampNumber(parsed.handPreviewDisappearMs ?? 300, 0, 2000),
      fieldPreviewAppearMs: clampNumber(parsed.fieldPreviewAppearMs ?? 2000, 0, 3000),
      fieldPreviewDisappearMs: clampNumber(parsed.fieldPreviewDisappearMs ?? 500, 0, 2000),
      cardDrawSpeedMs: clampNumber(parsed.cardDrawSpeedMs ?? 2800, 600, 6000),
      handSpreadSpeedMs: clampNumber(parsed.handSpreadSpeedMs ?? 2600, 400, 4000),
      monsterSlotScale: Math.max(0.6, Math.min(1.5, parsed.monsterSlotScale ?? 1.0)),
      heroSlotScale: Math.max(0.6, Math.min(1.5, parsed.heroSlotScale ?? 1.0)),
      handCardScale: Math.max(0.6, Math.min(1.5, parsed.handCardScale ?? 1.0)),
      enemyHandCardScale: Math.max(0.6, Math.min(1.5, parsed.enemyHandCardScale ?? 1.0)),
      deckScale: Math.max(0.6, Math.min(1.5, parsed.deckScale ?? 1.0)),
      graveyardScale: Math.max(0.6, Math.min(1.5, parsed.graveyardScale ?? 1.0)),
      slotGapScale: Math.max(0.5, Math.min(2.0, parsed.slotGapScale ?? 1.0)),
      rightClickPreviewScale: Math.max(0.5, Math.min(2.0, parsed.rightClickPreviewScale ?? 1.0)),
      hoverPreviewScale: Math.max(0.5, Math.min(2.0, parsed.hoverPreviewScale ?? 1.0)),
      powerBadgeScale: Math.max(0.6, Math.min(1.6, parsed.powerBadgeScale ?? 1.0)),
      powerBadgeOffsetX: clampNumber(parsed.powerBadgeOffsetX ?? 0, -60, 60),
      powerBadgeOffsetY: clampNumber(parsed.powerBadgeOffsetY ?? 0, -60, 60),
      previewPositionMode: parsed.previewPositionMode === 'follow-card' ? 'follow-card' : 'center',
      aiControlSpeedMs: clampNumber(parsed.aiControlSpeedMs ?? 520, 200, 2000),
      aiSummonDelayMs: clampNumber(parsed.aiSummonDelayMs ?? 520, 100, 3000),
      aiAttackDelayMs: clampNumber(parsed.aiAttackDelayMs ?? 560, 100, 3000),
      aiTransitionDelayMs: clampNumber(parsed.aiTransitionDelayMs ?? 420, 100, 3000),
      cardDragSpeedMs: clampNumber(parsed.cardDragSpeedMs ?? 450, 100, 1500),
      drawMultipleSpeed: clampNumber(parsed.drawMultipleSpeed ?? 2, 1, 20),
      heroStartSpeedMs: clampNumber(parsed.heroStartSpeedMs ?? 900, 300, 3000),
      startAlertSpeedMs: clampNumber(parsed.startAlertSpeedMs ?? 2200, 1000, 6000),
      startAlertSize: Math.max(0.6, Math.min(1.6, parsed.startAlertSize ?? 1.0)),
      playBattleIntro: parsed.playBattleIntro !== false,
      summonEnlargeDelayMs: clampNumber(parsed.summonEnlargeDelayMs ?? 150, 0, 2000),
      introFadeInMs: clampNumber(parsed.introFadeInMs ?? 1000, 300, 3000),
      heroPortraitShowMs: clampNumber(parsed.heroPortraitShowMs ?? 3000, 1000, 8000),
      heroCardTransformMs: clampNumber(parsed.heroCardTransformMs ?? 700, 300, 3000),
      heroSummonTransitionMs: clampNumber(parsed.heroSummonTransitionMs ?? 1200, 300, 4000),
      introTextOffsetX: clampNumber(parsed.introTextOffsetX ?? 0, -400, 400),
      introTextOffsetY: clampNumber(parsed.introTextOffsetY ?? 0, -300, 300),
      introTextDepth: clampNumber(parsed.introTextDepth ?? 0, -600, 600),
      introTextRotateX: clampNumber(parsed.introTextRotateX ?? 0, -90, 90),
      introTextRotateY: clampNumber(parsed.introTextRotateY ?? 0, -90, 90),
      introTextRotateZ: clampNumber(parsed.introTextRotateZ ?? 0, -180, 180),
      scrollWheelDurationMs: clampNumber(parsed.scrollWheelDurationMs ?? 2000, 500, 10000),
      scrollWheelScale: Math.max(0.6, Math.min(1.8, parsed.scrollWheelScale ?? 1.0)),
      scrollWheelOpacity: Math.max(0.2, Math.min(1.0, parsed.scrollWheelOpacity ?? 1.0)),
      scrollWheelSideBySlot: Array.from({ length: 9 }, (_, i) => {
        const rawSide = Array.isArray(parsed.scrollWheelSideBySlot)
          ? parsed.scrollWheelSideBySlot[i]
          : undefined;
        return rawSide === 'left' || rawSide === 'right' ? rawSide : 'auto';
      }),
      explainTextStyle:
        parsed.explainTextStyle === 'classic-bronze' ||
        parsed.explainTextStyle === 'runic-stone' ||
        parsed.explainTextStyle === 'minimal-onyx' ||
        parsed.explainTextStyle === 'hover-nameplate'
          ? parsed.explainTextStyle
          : 'hover-nameplate',
      explainTextFont:
        parsed.explainTextFont === 'serif' ||
        parsed.explainTextFont === 'gothic' ||
        parsed.explainTextFont === 'sans' ||
        parsed.explainTextFont === 'display'
          ? parsed.explainTextFont
          : 'display',
      explainTextHoverEnabled:
        typeof parsed.explainTextHoverEnabled === 'boolean'
          ? parsed.explainTextHoverEnabled
          : true,
      showCardHoverNameplates:
        typeof parsed.showCardHoverNameplates === 'boolean'
          ? parsed.showCardHoverNameplates
          : false,
      optionsSectionsOpen: loadOptionsSectionsOpen(parsed.optionsSectionsOpen),
  };
}

export function stepScrollWheelIndex(current: number, direction: 1 | -1, count: number): number {
  if (count <= 0) return 0;
  return ((current + direction) % count + count) % count;
}

export function getExplainBannerText(params: {
  turnNumber: number;
  activeModeTitle?: string | null;
  hoverCardText?: string | null;
  hoverEnabled?: boolean;
}): string {
  if (params.activeModeTitle) {
    return params.activeModeTitle;
  }
  if (params.hoverEnabled !== false && params.hoverCardText) {
    return params.hoverCardText;
  }
  return `TURN ${params.turnNumber} - BATTLE MODE`;
}

export function savePersistedSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}
