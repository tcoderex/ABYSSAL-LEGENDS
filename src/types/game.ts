export type ElementType =
  | 'DARK'
  | 'FIRE'
  | 'LIGHT'
  | 'POISON / DARK'
  | 'LIGHTNING'
  | 'FROST'
  | 'EARTH';

export type RarityTier = 'COMMON' | 'UNCOMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';

export type PowerSocketId =
  | 'burn'
  | 'armor'
  | 'haste'
  | 'drain'
  | 'crit'
  | 'poison'
  | 'fury'
  | 'curse'
  | 'blood'
  | 'thorns';

export type ArtPresetKey =
  | 'shadow-fiend'
  | 'abyssal-titan'
  | 'ember-drake'
  | 'solar-valkyrie'
  | 'venom-hydra'
  | 'storm-archon'
  | 'void-reaper'
  | 'iron-colossus'
  | 'frost-wraith'
  | 'blood-knight'
  | 'oracle-wyrm'
  | 'abyssal-oracle';

export type SkillVfxType =
  | 'flame'
  | 'shield'
  | 'lightning'
  | 'dark'
  | 'void'
  | 'slash'
  | 'poison'
  | 'skull'
  | 'blood';

export interface PowerSocketDef {
  id: PowerSocketId;
  name: string;
  archetypeTag: string;
  triggerTitle: string;
  shortLabel: string;
  formulaText: string;
  effectText: string;
  cooldownTurns: number;
  powerValue: number;
  baseDamage: number;
  attackScaling?: number;
  healAmount?: number;
  armorGain?: number;
  reflectRatio?: number;
  statusApplied?: {
    kind: 'burn' | 'curse' | 'poison' | 'armor' | 'haste';
    label: string;
    stacks: number;
    turns?: number;
  };
  beamColor: string;
  beamSecondary: string;
  ringBg: string;
  ringBorder: string;
  vfxType: SkillVfxType;
}

/**
 * Summoning art picked in the Summoning Arts forge: the colours of the portal ring,
 * the rising beams and the sparks. 'element' follows the card's own element.
 */
export type SummonArtId =
  | 'element'
  | 'soul-rift'
  | 'azure-ascent'
  | 'emerald-veil'
  | 'crimson-forge'
  | 'golden-halo'
  | 'frost-gate'
  | 'void-storm'
  | 'earth-monolith'
  | 'hero-smoke'
  | 'blood-ritual';

/**
 * Attack projectile / beam / VFX art picked in Attack Modes forge.
 * 'element' follows the card's own element automatically.
 */
export type AttackArtId =
  | 'element'
  | 'frost-beam'
  | 'shadow-beam'
  | 'flame-beam'
  | 'storm-lightning'
  | 'solar-beam'
  | 'venom-beam'
  | 'earth-beam'
  | 'flame-slash'
  | 'aegis-ward'
  | 'storm-surge'
  | 'void-rift'
  | 'crimson-slash'
  | 'venom-fang'
  | 'titan-roar'
  | 'skull-curse'
  | 'blood-pact'
  | 'spike-carapace';

export interface CardData {
  id: string;
  name: string;
  element: ElementType;
  power: number; // 0 - 100
  attack: number; // 0 - 1000
  health: number; // 0 - 1000
  rarity: RarityTier;
  effectText: string;
  artKey: ArtPresetKey;
  customArtUrl?: string;
  sockets: PowerSocketId[]; // Up to 5
  /** When summoned, draw this many cards from your deck into your hand. */
  drawOnSummon?: number;
  isCustom?: boolean;
  createdAt?: number;
  /** Effect Trigger forge recipe (effect + visual + duration), when configured. */
  effectTrigger?: EffectTriggerRecipe;
  /** Artwork saved per effect mode, so switching modes in step 2 recalls it. */
  effectArtByMode?: EffectArtByMode;
  /** Trigger duration saved per effect mode, so each effect keeps its own. */
  effectDurationByMode?: EffectDurationByMode;
  /** Default attack mode used in battle (wheel selection). */
  attackMode?: EffectModeId;
  /** Default attack projectile/beam art chosen in the Attack Modes forge. */
  attackArt?: AttackArtId;
  /** Attack projectile/beam art saved per attack mode. */
  attackArtByMode?: Partial<Record<EffectModeId, AttackArtId>>;
  /** Summoning art this card rises with (ring, beams and sparks). */
  summonArt?: SummonArtId;
}

export interface StatusState {
  burn: number; // damage per turn tick
  burnTurns: number; // remaining burn turns
  curse: number; // skull curse stacks (up to 2 orbiting skulls; weakens ATK 25% & steals 60 HP on enemy skill)
  poison: number; // toxic tick damage
  poisonTurns: number; // remaining poison turns
  armor: number; // absorb shield
  reflectRatio: number; // 0..0.30 reflected damage while shield/ward active
  haste: number; // boosts next ability/attack damage & overcharge
}

export interface CombatantState {
  card: CardData;
  currentHealth: number;
  maxHealth: number;
  usedSocketIndices: number[]; // indices currently on cooldown (> 0 turns)
  socketCooldowns: Record<number, number>; // socket index 0..4 -> remaining cooldown turns
  statuses: StatusState;
}

export interface CombatTriggerCallout {
  id: number;
  side: 'player' | 'enemy';
  abilityName: string;
  damage: number;
  heal?: number;
  armor?: number;
  reflectedDamage?: number;
  bonusStrikeDamage?: number;
  statusText?: string;
  isCrit?: boolean;
}

export type PlayMode = 'duel' | 'battle';

/** The five battlefield effect modes picked in Effect Triggers step 2. */
export type EffectModeId = 'strike' | 'heal' | 'shield' | 'lightning' | 'curse';

/**
 * Visual artwork overlay painted onto a card in Effect Triggers step 3 ('none' = bare card).
 * Each effect mode owns its own set: strike → ember-strike, heal → life-fountain,
 * shield → aegis-dome, lightning → storm-bolt, curse → hex-bloom.
 */
export type VisualArtId =
  | 'none'
  | 'ember-strike'
  | 'life-fountain'
  | 'aegis-dome'
  | 'storm-bolt'
  | 'hex-bloom';

/**
 * Artwork a card has saved for each effect mode. Changing the mode in step 2
 * looks the mode up here instead of clearing the artwork.
 */
export type EffectArtByMode = Partial<Record<EffectModeId, VisualArtId>>;

/**
 * Trigger duration a card has saved for each effect mode, in milliseconds.
 * `null` means infinite. Every effect keeps its own duration.
 */
export type EffectDurationByMode = Partial<Record<EffectModeId, number | null>>;

/**
 * The recipe assembled by Effect Triggers steps 1-4 and stored per card, so battle
 * can replay the exact preview the user configured for that specific card.
 */
export interface EffectTriggerRecipe {
  mode: EffectModeId;
  visualArt: VisualArtId;
  /**
   * How long the visual plays for when the trigger fires, in milliseconds.
   * `null` means infinite — the visual never stops on its own (the default).
   */
  durationMs: number | null;
}

export type AppScreen =
  | 'title'
  | 'battle'
  | 'battle-grid'
  | 'deck-edit-select'
  | 'deck-edit'
  | 'battle-deck-edit'
  | 'create-card'
  | 'battle-card-forge'
  | 'libraries';

export interface GameSettings {
  soundVolume: number; // 0 - 100, default 70
  ambientEnabled: boolean; // default true
  adminActivated: boolean;
  /** How hovering a hand card behaves: show the big card preview or enlarge the card. */
  handPreviewMode: 'preview' | 'enlarge';
  /** Scale multiplier for hand card enlarge mode. Default 1.3 (30% larger). Range 1.0 to 2.0. */
  handEnlargeScale: number;
  /** Fade-in duration (ms) for the hand card preview. */
  handPreviewFadeInMs: number;
  /** Fade-out duration (ms) for the hand card preview. */
  handPreviewFadeOutMs: number;
  /** Fade-in duration (ms) for the field card preview. */
  fieldPreviewFadeInMs: number;
  /** Fade-out duration (ms) for the field card preview. */
  fieldPreviewFadeOutMs: number;
  /** Hover dwell (ms) before the hand card preview appears. Default 1000. */
  handPreviewAppearMs: number;
  /** Delay (ms) after leaving a hand card/preview before it starts disappearing. Default 300. */
  handPreviewDisappearMs: number;
  /** Hover dwell (ms) before the field card preview appears. Default 2000. */
  fieldPreviewAppearMs: number;
  /** Delay (ms) after leaving a field card/preview before it starts disappearing. Default 500. */
  fieldPreviewDisappearMs: number;
  /** Total flight time (ms) of the card draw animation from deck to hand. Default 2800. */
  cardDrawSpeedMs: number;
  /** How long (ms) the hand takes to spread aside and make room for a drawn card. Default 2600. */
  handSpreadSpeedMs: number;
  /** Scale multiplier for monster slot cards. Default 1.0. Range 0.6 to 1.5. */
  monsterSlotScale: number;
  /** Scale multiplier for hero slot cards. Default 1.0. Range 0.6 to 1.5. */
  heroSlotScale: number;
  /** Scale multiplier for hand cards. Default 1.0. Range 0.6 to 1.5. */
  handCardScale: number;
  /** Scale multiplier for enemy hand cards. Default 1.0. Range 0.6 to 1.5. */
  enemyHandCardScale: number;
  /** Scale multiplier for deck piles. Default 1.0. Range 0.6 to 1.5. */
  deckScale: number;
  /** Scale multiplier for graveyard piles. Default 1.0. Range 0.6 to 1.5. */
  graveyardScale: number;
  /** Scale multiplier for slot gap spacing. Default 1.0. Range 0.5 to 2.0. */
  slotGapScale: number;
  /** Scale multiplier for right-click card preview. Default 1.0. Range 0.5 to 2.0. */
  rightClickPreviewScale: number;
  /** Scale multiplier for hover card preview. Default 1.0. Range 0.5 to 2.0. */
  hoverPreviewScale: number;
  /** Size multiplier for the POWER badge on big cards. Default 1.0. Range 0.6 to 1.6. */
  powerBadgeScale: number;
  /** Horizontal shift in px of the POWER badge from its default spot. Default 0. Range -60 to 60. */
  powerBadgeOffsetX: number;
  /** Vertical shift in px of the POWER badge from its default spot. Default 0. Range -60 to 60. */
  powerBadgeOffsetY: number;
  /** Position mode shared by hover and right-click previews. */
  previewPositionMode: 'center' | 'follow-card';
  /** Base delay (ms) between AI control actions. Default 520. Higher is slower. */
  aiControlSpeedMs: number;
  /** Base delay (ms) for AI summon decisions after a draw. Default 520. */
  aiSummonDelayMs: number;
  /** Base delay (ms) between AI attacks. Default 560. */
  aiAttackDelayMs: number;
  /** Base delay (ms) for AI turn transitions (end turn / return turn). Default 420. */
  aiTransitionDelayMs: number;
  /** Flight time (ms) of the card the enemy drags from hand to field when summoning. Default 450. */
  cardDragSpeedMs: number;
  /** Speed multiplier base for drawing multiple cards at once. Higher is faster. When drawing N cards, per-card draw speed is divided by (drawMultipleSpeed * N). Default 2. */
  drawMultipleSpeed: number;
  /** Duration (ms) of the hero entrance (summon effect + screen shake) at battle start. Default 900. */
  heroStartSpeedMs: number;
  /** Duration (ms) the dark-fantasy start alert stays on screen. Default 2200. */
  startAlertSpeedMs: number;
  /** Size multiplier for the dark-fantasy start alert. Default 1.0. Range 0.6 to 1.6. */
  startAlertSize: number;
  /** Play the battle-start intro (hero summon). false skips it and goes to the first draw. */
  playBattleIntro: boolean;
  /** Delay (ms) after a monster is summoned before its grow-and-settle pop starts. Default 150. */
  summonEnlargeDelayMs: number;
  /** Fade-in duration (ms) of the whole battle view at battle start. Default 1000. */
  introFadeInMs: number;
  /** How long (ms) the smoking hero cards stay on screen before summoning. Default 3000. */
  heroPortraitShowMs: number;
  /** Duration (ms) of the hero card grow before it travels to the field. Default 700. */
  heroCardTransformMs: number;
  /** Duration (ms) of the transition that summons both heroes from the portrait cards into the field. Default 1200. */
  heroSummonTransitionMs: number;
  /** Horizontal offset (px) of the start-combat 3D text on the field. Default 0. Range -400 to 400. */
  introTextOffsetX: number;
  /** Vertical offset (px) of the start-combat 3D text on the field. Default 0. Range -300 to 300. */
  introTextOffsetY: number;
  /** Depth (px) of the start-combat 3D text along the field Z axis. Default 0. Range -600 to 600. */
  introTextDepth: number;
  /** X-axis rotation (deg) of the start-combat 3D text. Default 0. Range -90 to 90. */
  introTextRotateX: number;
  /** Y-axis rotation (deg) of the start-combat 3D text. Default 0. Range -90 to 90. */
  introTextRotateY: number;
  /** Z-axis rotation (deg) of the start-combat 3D text. Default 0. Range -180 to 180. */
  introTextRotateZ: number;
  /** Duration (ms) the curved scroll wheel stays visible beside field cards after scrolling. Default 2000. */
  scrollWheelDurationMs: number;
  /** Size multiplier for the scroll wheel beside field cards. Default 1.0. Range 0.6 to 1.8. */
  scrollWheelScale: number;
  /** Opacity of the scroll wheel beside field cards. Default 1.0. Range 0.2 to 1.0. */
  scrollWheelOpacity: number;
  /**
   * Side of the card where the wheel opens, one entry per board slot (1-9).
   * 'auto' uses the side that has room.
   */
  scrollWheelSideBySlot: ('auto' | 'left' | 'right')[];
  /** Visual frame and badge style for the top explain text banner. */
  explainTextStyle: 'hover-nameplate' | 'classic-bronze' | 'runic-stone' | 'minimal-onyx';
  /** Typographic font family for the top explain text banner. */
  explainTextFont: 'display' | 'serif' | 'gothic' | 'sans';
  /** Whether hovering over cards updates the top explain banner with card name and action prompt. Default true. */
  explainTextHoverEnabled: boolean;
  /** Whether to show the floating name tag directly on cards on hover (field and hand). Default false. */
  showCardHoverNameplates: boolean;
  /** Open/closed state of each collapsible Options block, saved by block id. */
  optionsSectionsOpen: Record<string, boolean>;
}

export interface BattleStatsSnapshot {
  turns: number;
  totalDamageDealt: number;
  abilitiesTriggered: number;
  enemiesDefeated: number;
  totalEnemies: number;
  heroesRemaining: number;
  victory: boolean;
}

export interface BattleBoardUnit {
  uid: string;
  card: CardData;
  currentHealth: number;
  maxHealth: number;
  attack: number;
  isCommander: boolean;
  hasAttacked: boolean;
}

export interface BattleGridSnapshot {
  turns: number;
  totalDamageDealt: number;
  unitsSummoned: number;
  enemiesDefeated: number;
  victory: boolean;
}

/** A saved tactical-battle army deck built in the Battle Deck Builder. */
export interface BattleDeckEntry {
  name: string;
  /** Card id placed in the center commander slot (Slot 5) at battle start. */
  leadHeroId: string;
  /** Expanded decklist — one entry per copy (duplicates allowed), Lead Hero excluded at battle start. */
  cardIds: string[];
}

export interface BattleDecksState {
  decks: BattleDeckEntry[];
  equippedIndex: number;
}

