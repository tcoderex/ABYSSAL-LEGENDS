import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Cog,
  Crosshair,
  Edit3,
  Grid,
  Heart,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Palette,
  Play,
  RotateCcw,
  Search,
  Shield,
  Shuffle,
  Skull,
  Sparkles,
  Square,
  Sword,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import type {
  AttackArtId,
  CardData,
  ElementType,
  EffectArtByMode,
  EffectDurationByMode,
  EffectModeId,
  EffectTriggerRecipe,
  RarityTier,
  SummonArtId,
  VisualArtId,
} from '../types/game';
import { GameCard } from './GameCard';
import { BattleCardTile } from './BattleCardTile';
import { EffectAuraOverlay } from './EffectAuraOverlay';
import { AttackPreviewModal } from './AttackPreviewModal';
import { EffectPreviewModal } from './EffectPreviewModal';
import { SummonPreviewModal } from './SummonPreviewModal';
import { POWER_SOCKETS } from '../data/powerSockets';
import { AI_ART_PROMPTS, BUNDLED_ART_URLS } from '../data/artRegistry';
import { ElementEmblem, PowerSocketIcon } from './PowerSocketIcon';
import { soundEngine } from '../audio/soundEngine';
import {
  NO_VISUAL_ART,
  effectDurationForMode,
  isVisualArtForMode,
  sanitizeArtByMode,
  visualArtOptionsFor,
  type VisualArtOption,
} from '../game/effectVisuals';
import { SUMMON_ART_OPTIONS, summonArtColors } from '../game/summonVisuals';
import {
  ATTACK_ART_OPTIONS,
  attackArtSpec,
  type AttackArtOption,
} from '../game/attackVisuals';

interface CardsLibraryViewProps {
  cards: CardData[];
  cachedArtMap: Record<string, string>;
  onRegenerateArt: (key: string, prompt: string) => Promise<void>;
  onUploadArtKey?: (key: string, dataUrl: string) => Promise<void>;
  onResetArtKey?: (key: string) => Promise<void>;
  onAssignArtKey?: (targetKey: string, url: string) => Promise<void>;
  onBack: () => void;
  onDeleteCustomCard?: (cardId: string) => void;
  /** Persists an edited card (used by APPLY EFFECT TO CARD). */
  onUpdateCard?: (card: CardData) => void;
}

type MainCategory = 'general' | 'art-forge' | 'core-principles';
type GeneralSubTab = 'tutorial' | 'all';
type ArtForgeSubTab =
  | 'arena-art'
  | 'effect-triggers'
  | 'attack-modes'
  | 'target-impacts'
  | 'summon-arts';
type CoreSubTab = 'trigger-abilities' | 'summoned-tokens' | 'combat-rules';

const RARITY_OPTIONS: ('ALL' | RarityTier)[] = [
  'ALL',
  'COMMON',
  'UNCOMMON',
  'RARE',
  'EPIC',
  'LEGENDARY',
];

/** Compact filter chrome cloned from the Battle Deck Builder "manage cards" vault. */
const FILTER_LABEL_CLASS =
  'block text-[9px] font-display font-bold tracking-[0.14em] text-[#b8aa93] mb-1';
const FILTER_INPUT_CLASS =
  'bg-[#141110] border border-[#5b472f] rounded px-2 py-1.5 text-[11px] text-[#f3ead8] placeholder:text-[#7a6c58] focus:outline-none focus:border-amber-400/80';

function elementChipLabel(element: ElementType): string {
  switch (element) {
    case 'POISON / DARK':
      return 'Poison/Dark';
    case 'LIGHTNING':
      return 'Lightning';
    default:
      return element.charAt(0) + element.slice(1).toLowerCase();
  }
}

/** Step 2 of the Effect Triggers forge — the five battlefield attack modes. */
const EFFECT_MODES: {
  id: EffectModeId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClass: string;
}[] = [
  { id: 'strike', label: 'STRIKE MODE', icon: Sword, iconClass: 'text-rose-400' },
  { id: 'heal', label: 'HEALING MODE', icon: Heart, iconClass: 'text-emerald-400' },
  { id: 'shield', label: 'SHIELD MODE', icon: Shield, iconClass: 'text-sky-400' },
  { id: 'lightning', label: 'LIGHTNING BLAST', icon: Zap, iconClass: 'text-sky-300' },
  { id: 'curse', label: 'CURSE MODE', icon: Skull, iconClass: 'text-purple-400' },
];

/**
 * Step 4 — trigger duration: any whole second from 1s to 20s, or ∞ (infinite).
 * ∞ is always the default, both for a fresh forge and for cards saved without a recipe.
 */
const MIN_DURATION_SECONDS = 1;
const MAX_DURATION_SECONDS = 20;
const DEFAULT_DURATION_SECONDS = 5;
const DEFAULT_INFINITE_DURATION = true;
/** Slider tick buttons under the duration slider. */
const DURATION_TICKS = [1, 5, 10, 15, 20];

/** Clamp a stored recipe value (ms) onto the 1s … 20s slider. */
function secondsOf(ms: number | null): number {
  if (ms === null) return DEFAULT_DURATION_SECONDS;
  const seconds = Math.round(ms / 1000);
  return Math.min(MAX_DURATION_SECONDS, Math.max(MIN_DURATION_SECONDS, seconds));
}

const ARENA_ART_ASSETS = [
  {
    key: 'card-back',
    title: 'Card Back',
    subtitle: 'Opponent hand & face-down dragon crest card back',
    fallbackUrl: BUNDLED_ART_URLS.cardBack,
    frameAspect: 'aspect-[3/4] max-w-[170px]',
  },
  {
    key: 'deck-enemy',
    title: 'Enemy Deck Pile',
    subtitle: 'Charred ironwood & fiery amber opponent deck crest',
    fallbackUrl: BUNDLED_ART_URLS.deckEnemy,
    frameAspect: 'aspect-[3/4] max-w-[170px]',
  },
  {
    key: 'deck-player',
    title: 'Player Deck Pile',
    subtitle: 'Weathered bronze & luminous sapphire rune deck crest',
    fallbackUrl: BUNDLED_ART_URLS.deckPlayer,
    frameAspect: 'aspect-[3/4] max-w-[170px]',
  },
  {
    key: 'graveyard-pile',
    title: 'Graveyard Tomb',
    subtitle: 'Gothic carved skull stone slab with dark violet mist',
    fallbackUrl: BUNDLED_ART_URLS.graveyardPile,
    frameAspect: 'aspect-[3/4] max-w-[170px]',
  },
  {
    key: 'bg-arena',
    title: 'Battlefield Cavern Backdrop',
    subtitle: 'Dark underground arena stone floor & rim-lit cavern',
    fallbackUrl: BUNDLED_ART_URLS.arenaBg,
    frameAspect: 'aspect-video w-full',
  },
  {
    key: 'bg-menu',
    title: 'Main Menu Dragon Backdrop',
    subtitle: 'Title screen crystal-horned shadow beast artwork',
    fallbackUrl: BUNDLED_ART_URLS.menuBg,
    frameAspect: 'aspect-video w-full',
  },
] as const;

export const CardsLibraryView: React.FC<CardsLibraryViewProps> = ({
  cards,
  cachedArtMap,
  onRegenerateArt,
  onUploadArtKey,
  onResetArtKey,
  onAssignArtKey,
  onBack,
  onDeleteCustomCard,
  onUpdateCard,
}) => {
  const [mainCategory, setMainCategory] = useState<MainCategory>('art-forge');
  const [generalSubTab, setGeneralSubTab] = useState<GeneralSubTab>('tutorial');
  const [artForgeSubTab, setArtForgeSubTab] = useState<ArtForgeSubTab>('arena-art');
  const [coreSubTab, setCoreSubTab] = useState<CoreSubTab>('trigger-abilities');

  const [tutorialCardId, setTutorialCardId] = useState<string>(
    cards[0]?.id || 'card-shadow-fiend'
  );
  const [tutorialEffectOpen, setTutorialEffectOpen] = useState(false);
  const [regenBusyKey, setRegenBusyKey] = useState<string | null>(null);
  const [regenError, setRegenError] = useState<string | null>(null);
  const [modifyingAsset, setModifyingAsset] = useState<{
    key: string;
    title: string;
    prompt: string;
  } | null>(null);

  const [customCardBackKeys, setCustomCardBackKeys] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('saved_custom_card_back_keys');
      if (raw) return JSON.parse(raw);
    } catch {}
    return [];
  });

  const [assigningCardBack, setAssigningCardBack] = useState<{
    key: string;
    title: string;
    src: string;
  } | null>(null);

  const handleAddNewCardBack = () => {
    soundEngine.playClick();
    const newKey = `card-back-custom-${Date.now()}`;
    setModifyingAsset({
      key: newKey,
      title: 'New Custom Card Back',
      prompt: 'Dark fantasy ornate trading card back featuring dragon crest and golden runic filigree',
    });
  };

  // Filters for Show All Cards
  const [searchQuery, setSearchQuery] = useState('');
  const [rarityFilter, setRarityFilter] = useState<'ALL' | RarityTier>('ALL');
  const [elementFilter, setElementFilter] = useState<'ALL' | ElementType>('ALL');
  const [inspectedCard, setInspectedCard] = useState<CardData | null>(null);

  const tutorialCard =
    cards.find((c) => c.id === tutorialCardId) || cards[0];

  const filteredCards = useMemo(() => {
    return cards.filter((c) => {
      if (rarityFilter !== 'ALL' && c.rarity !== rarityFilter) return false;
      if (elementFilter !== 'ALL' && c.element !== elementFilter) return false;
      if (
        searchQuery.trim() &&
        !c.name.toLowerCase().includes(searchQuery.trim().toLowerCase()) &&
        !c.effectText.toLowerCase().includes(searchQuery.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [cards, rarityFilter, elementFilter, searchQuery]);

  // ================= EFFECT TRIGGERS → 1. SELECT CARD =================
  // Independent filter state so this panel never fights the "ALL CARDS" tab.
  const [effectSearch, setEffectSearch] = useState('');
  const [effectElement, setEffectElement] = useState<'ALL' | ElementType>('ALL');
  const [effectRarity, setEffectRarity] = useState<'ALL' | RarityTier>('ALL');
  const [effectPowerMin, setEffectPowerMin] = useState('0');
  const [effectPowerMax, setEffectPowerMax] = useState('100');
  const [effectAttackMin, setEffectAttackMin] = useState('0');
  const [effectAttackMax, setEffectAttackMax] = useState('1000');
  const [selectedEffectCardId, setSelectedEffectCardId] = useState<string | null>(
    () => cards[0]?.id ?? null
  );
  const [effectModeId, setEffectModeId] = useState<EffectModeId | null>(null);
  const [visualArtId, setVisualArtId] = useState<VisualArtId>('none');
  /** Artwork remembered per effect mode for the selected card — survives mode switches. */
  const [artByMode, setArtByMode] = useState<EffectArtByMode>({});

  // ---- Step 4: duration, preview and apply ----
  /** Trigger duration per effect mode (null = ∞). Each effect keeps its own. */
  const [durationByMode, setDurationByMode] = useState<EffectDurationByMode>({});
  const [applyNotice, setApplyNotice] = useState<string | null>(null);
  const [previewToken, setPreviewToken] = useState(0);
  const [previewing, setPreviewing] = useState(false);
  const [effectPreviewModalOpen, setEffectPreviewModalOpen] = useState(false);
  const previewTimerRef = useRef<number | null>(null);

  /** `null` = infinite: the visual keeps playing instead of stopping on a timer. */
  /** Duration of the effect picked in step 2 (null = ∞). */
  const modeDurationMs = effectModeId ? durationByMode[effectModeId] ?? null : null;
  const durationMs = modeDurationMs;
  const durationSeconds = secondsOf(modeDurationMs);
  const infiniteDuration = modeDurationMs === null;

  /** Writes a duration onto the effect picked in step 2 only. */
  const setModeDuration = (ms: number | null) => {
    if (!effectModeId) return;
    setDurationByMode((prev) => ({ ...prev, [effectModeId]: ms }));
  };
  const [effectInspect, setEffectInspect] = useState<{ card: CardData; rect: DOMRect } | null>(
    null
  );

  // ================= ATTACK MODES → 1. SELECT CARD =================
  // Independent filter state for the Attack Modes forge.
  const [attackSearch, setAttackSearch] = useState('');
  const [attackElement, setAttackElement] = useState<'ALL' | ElementType>('ALL');
  const [attackRarity, setAttackRarity] = useState<'ALL' | RarityTier>('ALL');
  const [attackPowerMin, setAttackPowerMin] = useState('0');
  const [attackPowerMax, setAttackPowerMax] = useState('100');
  const [attackAttackMin, setAttackAttackMin] = useState('0');
  const [attackAttackMax, setAttackAttackMax] = useState('1000');
  const [selectedAttackCardId, setSelectedAttackCardId] = useState<string | null>(() =>
    cards[0]?.id ?? null
  );
  const [attackModeId, setAttackModeId] = useState<EffectModeId | null>(null);
  const [attackArtId, setAttackArtId] = useState<AttackArtId>('element');
  /** Attack projectile art remembered per attack mode for the selected card. */
  const [attackArtByMode, setAttackArtByMode] = useState<Partial<Record<EffectModeId, AttackArtId>>>(
    {}
  );

  const [attackApplyNotice, setAttackApplyNotice] = useState<string | null>(null);
  const [attackPreviewModalOpen, setAttackPreviewModalOpen] = useState(false);

  const attackElements = useMemo(() => {
    const seen: ElementType[] = [];
    for (const c of cards) if (!seen.includes(c.element)) seen.push(c.element);
    return seen;
  }, [cards]);

  const filteredAttackCards = useMemo(() => {
    const q = attackSearch.trim().toLowerCase();
    const pMin = Number(attackPowerMin) || 0;
    const pMax = attackPowerMax === '' ? 100 : Number(attackPowerMax) || 100;
    const aMin = Number(attackAttackMin) || 0;
    const aMax = attackAttackMax === '' ? 1000 : Number(attackAttackMax) || 1000;
    return cards.filter((c) => {
      if (attackElement !== 'ALL' && c.element !== attackElement) return false;
      if (attackRarity !== 'ALL' && c.rarity !== attackRarity) return false;
      if (c.power < pMin || c.power > pMax) return false;
      if (c.attack < aMin || c.attack > aMax) return false;
      if (q && !`${c.name} ${c.effectText} ${c.element} ${c.rarity}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [
    cards,
    attackSearch,
    attackElement,
    attackRarity,
    attackPowerMin,
    attackPowerMax,
    attackAttackMin,
    attackAttackMax,
  ]);

  const selectedAttackCard = useMemo(
    () => cards.find((c) => c.id === selectedAttackCardId) ?? null,
    [cards, selectedAttackCardId]
  );

  const activeAttackMode = useMemo(
    () => EFFECT_MODES.find((m) => m.id === attackModeId) ?? null,
    [attackModeId]
  );

  const activeAttackArtOption = useMemo(
    () => ATTACK_ART_OPTIONS.find((o) => o.id === attackArtId) ?? ATTACK_ART_OPTIONS[0],
    [attackArtId]
  );

  const resolvedAttackPreview = useMemo(
    () => attackArtSpec(attackArtId, selectedAttackCard?.element ?? 'DARK'),
    [attackArtId, selectedAttackCard?.element]
  );

  const attackSavedOnCard = useMemo(() => {
    if (!selectedAttackCard) return false;
    const savedArt =
      (attackModeId && selectedAttackCard.attackArtByMode?.[attackModeId]) ||
      selectedAttackCard.attackArt ||
      'element';
    const modeMatches = !attackModeId || selectedAttackCard.attackMode === attackModeId;
    return modeMatches && savedArt === attackArtId;
  }, [selectedAttackCard, attackModeId, attackArtId]);

  const clearAttackFilters = () => {
    soundEngine.playClick();
    setAttackSearch('');
    setAttackElement('ALL');
    setAttackRarity('ALL');
    setAttackPowerMin('0');
    setAttackPowerMax('100');
    setAttackAttackMin('0');
    setAttackAttackMax('1000');
  };

  // Load saved attack mode and attack beam art when card selection changes.
  useEffect(() => {
    const card = cards.find((c) => c.id === selectedAttackCardId);
    const mode = card?.attackMode ?? null;
    setAttackModeId(mode);
    const savedByMode = card?.attackArtByMode ?? {};
    setAttackArtByMode(savedByMode);
    const initialArt: AttackArtId = (mode && savedByMode[mode]) || card?.attackArt || 'element';
    setAttackArtId(initialArt);
    setAttackPreviewModalOpen(false);
  }, [selectedAttackCardId, cards]);

  useEffect(() => {
    setAttackApplyNotice(null);
  }, [selectedAttackCardId, attackModeId, attackArtId]);

  const handleAttackPlayPreview = () => {
    soundEngine.playClick();
    if (!selectedAttackCard) {
      setAttackApplyNotice('Pick a card in step 1 first.');
      return;
    }
    setAttackPreviewModalOpen(true);
  };

  const handleAttackApply = () => {
    soundEngine.playClick();
    if (!selectedAttackCard) {
      setAttackApplyNotice('Pick a card in step 1 first.');
      return;
    }
    const nextAttackArtByMode: Partial<Record<EffectModeId, AttackArtId>> = {
      ...attackArtByMode,
      ...(activeAttackMode ? { [activeAttackMode.id]: attackArtId } : {}),
    };
    setAttackArtByMode(nextAttackArtByMode);
    onUpdateCard?.({
      ...selectedAttackCard,
      ...(activeAttackMode ? { attackMode: activeAttackMode.id } : {}),
      attackArt: attackArtId,
      attackArtByMode: nextAttackArtByMode,
    });
    setAttackApplyNotice(
      `Applied ${
        activeAttackMode ? `${activeAttackMode.label} · ` : ''
      }${activeAttackArtOption.label} to ${selectedAttackCard.name}.`
    );
  };

  const effectElements = useMemo(() => {
    const seen: ElementType[] = [];
    for (const c of cards) if (!seen.includes(c.element)) seen.push(c.element);
    return seen;
  }, [cards]);

  const filteredEffectCards = useMemo(() => {
    const q = effectSearch.trim().toLowerCase();
    const pMin = Number(effectPowerMin) || 0;
    const pMax = effectPowerMax === '' ? 100 : Number(effectPowerMax) || 100;
    const aMin = Number(effectAttackMin) || 0;
    const aMax = effectAttackMax === '' ? 1000 : Number(effectAttackMax) || 1000;
    return cards.filter((c) => {
      if (effectElement !== 'ALL' && c.element !== effectElement) return false;
      if (effectRarity !== 'ALL' && c.rarity !== effectRarity) return false;
      if (c.power < pMin || c.power > pMax) return false;
      if (c.attack < aMin || c.attack > aMax) return false;
      if (q && !`${c.name} ${c.effectText} ${c.element} ${c.rarity}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [
    cards,
    effectSearch,
    effectElement,
    effectRarity,
    effectPowerMin,
    effectPowerMax,
    effectAttackMin,
    effectAttackMax,
  ]);

  const selectedEffectCard = useMemo(
    () => cards.find((c) => c.id === selectedEffectCardId) ?? null,
    [cards, selectedEffectCardId]
  );

  const activeEffectMode = useMemo(
    () => EFFECT_MODES.find((m) => m.id === effectModeId) ?? null,
    [effectModeId]
  );

  /** Swatch set for the mode picked in step 2 — empty until an effect is chosen. */
  const visualArtOptions = useMemo(
    () => visualArtOptionsFor(effectModeId),
    [effectModeId]
  );

  const activeVisualArt = useMemo(
    () => visualArtOptions.find((o) => o.id === visualArtId) ?? null,
    [visualArtOptions, visualArtId]
  );

  /** The aura only paints while the chosen artwork actually belongs to the active mode. */
  const activeAura = activeVisualArt?.aura
    ? { ...activeVisualArt.aura, art: activeVisualArt.gradient }
    : null;
  const showVisualAura = activeAura !== null;

  const durationLabel = durationMs === null ? '∞ INFINITE' : `${durationSeconds}s`;

  /** True once the active mode's art & duration on screen match what is stored on the selected card. */
  const savedArtForActiveMode = activeEffectMode
    ? selectedEffectCard?.effectArtByMode?.[activeEffectMode.id] ??
      (selectedEffectCard?.effectTrigger?.mode === activeEffectMode.id
        ? selectedEffectCard.effectTrigger.visualArt
        : undefined)
    : undefined;
  const savedDurationForActiveMode = activeEffectMode
    ? effectDurationForMode(selectedEffectCard, activeEffectMode.id)
    : null;
  const recipeSavedOnCard = Boolean(
    selectedEffectCard &&
      activeEffectMode &&
      savedArtForActiveMode !== undefined &&
      savedArtForActiveMode === visualArtId &&
      savedDurationForActiveMode === durationMs
  );

  // Every card keeps its own recipe: picking a card in step 1 restores steps 2-4.
  useEffect(() => {
    const card = cards.find((c) => c.id === selectedEffectCardId);
    const recipe = card?.effectTrigger;
    const mode = recipe?.mode ?? null;
    setEffectModeId(mode);
    // Remember the artwork saved for every mode of this card, then show the active one.
    const seeded = sanitizeArtByMode(card?.effectArtByMode);
    if (recipe && isVisualArtForMode(mode, recipe.visualArt)) {
      seeded[recipe.mode] = recipe.visualArt;
    }
    setArtByMode(seeded);
    setVisualArtId(mode && seeded[mode] ? seeded[mode] : 'none');
    // ∞ is the default for cards saved without a recipe; a finite save clamps onto 1s…20s.
    // Each effect keeps its own duration: seed every saved one, then fall back to the recipe.
    const seededDurations: EffectDurationByMode = { ...(card?.effectDurationByMode ?? {}) };
    if (recipe && seededDurations[recipe.mode] === undefined) {
      seededDurations[recipe.mode] = recipe.durationMs;
    }
    setDurationByMode(seededDurations);
    setPreviewing(false);
    if (previewTimerRef.current !== null) window.clearTimeout(previewTimerRef.current);
    // Intentionally keyed on the card only — editing steps 2-4 must not re-hydrate.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEffectCardId]);

  // Any change to the recipe invalidates the confirmation message from APPLY.
  useEffect(() => {
    setApplyNotice(null);
  }, [selectedEffectCardId, effectModeId, visualArtId, durationSeconds, infiniteDuration]);

  // Stop the preview timer if the forge unmounts mid-play.
  useEffect(
    () => () => {
      if (previewTimerRef.current !== null) window.clearTimeout(previewTimerRef.current);
    },
    []
  );

  /**
   * Toggles the aura preview on the panel 3 card. A finite duration auto-stops;
   * ∞ keeps playing until it is stopped or the forge unmounts.
   */
  const handleTogglePreview = () => {
    soundEngine.playClick();
    if (!selectedEffectCard) {
      setApplyNotice('Pick a card in step 1 first.');
      return;
    }
    if (!activeEffectMode) {
      setApplyNotice('Choose an effect in step 2 first.');
      return;
    }
    setEffectPreviewModalOpen(true);
  };

  const handleApplyEffect = () => {
    soundEngine.playClick();
    if (!selectedEffectCard) {
      setApplyNotice('Pick a card in step 1 first.');
      return;
    }
    if (!activeEffectMode) {
      setApplyNotice('Choose an effect in step 2 first.');
      return;
    }
    const recipe: EffectTriggerRecipe = {
      mode: activeEffectMode.id,
      visualArt: visualArtId,
      durationMs,
    };
    // Store the artwork of every effect, not just the active one, so switching
    // modes in step 2 can bring each of them back.
    const nextArtByMode: EffectArtByMode = {
      ...artByMode,
      [activeEffectMode.id]: visualArtId,
    };
    // Every effect stores its own duration alongside its artwork.
    const nextDurationByMode: EffectDurationByMode = {
      ...durationByMode,
      [activeEffectMode.id]: durationMs,
    };
    setArtByMode(nextArtByMode);
    setDurationByMode(nextDurationByMode);
    onUpdateCard?.({
      ...selectedEffectCard,
      effectTrigger: recipe,
      effectArtByMode: nextArtByMode,
      effectDurationByMode: nextDurationByMode,
    });
    setApplyNotice(
      `Applied ${activeEffectMode.label} · ${activeVisualArt?.label ?? 'NO VISUAL ARTWORK'} · ` +
        `${durationLabel} to ${selectedEffectCard.name}.`
    );
  };

  const clearEffectFilters = () => {
    soundEngine.playClick();
    setEffectSearch('');
    setEffectElement('ALL');
    setEffectRarity('ALL');
    setEffectPowerMin('0');
    setEffectPowerMax('100');
    setEffectAttackMin('0');
    setEffectAttackMax('1000');
  };

  // Keep the hover preview on screen: prefer the right side, flip near the edge.
  const inspectStyle = (rect: DOMRect) => {
    const popW = 240;
    const popH = 320;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    let left = rect.right + 14;
    if (left + popW > vw - 10) left = rect.left - popW - 14;
    if (left < 10) left = Math.max(10, Math.min(vw - popW - 10, rect.left));
    const top = Math.max(10, Math.min(rect.top - 16, vh - popH - 10));
    return { left, top };
  };

  const handleRandomTutorialCard = () => {
    soundEngine.playClick();
    if (cards.length <= 1) return;
    const pool = cards.filter((c) => c.id !== tutorialCard?.id);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) setTutorialCardId(pick.id);
  };

  const handleRegenCardArt = async (card: CardData) => {
    soundEngine.playClick();
    setRegenError(null);
    setRegenBusyKey(card.artKey);
    try {
      await onRegenerateArt(
        card.artKey,
        `Dark fantasy trading card portrait of ${card.name} (${card.element}), ${card.effectText}`
      );
    } catch (err) {
      setRegenError(err instanceof Error ? err.message : 'Failed to regenerate art.');
    } finally {
      setRegenBusyKey(null);
    }
  };

  const handleRegenAssetArt = async (key: string, title: string) => {
    soundEngine.playClick();
    setRegenError(null);
    setRegenBusyKey(key);
    try {
      const prompt = AI_ART_PROMPTS[key]?.prompt || title;
      await onRegenerateArt(key, prompt);
    } catch (err) {
      setRegenError(err instanceof Error ? err.message : `Failed to paint ${title}.`);
    } finally {
      setRegenBusyKey(null);
    }
  };

  const handleRegenAssetArtWithPrompt = async (key: string, prompt: string) => {
    soundEngine.playClick();
    setRegenError(null);
    setRegenBusyKey(key);
    try {
      await onRegenerateArt(key, prompt);
      if (key.startsWith('card-back-custom-') && !customCardBackKeys.includes(key)) {
        const updated = [...customCardBackKeys, key];
        setCustomCardBackKeys(updated);
        localStorage.setItem('saved_custom_card_back_keys', JSON.stringify(updated));
      }
    } catch (err) {
      setRegenError(err instanceof Error ? err.message : 'Failed to paint asset art.');
    } finally {
      setRegenBusyKey(null);
    }
  };

  // ================= SUMMONING ARTS → 1. SELECT CARD =================
  const [summonSearch, setSummonSearch] = useState('');
  const [selectedSummonCardId, setSelectedSummonCardId] = useState<string | null>(
    () => cards[0]?.id ?? null
  );
  const [summonArtId, setSummonArtId] = useState<SummonArtId>('element');
  const [summonNotice, setSummonNotice] = useState<string | null>(null);
  const [summonPreviewModalOpen, setSummonPreviewModalOpen] = useState(false);

  const filteredSummonCards = useMemo(() => {
    const q = summonSearch.trim().toLowerCase();
    return cards.filter((c) => {
      if (!q) return true;
      return `${c.name} ${c.effectText} ${c.element} ${c.rarity}`.toLowerCase().includes(q);
    });
  }, [cards, summonSearch]);

  const selectedSummonCard = useMemo(
    () => cards.find((c) => c.id === selectedSummonCardId) ?? null,
    [cards, selectedSummonCardId]
  );

  const activeSummonArt = useMemo(
    () => SUMMON_ART_OPTIONS.find((o) => o.id === summonArtId) ?? SUMMON_ART_OPTIONS[0],
    [summonArtId]
  );

  /** Ring colours previewed in panel 3 — ELEMENTAL follows the selected card. */
  const summonPreviewColors = summonArtColors(
    activeSummonArt.id,
    selectedSummonCard?.element ?? 'DARK'
  );

  const summonSavedOnCard = Boolean(
    selectedSummonCard && (selectedSummonCard.summonArt ?? 'element') === summonArtId
  );

  // Picking a card in step 1 loads the summon art it already wears.
  useEffect(() => {
    const card = cards.find((c) => c.id === selectedSummonCardId);
    setSummonArtId(card?.summonArt ?? 'element');
    setSummonNotice(null);
    // Keyed on the card only — choosing an art must not reload the card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSummonCardId]);

  useEffect(() => {
    setSummonNotice(null);
  }, [summonArtId]);

  const handleSummonPlayPreview = () => {
    soundEngine.playClick();
    if (!selectedSummonCard) {
      setSummonNotice('Pick a card in step 1 first.');
      return;
    }
    setSummonPreviewModalOpen(true);
  };
  const handleApplySummonArt = () => {
    soundEngine.playClick();
    if (!selectedSummonCard) {
      setSummonNotice('Pick a card in step 1 first.');
      return;
    }
    onUpdateCard?.({ ...selectedSummonCard, summonArt: summonArtId });
    setSummonNotice(
      `Applied ${activeSummonArt.label} summon art to ${selectedSummonCard.name}.`
    );
  };

  /** Back to the card's own element colours. */
  const handleResetSummonArt = () => {
    soundEngine.playClick();
    if (!selectedSummonCard) {
      setSummonNotice('Pick a card in step 1 first.');
      return;
    }
    onUpdateCard?.({ ...selectedSummonCard, summonArt: undefined });
    setSummonArtId('element');
    setSummonNotice(`${selectedSummonCard.name} now uses its own element colours.`);
  };

  const handleFileUpload = (key: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUploadArtKey) return;
    setRegenError(null);
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        try {
          await onUploadArtKey(key, reader.result);
          soundEngine.playCardOverlay();
        } catch {
          setRegenError('Failed to save uploaded artwork.');
        }
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="min-h-[100dvh] w-full overflow-x-hidden bg-[#0d1016] text-[#f3ead8] flex flex-col">
      {/* Top Header Bar */}
      <div className="border-b border-[#5b472f] bg-[#171311] px-4 sm:px-6 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onBack();
            }}
            className="btn-bronze-stone px-3.5 sm:px-4 py-2 rounded-md flex items-center gap-2 text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-2xl font-bold tracking-wider text-[#f3cf88] truncate">
              CARDS LIBRARIES
            </h1>
            <p className="text-[11px] sm:text-xs text-[#b5a58d]">
              {cards.length} Total Cards · Tutorial Guide &amp; Full Collection
            </p>
          </div>
        </div>

        {/* Top 3 Main Category Cards (Matching User Mockup) */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setMainCategory('art-forge');
            }}
            className={`px-4 py-2 rounded-lg font-display text-xs sm:text-sm font-bold tracking-wider flex items-center gap-2 cursor-pointer transition-all border ${
              mainCategory === 'art-forge'
                ? 'bg-gradient-to-b from-[#4a3620] to-[#241a10] border-amber-400 text-amber-200 shadow-[0_0_15px_rgba(251,191,36,0.4)]'
                : 'bg-[#181310] border-[#5a442e] text-[#a99a82] hover:border-[#8f6e43] hover:text-[#d6c4a8]'
            }`}
          >
            <Palette className="w-4 h-4 text-amber-300" />
            ART &amp; ARENA FORGE
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setMainCategory('core-principles');
            }}
            className={`px-4 py-2 rounded-lg font-display text-xs sm:text-sm font-bold tracking-wider flex items-center gap-2 cursor-pointer transition-all border ${
              mainCategory === 'core-principles'
                ? 'bg-gradient-to-b from-[#4a3620] to-[#241a10] border-amber-400 text-amber-200 shadow-[0_0_15px_rgba(251,191,36,0.4)]'
                : 'bg-[#181310] border-[#5a442e] text-[#a99a82] hover:border-[#8f6e43] hover:text-[#d6c4a8]'
            }`}
          >
            <Cog className="w-4 h-4 text-amber-300" />
            CORE PRINCIPLES
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setMainCategory('general');
            }}
            className={`px-4 py-2 rounded-lg font-display text-xs sm:text-sm font-bold tracking-wider flex items-center gap-2 cursor-pointer transition-all border ${
              mainCategory === 'general'
                ? 'bg-gradient-to-b from-[#4a3620] to-[#241a10] border-amber-400 text-amber-200 shadow-[0_0_15px_rgba(251,191,36,0.4)]'
                : 'bg-[#181310] border-[#5a442e] text-[#a99a82] hover:border-[#8f6e43] hover:text-[#d6c4a8]'
            }`}
          >
            <BookOpen className="w-4 h-4 text-amber-300" />
            GENERAL ARCHIVES
          </button>

        </div>
      </div>

      {/* Sub-Navigation Bar matching Mockup */}
      <div className="bg-[#120f0d] border-b border-[#433120] px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-2">
        {mainCategory === 'general' && (
          <>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setGeneralSubTab('tutorial');
              }}
              className={`px-4 py-1.5 rounded font-display text-xs font-bold tracking-wider flex items-center gap-2 cursor-pointer transition-all ${
                generalSubTab === 'tutorial'
                  ? 'btn-bronze-gold text-amber-100 shadow'
                  : 'btn-bronze-stone text-[#cfc2ab]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              TUTORIAL GUIDE
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setGeneralSubTab('all');
              }}
              className={`px-4 py-1.5 rounded font-display text-xs font-bold tracking-wider flex items-center gap-2 cursor-pointer transition-all ${
                generalSubTab === 'all'
                  ? 'btn-bronze-gold text-amber-100 shadow'
                  : 'btn-bronze-stone text-[#cfc2ab]'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
              ALL CARDS ({cards.length})
            </button>
          </>
        )}

        {mainCategory === 'art-forge' && (
          <>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setArtForgeSubTab('arena-art');
              }}
              className={`px-4 py-1.5 rounded font-display text-xs font-bold tracking-wider flex items-center gap-2 cursor-pointer transition-all ${
                artForgeSubTab === 'arena-art'
                  ? 'btn-bronze-gold text-amber-100 shadow'
                  : 'btn-bronze-stone text-[#cfc2ab]'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              ARENA &amp; PILE ARTWORK
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setArtForgeSubTab('effect-triggers');
              }}
              className={`px-4 py-1.5 rounded font-display text-xs font-bold tracking-wider flex items-center gap-2 cursor-pointer transition-all ${
                artForgeSubTab === 'effect-triggers'
                  ? 'btn-bronze-gold text-amber-100 shadow'
                  : 'btn-bronze-stone text-[#cfc2ab]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              EFFECT TRIGGERS
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setArtForgeSubTab('attack-modes');
              }}
              className={`px-4 py-1.5 rounded font-display text-xs font-bold tracking-wider flex items-center gap-2 cursor-pointer transition-all ${
                artForgeSubTab === 'attack-modes'
                  ? 'btn-bronze-gold text-amber-100 shadow'
                  : 'btn-bronze-stone text-[#cfc2ab]'
              }`}
            >
              <Sword className="w-3.5 h-3.5" />
              ATTACK MODES
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setArtForgeSubTab('target-impacts');
              }}
              className={`px-4 py-1.5 rounded font-display text-xs font-bold tracking-wider flex items-center gap-2 cursor-pointer transition-all ${
                artForgeSubTab === 'target-impacts'
                  ? 'btn-bronze-gold text-amber-100 shadow'
                  : 'btn-bronze-stone text-[#cfc2ab]'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              TARGET IMPACTS
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setArtForgeSubTab('summon-arts');
              }}
              className={`px-4 py-1.5 rounded font-display text-xs font-bold tracking-wider flex items-center gap-2 cursor-pointer transition-all ${
                artForgeSubTab === 'summon-arts'
                  ? 'btn-bronze-gold text-amber-100 shadow'
                  : 'btn-bronze-stone text-[#cfc2ab]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              SUMMONING ARTS
            </button>
          </>
        )}

        {mainCategory === 'core-principles' && (
          <>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setCoreSubTab('trigger-abilities');
              }}
              className={`px-4 py-1.5 rounded font-display text-xs font-bold tracking-wider flex items-center gap-2 cursor-pointer transition-all ${
                coreSubTab === 'trigger-abilities'
                  ? 'btn-bronze-gold text-amber-100 shadow'
                  : 'btn-bronze-stone text-[#cfc2ab]'
              }`}
            >
              <Skull className="w-3.5 h-3.5 text-purple-300" />
              TRIGGER ABILITIES
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setCoreSubTab('summoned-tokens');
              }}
              className={`px-4 py-1.5 rounded font-display text-xs font-bold tracking-wider flex items-center gap-2 cursor-pointer transition-all ${
                coreSubTab === 'summoned-tokens'
                  ? 'btn-bronze-gold text-amber-100 shadow'
                  : 'btn-bronze-stone text-[#cfc2ab]'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-sky-300" />
              SUMMONED TOKENS
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setCoreSubTab('combat-rules');
              }}
              className={`px-4 py-1.5 rounded font-display text-xs font-bold tracking-wider flex items-center gap-2 cursor-pointer transition-all ${
                coreSubTab === 'combat-rules'
                  ? 'btn-bronze-gold text-amber-100 shadow'
                  : 'btn-bronze-stone text-[#cfc2ab]'
              }`}
            >
              <Shield className="w-3.5 h-3.5 text-emerald-300" />
              COMBAT RULES
            </button>
          </>
        )}
      </div>

      {/* Main Content Area */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* ================= GENERAL ARCHIVES ================= */}
        {mainCategory === 'general' && generalSubTab === 'tutorial' && tutorialCard && (
          <div className="space-y-8">
            <div className="fantasy-panel rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <HelpCircle className="w-6 h-6 text-amber-300 shrink-0" />
                <div>
                  <h2 className="font-display text-lg font-bold tracking-wider text-[#f5d28c]">
                    TUTORIAL SHOW: CARD ANATOMY &amp; POWER-UP SOCKETS
                  </h2>
                  <p className="text-sm text-[#c8b99f]">
                    Click the small Rarity gem at the bottom-center of the card to toggle its semi-transparent Card Effect Overlay.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <label htmlFor="tutorial-card-select" className="text-xs font-semibold text-[#cbb89a]">
                  Showcase Card:
                </label>
                <select
                  id="tutorial-card-select"
                  value={tutorialCard.id}
                  onChange={(e) => setTutorialCardId(e.target.value)}
                  className="fantasy-inset rounded-md px-3 py-2 text-sm text-[#f3ead8] focus:outline-none focus:ring-2 focus:ring-amber-400"
                >
                  {cards.map((c) => (
                    <option key={c.id} value={c.id} className="bg-[#181412]">
                      {c.name} ({c.rarity})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleRandomTutorialCard}
                  className="btn-bronze-stone px-3.5 py-2 rounded-md flex items-center gap-1.5 text-xs font-bold tracking-wider cursor-pointer whitespace-nowrap"
                >
                  <Shuffle className="w-3.5 h-3.5 text-amber-300" />
                  Random
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-5 flex flex-col items-center fantasy-panel rounded-xl p-6">
                <div className="mb-3 inline-flex items-center gap-2 px-4 py-1.5 rounded-md bg-[#181412] border border-[#7c613d] text-xs font-display font-bold tracking-wider text-amber-200">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  CLICK RARITY GEM TO PREVIEW EFFECT
                </div>

                <GameCard
                  card={tutorialCard}
                  cachedArtMap={cachedArtMap}
                  socketLayout="none"
                  effectOpen={tutorialEffectOpen}
                  onToggleEffect={() => setTutorialEffectOpen((v) => !v)}
                />

                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playCardOverlay();
                      setTutorialEffectOpen((v) => !v);
                    }}
                    className="btn-bronze-purple px-5 py-2 rounded-md text-xs font-display font-bold tracking-wider cursor-pointer"
                  >
                    {tutorialEffectOpen ? 'Hide Effect Overlay' : 'Show Effect Overlay'}
                  </button>
                  <button
                    type="button"
                    disabled={regenBusyKey === tutorialCard.artKey}
                    onClick={() => handleRegenCardArt(tutorialCard)}
                    className="btn-bronze-gold px-4 py-2 rounded-md text-xs font-display font-bold tracking-wider cursor-pointer disabled:opacity-50"
                  >
                    {regenBusyKey === tutorialCard.artKey ? 'Painting AI Art...' : 'Regenerate Art'}
                  </button>
                </div>
                {regenError && (
                  <p className="mt-2 text-xs text-rose-300 text-center max-w-xs">{regenError}</p>
                )}
              </div>

              <div className="lg:col-span-7 space-y-6">
                <div className="fantasy-panel rounded-xl p-6">
                  <h3 className="font-display text-lg font-bold tracking-wider text-[#f5d28c] mb-4">
                    CARD ANATOMY BREAKDOWN
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div className="fantasy-inset rounded-lg p-3.5">
                      <div className="font-display text-xs font-bold text-amber-300 mb-1">
                        1. TOP-LEFT · NAME &amp; TYPE
                      </div>
                      <p className="text-[#d6c9b2]">
                        Displays the Element Emblem, Card Name (<strong>{tutorialCard.name}</strong>), and Element/Type (<strong>{tutorialCard.element}</strong>).
                      </p>
                    </div>
                    <div className="fantasy-inset rounded-lg p-3.5">
                      <div className="font-display text-xs font-bold text-sky-300 mb-1">
                        2. TOP-RIGHT · POWER (0–100)
                      </div>
                      <p className="text-[#d6c9b2]">
                        Overall power rating from 0 to 100 (currently <strong className="tabular-nums">{tutorialCard.power}</strong>), scaling ability potency.
                      </p>
                    </div>
                    <div className="fantasy-inset rounded-lg p-3.5">
                      <div className="font-display text-xs font-bold text-rose-300 mb-1">
                        3. BOTTOM · ATTACK &amp; HEALTH (0–1000)
                      </div>
                      <p className="text-[#d6c9b2]">
                        Sword icon shows Attack (<strong className="tabular-nums">{tutorialCard.attack}</strong>); Heart icon shows Health (<strong className="tabular-nums">{tutorialCard.health}</strong>).
                      </p>
                    </div>
                    <div className="fantasy-inset rounded-lg p-3.5">
                      <div className="font-display text-xs font-bold text-purple-300 mb-1">
                        4. BOTTOM-CENTER · RARITY GEM
                      </div>
                      <p className="text-[#d6c9b2]">
                        5 Rarity tiers (Common to Legendary). Click the gem anytime to reveal the semi-transparent Card Effect Overlay.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="fantasy-panel rounded-xl p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-display text-lg font-bold tracking-wider text-[#f5d28c]">
                      CARD POWER-UPS (MAX 5)
                    </h3>
                    <span className="font-mono-nums text-xs font-bold text-amber-200">
                      POWER UP SOCKETS ({tutorialCard.sockets.length}/5)
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {tutorialCard.sockets.map((socketId, idx) => {
                      const def = POWER_SOCKETS[socketId];
                      return (
                        <div
                          key={`${socketId}-${idx}`}
                          className="fantasy-inset rounded-lg p-3 flex flex-col items-center text-center gap-2"
                        >
                          <PowerSocketIcon socketId={socketId} size="lg" />
                          <div className="font-display text-xs font-bold text-[#f3ead8]">
                            {def.name}
                          </div>
                          <div className="text-[11px] font-semibold text-amber-300">
                            {def.shortLabel}
                          </div>
                          <p className="text-[11px] text-[#b8aa93] leading-snug">
                            {def.effectText}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {mainCategory === 'general' && generalSubTab === 'all' && (
          <div className="space-y-6">
            <div className="fantasy-panel rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="w-4 h-4 text-[#a9987e] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search cards by name or effect..."
                  aria-label="Search cards"
                  className="w-full fantasy-inset rounded-lg pl-9 pr-3 py-2 text-sm text-[#f3ead8] placeholder-[#827460] focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={rarityFilter}
                  onChange={(e) => setRarityFilter(e.target.value as 'ALL' | RarityTier)}
                  aria-label="Filter by rarity"
                  className="fantasy-inset rounded-lg px-3 py-2 text-sm text-[#f3ead8]"
                >
                  <option value="ALL" className="bg-[#181412]">All Rarities</option>
                  <option value="COMMON" className="bg-[#181412]">Common</option>
                  <option value="UNCOMMON" className="bg-[#181412]">Uncommon</option>
                  <option value="RARE" className="bg-[#181412]">Rare</option>
                  <option value="EPIC" className="bg-[#181412]">Epic</option>
                  <option value="LEGENDARY" className="bg-[#181412]">Legendary</option>
                </select>

                <select
                  value={elementFilter}
                  onChange={(e) => setElementFilter(e.target.value as 'ALL' | ElementType)}
                  aria-label="Filter by element"
                  className="fantasy-inset rounded-lg px-3 py-2 text-sm text-[#f3ead8]"
                >
                  <option value="ALL" className="bg-[#181412]">All Elements</option>
                  <option value="DARK" className="bg-[#181412]">Dark</option>
                  <option value="POISON / DARK" className="bg-[#181412]">Poison / Dark</option>
                  <option value="FIRE" className="bg-[#181412]">Fire</option>
                  <option value="LIGHT" className="bg-[#181412]">Light</option>
                  <option value="LIGHTNING" className="bg-[#181412]">Lightning</option>
                  <option value="FROST" className="bg-[#181412]">Frost</option>
                  <option value="EARTH" className="bg-[#181412]">Earth</option>
                </select>
              </div>
            </div>

            {filteredCards.length === 0 ? (
              <div className="fantasy-panel rounded-xl p-12 text-center">
                <p className="font-display text-lg text-[#d8c8ae]">
                  No cards match your current filters.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 justify-items-center">
                {filteredCards.map((card) => (
                  <div key={card.id} className="flex flex-col items-center gap-2.5">
                    <GameCard card={card} cachedArtMap={cachedArtMap} compact socketLayout="bottom" />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          setInspectedCard(card);
                        }}
                        className="btn-bronze-stone px-3 py-1 rounded text-xs font-semibold cursor-pointer"
                      >
                        Inspect Sockets
                      </button>
                      {card.isCustom && onDeleteCustomCard && (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onDeleteCustomCard(card.id);
                          }}
                          aria-label={`Delete custom card ${card.name}`}
                          className="btn-bronze-crimson px-2.5 py-1 rounded text-xs flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ================= ART & ARENA FORGE ================= */}
        {mainCategory === 'art-forge' && artForgeSubTab === 'arena-art' && (
          <div className="space-y-6">
            <div className="fantasy-panel rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold tracking-wider text-[#f5d28c]">
                  ARENA, CARD BACK, DECK &amp; GRAVEYARD ARTWORK
                </h2>
                <p className="text-sm text-[#c8b99f]">
                  Regenerate dark-fantasy illustrations via Gemini AI or upload custom artwork stored locally across sessions.
                </p>
              </div>
              {regenError && (
                <p className="text-xs text-rose-300 font-semibold">{regenError}</p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {ARENA_ART_ASSETS.map((asset) => {
                const isCustomCached = Boolean(cachedArtMap[asset.key]);
                const resolvedSrc = cachedArtMap[asset.key] || asset.fallbackUrl;
                const isBusy = regenBusyKey === asset.key;

                return (
                  <div
                    key={asset.key}
                    className="fantasy-panel rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-display text-base font-bold tracking-wider text-[#f3cf88]">
                            {asset.title}
                          </h3>
                          <p className="text-xs text-[#b5a58d]">{asset.subtitle}</p>
                        </div>
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold border ${
                            isCustomCached
                              ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
                              : 'bg-[#1a1612] text-[#b9a78e] border-[#5f4a2e]'
                          }`}
                        >
                          {isCustomCached ? 'Cached Custom' : 'Bundled'}
                        </span>
                      </div>

                      <div className="flex items-center justify-center rounded-lg bg-[#090b10] border border-[#4a3a26] p-3 min-h-[190px]">
                        <div
                          className={`relative overflow-hidden rounded-lg border-2 border-[#7b603b] shadow-[0_12px_26px_rgba(0,0,0,0.8)] ${asset.frameAspect}`}
                        >
                          <img
                            src={resolvedSrc}
                            alt={asset.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          soundEngine.playClick();
                          if (asset.key === 'card-back') {
                            setAssigningCardBack({
                              key: 'card-back',
                              title: 'Card Backs Collection',
                              src: resolvedSrc,
                            });
                          } else {
                            setModifyingAsset({
                              key: asset.key,
                              title: asset.title,
                              prompt: AI_ART_PROMPTS[asset.key]?.prompt || asset.subtitle,
                            });
                          }
                        }}
                        className="flex-1 min-w-[130px] btn-bronze-gold px-3 py-2 rounded font-display text-xs font-bold tracking-wider flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        {isBusy ? 'Painting AI...' : asset.key === 'card-back' ? 'Card Backs Collection' : 'Modify Artwork'}
                      </button>

                      {onUploadArtKey && (
                        <label className="btn-bronze-stone px-3 py-2 rounded font-display text-xs font-bold tracking-wider flex items-center gap-1.5 cursor-pointer">
                          <Upload className="w-3.5 h-3.5 text-amber-300" />
                          Upload
                          <input
                            type="file"
                            accept="image/*"
                            aria-label={`Upload custom art for ${asset.title}`}
                            onChange={(e) => handleFileUpload(asset.key, e)}
                            className="sr-only"
                          />
                        </label>
                      )}

                      {isCustomCached && onResetArtKey && (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            void onResetArtKey(asset.key);
                          }}
                          aria-label={`Reset ${asset.title} art to default`}
                          className="btn-bronze-crimson px-2.5 py-2 rounded text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {mainCategory === 'art-forge' && artForgeSubTab === 'effect-triggers' && (
          <div className="space-y-6">
            {/* Workflow banner */}
            <div className="fantasy-panel rounded-xl p-5 sm:p-6">
              <h2 className="font-display text-xl font-bold tracking-wider text-[#f5d28c] mb-2">
                EFFECT TRIGGERS - VISUAL FX &amp; DURATION FORGE
              </h2>
              <p className="text-sm text-[#c8b99f]">
                Select a card, assign an effect, customize its visual art, and set the trigger
                duration.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 items-start">
              {/* ============ 1. SELECT CARD ============ */}
              <section className="rounded-xl border border-amber-400/60 bg-gradient-to-b from-[#1d1813] to-[#12100d] p-4 shadow-[0_0_18px_rgba(251,191,36,0.12)] flex flex-col gap-3">
                <h3 className="font-display text-sm font-bold tracking-wider text-[#f3cf88]">
                  1. SELECT CARD
                </h3>

                {/* Search — cloned from the Battle Deck Builder vault */}
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#8a7d6a] pointer-events-none" />
                  <input
                    id="effect-trigger-card-search"
                    type="text"
                    value={effectSearch}
                    onChange={(e) => setEffectSearch(e.target.value)}
                    placeholder="Search Name, Effect, Stats..."
                    aria-label="Search cards for effect trigger"
                    className={`${FILTER_INPUT_CLASS} w-full pl-8`}
                  />
                </div>

                {/* Element / type chips */}
                <div>
                  <span className={FILTER_LABEL_CLASS}>ELEMENT / TYPE:</span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setEffectElement('ALL');
                      }}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wider border cursor-pointer transition-colors ${
                        effectElement === 'ALL'
                          ? 'bg-amber-400/90 text-[#241a0c] border-amber-200'
                          : 'bg-[#1d1813] text-[#cfc1a8] border-[#5b472f] hover:border-amber-400/70'
                      }`}
                    >
                      All
                    </button>
                    {effectElements.map((el) => (
                      <button
                        key={el}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          setEffectElement(el);
                        }}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wider border cursor-pointer transition-colors inline-flex items-center gap-1 ${
                          effectElement === el
                            ? 'bg-amber-400/90 text-[#241a0c] border-amber-200'
                            : 'bg-[#1d1813] text-[#cfc1a8] border-[#5b472f] hover:border-amber-400/70'
                        }`}
                      >
                        <ElementEmblem element={el} className="w-3.5 h-3.5" />
                        {elementChipLabel(el)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Rarity + power/attack ranges */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="col-span-2">
                    <label
                      className={FILTER_LABEL_CLASS}
                      htmlFor="effect-trigger-rarity"
                    >
                      RARITY:
                    </label>
                    <select
                      id="effect-trigger-rarity"
                      value={effectRarity}
                      onChange={(e) =>
                        setEffectRarity(e.target.value as 'ALL' | RarityTier)
                      }
                      className={`${FILTER_INPUT_CLASS} w-full cursor-pointer`}
                    >
                      {RARITY_OPTIONS.map((r) => (
                        <option key={r} value={r} className="bg-[#181412]">
                          {r === 'ALL' ? 'All Rarities' : r.charAt(0) + r.slice(1).toLowerCase()}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <span className={FILTER_LABEL_CLASS}>POWER:</span>
                    <div className="flex items-center gap-1 text-[10px] text-[#8a7d6a]">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={effectPowerMin}
                        onChange={(e) => setEffectPowerMin(e.target.value)}
                        aria-label="Minimum power"
                        className={`${FILTER_INPUT_CLASS} w-12`}
                      />
                      <span>-</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={effectPowerMax}
                        onChange={(e) => setEffectPowerMax(e.target.value)}
                        aria-label="Maximum power"
                        className={`${FILTER_INPUT_CLASS} w-12`}
                      />
                    </div>
                  </div>

                  <div>
                    <span className={FILTER_LABEL_CLASS}>ATTACK:</span>
                    <div className="flex items-center gap-1 text-[10px] text-[#8a7d6a]">
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        step={10}
                        value={effectAttackMin}
                        onChange={(e) => setEffectAttackMin(e.target.value)}
                        aria-label="Minimum attack"
                        className={`${FILTER_INPUT_CLASS} w-14`}
                      />
                      <span>-</span>
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        step={10}
                        value={effectAttackMax}
                        onChange={(e) => setEffectAttackMax(e.target.value)}
                        aria-label="Maximum attack"
                        className={`${FILTER_INPUT_CLASS} w-14`}
                      />
                    </div>
                  </div>
                </div>

                {/* Result count + reset */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-display font-bold tracking-wider text-[#f3cf88] tabular-nums">
                    {filteredEffectCards.length} / {cards.length} CARDS SHOWN
                  </span>
                  <button
                    type="button"
                    onClick={clearEffectFilters}
                    className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wider text-[#8a7d6a] hover:text-rose-300 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    CLEAR
                  </button>
                </div>

                {/* Scrollable card grid */}
                <div className="max-h-[460px] overflow-y-auto overflow-x-auto pr-1 pb-1">
                  {filteredEffectCards.length === 0 ? (
                    <div className="fantasy-inset rounded-lg py-8 px-3 text-center text-[11px] text-[#b8aa93]">
                      No cards match those filters.
                    </div>
                  ) : (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(80px,1fr))] justify-items-center gap-x-1.5 gap-y-3 pt-2">
                      {filteredEffectCards.map((card) => {
                        const isSelected = selectedEffectCardId === card.id;
                        return (
                          <div key={card.id} className="relative flex justify-center">
                            <BattleCardTile
                              card={card}
                              cachedArtMap={cachedArtMap}
                              variant="hand"
                              cardScale={0.64}
                              namePlateWrap
                              isSelected={isSelected}
                              ariaLabel={`Select ${card.name} for an effect trigger (${card.power} power, ${card.attack} attack, ${card.health} health)`}
                              onClick={() => {
                                soundEngine.playClick();
                                setSelectedEffectCardId(card.id);
                              }}
                              onHoverStart={(el) =>
                                setEffectInspect({ card, rect: el.getBoundingClientRect() })
                              }
                              onHoverEnd={() => setEffectInspect(null)}
                            />
                            {isSelected && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute -top-1.5 -right-1 z-20 w-5 h-5 rounded-full bg-amber-400 border border-amber-200 text-[#241a0c] flex items-center justify-center shadow-[0_2px_8px_rgba(0,0,0,0.7)]"
                              >
                                <Check className="w-3 h-3" strokeWidth={4} />
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Selection readout */}
                <div className="fantasy-inset rounded-lg px-3 py-2 text-[11px] text-[#cbb89a]">
                  {selectedEffectCard ? (
                    <>
                      Selected:{' '}
                      <strong className="text-amber-200">{selectedEffectCard.name}</strong>{' '}
                      ({selectedEffectCard.rarity})
                    </>
                  ) : (
                    <span className="text-[#8a7d6a]">
                      No card selected yet — click one above.
                    </span>
                  )}
                </div>
              </section>

              {/* ============ 2. CHOOSE EFFECT ============ */}
              <section className="rounded-xl border border-amber-400/60 bg-gradient-to-b from-[#1d1813] to-[#12100d] p-4 shadow-[0_0_18px_rgba(251,191,36,0.12)] flex flex-col gap-3">
                <h3 className="font-display text-sm font-bold tracking-wider text-[#f3cf88]">
                  2. CHOOSE EFFECT
                </h3>

                <div className="flex flex-col gap-2">
                  {EFFECT_MODES.map((mode) => {
                    const Icon = mode.icon;
                    const isSelected = effectModeId === mode.id;
                    const modeArtId = artByMode[mode.id];
                    const modeArtOption =
                      modeArtId && modeArtId !== 'none'
                        ? visualArtOptionsFor(mode.id).find((o) => o.id === modeArtId)
                        : undefined;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          soundEngine.playClick();
                          setEffectModeId(mode.id);
                          // Each effect keeps its own artwork: switching back restores it.
                          setVisualArtId(artByMode[mode.id] ?? 'none');
                        }}
                        className={`w-full px-3 py-2.5 rounded-lg border flex items-center gap-2.5 cursor-pointer transition-all text-left ${
                          isSelected
                            ? 'bg-gradient-to-b from-[#4a3620] to-[#241a10] border-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.35)]'
                            : 'bg-[#181310] border-[#5a442e] hover:border-[#8f6e43] hover:bg-[#1d1712]'
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 border ${
                            isSelected
                              ? 'bg-black/45 border-amber-400/50'
                              : 'bg-black/35 border-[#4a3a26]'
                          }`}
                        >
                          <Icon className={`w-4 h-4 ${mode.iconClass}`} />
                        </span>
                        <div className="flex-1 min-w-0">
                          <div
                            className={`font-display text-[11px] sm:text-xs font-bold tracking-wider ${
                              isSelected ? 'text-amber-100' : 'text-[#cfc2ab]'
                            }`}
                          >
                            {mode.label}
                          </div>
                          {modeArtOption && (
                            <div className="mt-0.5 flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-white/40 shrink-0"
                                style={{ background: modeArtOption.gradient }}
                              />
                              <span className="text-[9px] font-display font-semibold tracking-wider text-amber-300/90 truncate">
                                {modeArtOption.label}
                              </span>
                            </div>
                          )}
                        </div>
                        {/* Duration this effect keeps on this card */}
                        <span className="shrink-0 font-display text-[10px] font-bold tracking-wide text-[#8a7d6a]">
                          {durationByMode[mode.id] == null
                            ? '∞'
                            : `${Math.round((durationByMode[mode.id] as number) / 1000)}s`}
                        </span>
                        {isSelected && (
                          <span
                            aria-hidden="true"
                            className="w-5 h-5 rounded-full bg-amber-400 border border-amber-200 text-[#241a0c] flex items-center justify-center shrink-0 shadow-[0_2px_8px_rgba(0,0,0,0.7)]"
                          >
                            <Check className="w-3 h-3" strokeWidth={4} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="fantasy-inset rounded-lg px-3 py-2 text-[11px] text-[#cbb89a] mt-auto">
                  {activeEffectMode ? (
                    <>
                      Selected:{' '}
                      <strong className="text-amber-200">{activeEffectMode.label}</strong>
                    </>
                  ) : (
                    <span className="text-[#8a7d6a]">
                      No effect chosen yet — pick a mode.
                    </span>
                  )}
                </div>
              </section>

              {/* ============ 3. CHOOSE VISUAL ARTWORK ============ */}
              <section className="rounded-xl border border-amber-400/60 bg-gradient-to-b from-[#1d1813] to-[#12100d] p-4 shadow-[0_0_18px_rgba(251,191,36,0.12)] flex flex-col gap-3">
                <h3 className="font-display text-sm font-bold tracking-wider text-[#f3cf88]">
                  3. CHOOSE VISUAL ARTWORK
                </h3>

                {selectedEffectCard ? (
                  <>
                    {/* The single card chosen in step 1, wearing the active visual */}
                    <div id="effect-visual-preview" className="flex justify-center py-2.5 scroll-mt-24">
                      <div className="relative inline-flex">
                        <GameCard
                          card={selectedEffectCard}
                          cachedArtMap={cachedArtMap}
                          socketLayout="none"
                          compact
                          enableTilt={false}
                        />
                        {showVisualAura && activeAura && (
                          <EffectAuraOverlay
                            key={previewToken}
                            aura={activeAura}
                            variant="preview"
                          />
                        )}
                      </div>
                    </div>

                    {/* Name of the visual currently painted on the card */}
                    <div className="text-center font-display text-[11px] font-bold tracking-wider text-[#f3cf88]">
                      {!activeEffectMode
                        ? 'PICK AN EFFECT IN STEP 2'
                        : `${activeVisualArt?.label ?? NO_VISUAL_ART.label}${
                            previewing ? ' · PREVIEW' : ''
                          }`}
                    </div>

                    {/* Artwork swatches — the set belongs to the effect chosen in step 2 */}
                    {activeEffectMode ? (
                    <div className="flex flex-wrap justify-center gap-3 pt-1">
                      {visualArtOptions.map((option) => {
                        const isActive = visualArtId === option.id;
                        return (
                          <div
                            key={option.id}
                            className="flex flex-col items-center gap-1.5"
                          >
                            <button
                              type="button"
                              aria-pressed={isActive}
                              aria-label={`Toggle ${option.label} visual artwork`}
                              onClick={() => {
                                soundEngine.playClick();
                                // Picking an active swatch clears it back to NO VISUAL ARTWORK.
                                const next =
                                  isActive && option.id !== 'none' ? 'none' : option.id;
                                setVisualArtId(next);
                                // Remember it for this effect so a mode switch can bring it back.
                                if (effectModeId) {
                                  setArtByMode((prev) => ({ ...prev, [effectModeId]: next }));
                                }
                              }}
                              className={`relative w-[78px] h-[64px] rounded-lg overflow-hidden border-2 cursor-pointer transition-all ${
                                isActive
                                  ? 'border-amber-300 shadow-[0_0_16px_rgba(253,224,71,0.65)]'
                                  : 'border-[#5b472f] hover:border-amber-400/70'
                              }`}
                            >
                              <span
                                className="absolute inset-0"
                                style={{ background: option.gradient }}
                              />
                              <span className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-white/10" />
                              {option.id === 'none' && (
                                <span
                                  aria-hidden="true"
                                  className="absolute inset-0 flex items-center justify-center"
                                >
                                  <span className="block w-[64%] h-[2px] rotate-[-32deg] bg-[#7c613d]" />
                                </span>
                              )}
                              {isActive && (
                                <span
                                  aria-hidden="true"
                                  className="absolute top-1 right-1 w-4 h-4 rounded-full bg-amber-400 border border-amber-200 text-[#241a0c] flex items-center justify-center shadow-[0_2px_6px_rgba(0,0,0,0.7)]"
                                >
                                  <Check className="w-2.5 h-2.5" strokeWidth={4} />
                                </span>
                              )}
                            </button>
                            <span
                              className={`text-[9px] font-display font-bold tracking-wider text-center leading-tight ${
                                isActive ? 'text-amber-200' : 'text-[#b5a58d]'
                              }`}
                            >
                              {option.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    ) : (
                      <div className="fantasy-inset rounded-lg py-6 px-3 text-center text-[11px] text-[#b8aa93]">
                        Choose an effect in step 2 — each effect owns its own artwork.
                      </div>
                    )}

                    <p className="text-[10px] text-[#8a7d6a] text-center leading-snug">
                      {showVisualAura
                        ? 'Painted on this card — pick NO VISUAL ARTWORK to clear it.'
                        : 'Pick a swatch to paint it onto this card.'}
                    </p>
                  </>
                ) : (
                  <div className="fantasy-inset rounded-lg py-10 px-3 text-center text-[11px] text-[#b8aa93]">
                    Pick a card in step 1 first.
                  </div>
                )}
              </section>

              {/* ============ 4. TRIGGER DURATION ============ */}
              <section className="rounded-xl border border-amber-400/60 bg-gradient-to-b from-[#1d1813] to-[#12100d] p-4 shadow-[0_0_18px_rgba(251,191,36,0.12)] flex flex-col gap-3 min-h-[320px]">
                <h3 className="font-display text-sm font-bold tracking-wider text-[#f3cf88]">
                  4. TRIGGER DURATION
                </h3>

                {/* Duration: whole seconds 1 → 20, plus ∞ (the default) */}
                <div>
                  <span className={FILTER_LABEL_CLASS}>TRIGGER DURATION</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={MIN_DURATION_SECONDS}
                      max={MAX_DURATION_SECONDS}
                      step={1}
                      value={durationSeconds}
                      disabled={infiniteDuration || !effectModeId}
                      onChange={(e) => setModeDuration(Number(e.target.value) * 1000)}
                      aria-label="Trigger duration in seconds"
                      className={`flex-1 min-w-0 accent-amber-400 ${
                        infiniteDuration ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                      }`}
                    />
                    <button
                      type="button"
                      aria-pressed={infiniteDuration}
                      onClick={() => {
                        soundEngine.playClick();
                        setModeDuration(infiniteDuration ? DEFAULT_DURATION_SECONDS * 1000 : null);
                      }}
                      className={`shrink-0 px-2.5 py-1.5 rounded-lg border font-display text-[11px] font-bold tracking-wider cursor-pointer transition-colors ${
                        infiniteDuration
                          ? 'border-amber-300 bg-gradient-to-b from-[#4a3620] to-[#241a10] text-amber-100 shadow-[0_0_14px_rgba(251,191,36,0.35)]'
                          : 'border-[#5a442e] bg-[#181310] text-[#cfc2ab] hover:border-amber-400/70 hover:bg-[#1d1712]'
                      }`}
                    >
                      ∞ INFINITE
                    </button>
                  </div>

                  <div className="flex items-start justify-between gap-1 mt-1">
                    {DURATION_TICKS.map((seconds) => {
                      const isActive = !infiniteDuration && durationSeconds === seconds;
                      return (
                        <button
                          key={seconds}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            setModeDuration(seconds * 1000);
                          }}
                          aria-pressed={isActive}
                          className={`text-[10px] font-display font-bold tracking-wide cursor-pointer leading-none ${
                            isActive
                              ? 'text-amber-100'
                              : infiniteDuration
                              ? 'text-[#5f564a] hover:text-[#8a7d6a]'
                              : 'text-[#8a7d6a] hover:text-[#d6c4a8]'
                          }`}
                        >
                          {seconds}s
                        </button>
                      );
                    })}
                  </div>

                  <p className="text-[10px] text-[#8a7d6a] mt-1 leading-snug">
                    {!effectModeId
                      ? 'Choose an effect in step 2 first — each effect keeps its own duration.'
                      : infiniteDuration
                      ? 'Default — the visual never stops on its own.'
                      : `Plays for ${durationSeconds} second${
                          durationSeconds === 1 ? '' : 's'
                        } in battle.`}
                  </p>
                </div>

                {/* Preview the aura on the panel 3 card — auto-stops, unless ∞ is on */}
                <button
                  type="button"
                  onClick={handleTogglePreview}
                  className="w-full py-2 rounded-lg border border-[#5a442e] bg-[#181310] hover:border-amber-400/70 hover:bg-[#1d1712] font-display text-[11px] font-bold tracking-wider text-[#cfc2ab] cursor-pointer transition-colors inline-flex items-center justify-center gap-2"
                >
                  {previewing ? (
                    <Square className="w-3.5 h-3.5 text-rose-300 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 text-amber-300 fill-current" />
                  )}
                  {previewing ? 'STOP PREVIEW' : 'PLAY VISUAL PREVIEW'}
                </button>

                {/* Commit the whole recipe onto the card chosen in step 1 */}
                <button
                  type="button"
                  onClick={handleApplyEffect}
                  className="w-full btn-bronze-gold py-2.5 rounded-lg font-display text-xs font-bold tracking-wider cursor-pointer mt-auto"
                >
                  APPLY EFFECT TO CARD
                </button>

                {/* Recipe summary + save state + apply confirmation / validation */}
                <div className="fantasy-inset rounded-lg px-3 py-2 text-[11px] text-[#cbb89a] space-y-1">
                  <div>
                    {selectedEffectCard && activeEffectMode && activeVisualArt ? (
                      <>
                        <strong className="text-amber-200">{activeEffectMode.label}</strong>
                        {' · '}
                        {activeVisualArt.label} · {durationLabel}
                      </>
                    ) : (
                      <span className="text-[#8a7d6a]">
                        Finish steps 1–3 to build the recipe.
                      </span>
                    )}
                  </div>

                  {/* Each card keeps its own saved setup — this confirms the write landed */}
                  {selectedEffectCard && activeEffectMode && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {recipeSavedOnCard ? (
                        <>
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 border border-emerald-400/40 px-1.5 py-0.5 text-[10px] font-display font-bold tracking-wider text-emerald-300">
                            <Check className="w-2.5 h-2.5" strokeWidth={4} />
                            SAVED ON THIS CARD
                          </span>
                          <span className="text-[10px] text-[#8a7d6a]">
                            {selectedEffectCard.name} keeps this setup on its own.
                          </span>
                        </>
                      ) : (
                        <span className="text-[10px] text-[#e0b458]">
                          Not saved yet — press APPLY to store it on{' '}
                          {selectedEffectCard.name}.
                        </span>
                      )}
                    </div>
                  )}

                  {applyNotice && (
                    <p
                      role="status"
                      className={`text-[10.5px] leading-snug ${
                        applyNotice.startsWith('Applied')
                          ? 'text-emerald-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {applyNotice}
                    </p>
                  )}
                </div>
              </section>
            </div>
          </div>
        )}

        {mainCategory === 'art-forge' && artForgeSubTab === 'summon-arts' && (
          <div className="space-y-6">
            <div className="fantasy-panel rounded-xl p-5 sm:p-6">
              <h2 className="font-display text-xl font-bold tracking-wider text-[#f5d28c] mb-2">
                SUMMONING ARTS - PORTAL, BEAM &amp; SPARK FORGE
              </h2>
              <p className="text-sm text-[#c8b99f]">
                Every summoning art of the game, collected in one gallery. Pick a card, pick the
                art it rises with, then apply. The art sets the ring, the beams and the sparks of
                the summon that plays in battle. It does not change the card's effect aura.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
              {/* ============ 1. SELECT CARD ============ */}
              <section className="rounded-xl border border-amber-400/60 bg-gradient-to-b from-[#1d1813] to-[#12100d] p-4 shadow-[0_0_18px_rgba(251,191,36,0.12)] flex flex-col gap-3">
                <h3 className="font-display text-sm font-bold tracking-wider text-[#f3cf88]">
                  1. SELECT CARD
                </h3>

                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#8a7d6a] pointer-events-none" />
                  <input
                    id="summon-art-card-search"
                    type="text"
                    value={summonSearch}
                    onChange={(e) => setSummonSearch(e.target.value)}
                    placeholder="Search Name, Effect, Stats..."
                    aria-label="Search cards for summon art"
                    className={`${FILTER_INPUT_CLASS} w-full pl-8`}
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-display font-bold tracking-wider text-[#f3cf88] tabular-nums">
                    {filteredSummonCards.length} / {cards.length} CARDS SHOWN
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setSummonSearch('');
                    }}
                    className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wider text-[#8a7d6a] hover:text-rose-300 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    CLEAR
                  </button>
                </div>

                <div className="max-h-[460px] overflow-y-auto overflow-x-auto pr-1 pb-1">
                  {filteredSummonCards.length === 0 ? (
                    <div className="fantasy-inset rounded-lg py-8 px-3 text-center text-[11px] text-[#b8aa93]">
                      No cards match that search.
                    </div>
                  ) : (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(80px,1fr))] justify-items-center gap-x-1.5 gap-y-3 pt-2">
                      {filteredSummonCards.map((card) => {
                        const isSelected = selectedSummonCardId === card.id;
                        return (
                          <div key={card.id} className="relative flex justify-center">
                            <BattleCardTile
                              card={card}
                              cachedArtMap={cachedArtMap}
                              variant="hand"
                              cardScale={0.64}
                              namePlateWrap
                              isSelected={isSelected}
                              ariaLabel={`Select ${card.name} for its summon art`}
                              onClick={() => {
                                soundEngine.playClick();
                                setSelectedSummonCardId(card.id);
                              }}
                            />
                            {isSelected && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute -top-1.5 -right-1 z-20 w-5 h-5 rounded-full bg-amber-400 border border-amber-200 text-[#241a0c] flex items-center justify-center shadow-[0_2px_8px_rgba(0,0,0,0.7)]"
                              >
                                <Check className="w-3 h-3" strokeWidth={4} />
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="fantasy-inset rounded-lg px-3 py-2 text-[11px] text-[#cbb89a]">
                  {selectedSummonCard ? (
                    <>
                      Selected:{' '}
                      <strong className="text-amber-200">{selectedSummonCard.name}</strong>{' '}
                      ({selectedSummonCard.element})
                    </>
                  ) : (
                    <span className="text-[#8a7d6a]">No card selected yet — click one above.</span>
                  )}
                </div>
              </section>

              {/* ============ 2. CHOOSE SUMMON ART ============ */}
              <section className="rounded-xl border border-amber-400/60 bg-gradient-to-b from-[#1d1813] to-[#12100d] p-4 shadow-[0_0_18px_rgba(251,191,36,0.12)] flex flex-col gap-3">
                <h3 className="font-display text-sm font-bold tracking-wider text-[#f3cf88]">
                  2. CHOOSE SUMMON ART
                </h3>

                <div className="flex flex-col gap-2">
                  {SUMMON_ART_OPTIONS.map((art) => {
                    const isSelected = summonArtId === art.id;
                    const colors = summonArtColors(art.id, selectedSummonCard?.element ?? 'DARK');
                    return (
                      <button
                        key={art.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          soundEngine.playClick();
                          setSummonArtId(art.id);
                        }}
                        className={`w-full px-3 py-2.5 rounded-lg border flex items-center gap-2.5 cursor-pointer transition-all text-left ${
                          isSelected
                            ? 'bg-gradient-to-b from-[#4a3620] to-[#241a10] border-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.35)]'
                            : 'bg-[#181310] border-[#5a442e] hover:border-[#8f6e43] hover:bg-[#1d1712]'
                        }`}
                      >
                        <span
                          className="w-7 h-7 rounded-full shrink-0 border-2"
                          style={{
                            borderColor: colors.color,
                            background: art.gradient,
                            boxShadow: `0 0 10px ${colors.color}, inset 0 0 8px ${colors.secondary}`,
                          }}
                        />
                        <span
                          className={`flex-1 font-display text-[11px] sm:text-xs font-bold tracking-wider ${
                            isSelected ? 'text-amber-100' : 'text-[#cfc2ab]'
                          }`}
                        >
                          {art.label}
                        </span>
                        {isSelected && (
                          <span
                            aria-hidden="true"
                            className="w-5 h-5 rounded-full bg-amber-400 border border-amber-200 text-[#241a0c] flex items-center justify-center shrink-0 shadow-[0_2px_8px_rgba(0,0,0,0.7)]"
                          >
                            <Check className="w-3 h-3" strokeWidth={4} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="fantasy-inset rounded-lg px-3 py-2 text-[11px] text-[#cbb89a] mt-auto">
                  Selected: <strong className="text-amber-200">{activeSummonArt.label}</strong>
                </div>
              </section>

              {/* ============ 3. SUMMON ART GALLERY ============ */}
              <section className="rounded-xl border border-amber-400/60 bg-gradient-to-b from-[#1d1813] to-[#12100d] p-4 shadow-[0_0_18px_rgba(251,191,36,0.12)] flex flex-col gap-3">
                <h3 className="font-display text-sm font-bold tracking-wider text-[#f3cf88]">
                  3. SUMMON ART GALLERY
                </h3>

                {selectedSummonCard ? (
                  <>
                    {/* The chosen card wearing the summon ring */}
                    <div id="summon-art-preview" className="flex justify-center py-4 scroll-mt-24">
                      <div className="relative inline-flex">
                        <GameCard
                          card={selectedSummonCard}
                          cachedArtMap={cachedArtMap}
                          socketLayout="none"
                          compact
                          enableTilt={false}
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute -inset-6 rounded-full border-2 animate-pulse"
                          style={{
                            borderColor: summonPreviewColors.color,
                            boxShadow: `0 0 26px ${summonPreviewColors.color}, inset 0 0 24px ${summonPreviewColors.secondary}`,
                          }}
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute -inset-6 rounded-full"
                          style={{
                            background: `radial-gradient(ellipse at center, ${summonPreviewColors.secondary}33 0%, ${summonPreviewColors.color}22 45%, transparent 72%)`,
                          }}
                        />
                      </div>
                    </div>

                    <div className="text-center font-display text-[11px] font-bold tracking-wider text-[#f3cf88]">
                      {activeSummonArt.label}
                    </div>

                    <div className="mt-auto space-y-2 pt-2">
                      <button
                        type="button"
                        onClick={handleSummonPlayPreview}
                        className="w-full py-2.5 rounded-lg border border-amber-400/60 bg-[#241a10] hover:border-amber-300 hover:bg-[#312314] font-display text-xs font-bold tracking-wider text-amber-100 cursor-pointer transition-colors inline-flex items-center justify-center gap-2 shadow-[0_0_14px_rgba(251,191,36,0.2)]"
                      >
                        <Play className="w-3.5 h-3.5 text-amber-300 fill-current" />
                        PLAY PREVIEW
                      </button>
                      <button
                        type="button"
                        onClick={handleApplySummonArt}
                        className="w-full btn-bronze-gold py-2.5 rounded-lg font-display text-xs font-bold tracking-wider cursor-pointer"
                      >
                        APPLY SUMMON ART TO CARD
                      </button>
                      <button
                        type="button"
                        onClick={handleResetSummonArt}
                        className="w-full py-2 rounded-lg border border-[#5a442e] bg-[#181310] hover:border-amber-400/70 hover:bg-[#1d1712] font-display text-[11px] font-bold tracking-wider text-[#cfc2ab] cursor-pointer transition-colors"
                      >
                        RESET TO ELEMENTAL
                      </button>

                      <div className="fantasy-inset rounded-lg px-3 py-2 text-[11px] text-[#cbb89a] space-y-1">
                        {summonSavedOnCard ? (
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 border border-emerald-400/40 px-1.5 py-0.5 text-[10px] font-display font-bold tracking-wider text-emerald-300">
                            <Check className="w-2.5 h-2.5" strokeWidth={4} />
                            SAVED ON THIS CARD
                          </span>
                        ) : (
                          <span className="text-[10px] text-[#e0b458]">
                            Not saved yet — press APPLY to store it on {selectedSummonCard.name}.
                          </span>
                        )}
                        {summonNotice && (
                          <p
                            role="status"
                            className={`text-[10.5px] leading-snug ${
                              summonNotice.startsWith('Applied') ||
                              summonNotice.includes('element colours')
                                ? 'text-emerald-300'
                                : 'text-rose-300'
                            }`}
                          >
                            {summonNotice}
                          </p>
                        )}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="fantasy-inset rounded-lg py-10 px-3 text-center text-[11px] text-[#b8aa93]">
                    Pick a card in step 1 first.
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {mainCategory === 'art-forge' && artForgeSubTab === 'attack-modes' && (
          <div className="space-y-6">
            {/* Workflow banner */}
            <div className="fantasy-panel rounded-xl p-5 sm:p-6">
              <h2 className="font-display text-xl font-bold tracking-wider text-[#f5d28c] mb-2">
                BATTLEFIELD ATTACK MODES - ATTACK ART GALLERY &amp; PREVIEW
              </h2>
              <p className="text-sm text-[#c8b99f]">
                All attack beams, bolts, slashes, and curses collected in one gallery. Pick a card and an attack art, click Play Preview to watch it strike an enemy in battle, or apply it to the card.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 items-start">
              {/* ============ 1. SELECT CARD ============ */}
              <section className="rounded-xl border border-amber-400/60 bg-gradient-to-b from-[#1d1813] to-[#12100d] p-4 shadow-[0_0_18px_rgba(251,191,36,0.12)] flex flex-col gap-3">
                <h3 className="font-display text-sm font-bold tracking-wider text-[#f3cf88]">
                  1. SELECT CARD
                </h3>

                {/* Search — cloned from the Battle Deck Builder vault */}
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#8a7d6a] pointer-events-none" />
                  <input
                    id="attack-mode-card-search"
                    type="text"
                    value={attackSearch}
                    onChange={(e) => setAttackSearch(e.target.value)}
                    placeholder="Search Name, Effect, Stats..."
                    aria-label="Search cards for attack mode"
                    className={`${FILTER_INPUT_CLASS} w-full pl-8`}
                  />
                </div>

                {/* Element / type chips */}
                <div>
                  <span className={FILTER_LABEL_CLASS}>ELEMENT / TYPE:</span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setAttackElement('ALL');
                      }}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wider border cursor-pointer transition-colors ${
                        attackElement === 'ALL'
                          ? 'bg-amber-400/90 text-[#241a0c] border-amber-200'
                          : 'bg-[#1d1813] text-[#cfc1a8] border-[#5b472f] hover:border-amber-400/70'
                      }`}
                    >
                      All
                    </button>
                    {attackElements.map((el) => (
                      <button
                        key={el}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          setAttackElement(el);
                        }}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wider border cursor-pointer transition-colors inline-flex items-center gap-1 ${
                          attackElement === el
                            ? 'bg-amber-400/90 text-[#241a0c] border-amber-200'
                            : 'bg-[#1d1813] text-[#cfc1a8] border-[#5b472f] hover:border-amber-400/70'
                        }`}
                      >
                        <ElementEmblem element={el} className="w-3.5 h-3.5" />
                        {elementChipLabel(el)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Rarity + power/attack ranges */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="col-span-2">
                    <label
                      className={FILTER_LABEL_CLASS}
                      htmlFor="attack-mode-rarity"
                    >
                      RARITY:
                    </label>
                    <select
                      id="attack-mode-rarity"
                      value={attackRarity}
                      onChange={(e) =>
                        setAttackRarity(e.target.value as 'ALL' | RarityTier)
                      }
                      className={`${FILTER_INPUT_CLASS} w-full cursor-pointer`}
                    >
                      {RARITY_OPTIONS.map((r) => (
                        <option key={r} value={r} className="bg-[#181412]">
                          {r === 'ALL' ? 'All Rarities' : r.charAt(0) + r.slice(1).toLowerCase()}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <span className={FILTER_LABEL_CLASS}>POWER:</span>
                    <div className="flex items-center gap-1 text-[10px] text-[#8a7d6a]">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={attackPowerMin}
                        onChange={(e) => setAttackPowerMin(e.target.value)}
                        aria-label="Minimum power"
                        className={`${FILTER_INPUT_CLASS} w-14`}
                      />
                      <span>-</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={attackPowerMax}
                        onChange={(e) => setAttackPowerMax(e.target.value)}
                        aria-label="Maximum power"
                        className={`${FILTER_INPUT_CLASS} w-14`}
                      />
                    </div>
                  </div>

                  <div>
                    <span className={FILTER_LABEL_CLASS}>ATTACK:</span>
                    <div className="flex items-center gap-1 text-[10px] text-[#8a7d6a]">
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        step={10}
                        value={attackAttackMin}
                        onChange={(e) => setAttackAttackMin(e.target.value)}
                        aria-label="Minimum attack"
                        className={`${FILTER_INPUT_CLASS} w-16`}
                      />
                      <span>-</span>
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        step={10}
                        value={attackAttackMax}
                        onChange={(e) => setAttackAttackMax(e.target.value)}
                        aria-label="Maximum attack"
                        className={`${FILTER_INPUT_CLASS} w-16`}
                      />
                    </div>
                  </div>
                </div>

                {/* Result count + reset */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-display font-bold tracking-wider text-[#f3cf88] tabular-nums">
                    {filteredAttackCards.length} / {cards.length} CARDS SHOWN
                  </span>
                  <button
                    type="button"
                    onClick={clearAttackFilters}
                    className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wider text-[#8a7d6a] hover:text-rose-300 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    CLEAR
                  </button>
                </div>

                {/* Scrollable card grid */}
                <div className="max-h-[460px] overflow-y-auto overflow-x-auto pr-1 pb-1">
                  {filteredAttackCards.length === 0 ? (
                    <div className="fantasy-inset rounded-lg py-8 px-3 text-center text-[11px] text-[#b8aa93]">
                      No cards match those filters.
                    </div>
                  ) : (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(80px,1fr))] justify-items-center gap-x-1.5 gap-y-3 pt-2">
                      {filteredAttackCards.map((card) => {
                        const isSelected = selectedAttackCardId === card.id;
                        return (
                          <div key={card.id} className="relative flex justify-center">
                            <BattleCardTile
                              card={card}
                              cachedArtMap={cachedArtMap}
                              variant="hand"
                              cardScale={0.64}
                              namePlateWrap
                              isSelected={isSelected}
                              ariaLabel={`Select ${card.name} for an attack mode (${card.power} power, ${card.attack} attack, ${card.health} health)`}
                              onClick={() => {
                                soundEngine.playClick();
                                setSelectedAttackCardId(card.id);
                              }}
                            />
                            {isSelected && (
                              <span
                                aria-hidden="true"
                                className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-amber-400 border-2 border-[#241a0c] flex items-center justify-center shadow-[0_2px_8px_rgba(0,0,0,0.7)]"
                              >
                                <Check className="w-3 h-3" strokeWidth={4} />
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Selection readout */}
                <div className="fantasy-inset rounded-lg px-3 py-2 text-[11px] text-[#cbb89a]">
                  {selectedAttackCard ? (
                    <>
                      Selected:{' '}
                      <strong className="text-amber-200">{selectedAttackCard.name}</strong>{' '}
                      ({selectedAttackCard.rarity})
                    </>
                  ) : (
                    <span className="text-[#8a7d6a]">
                      No card selected yet — click one above.
                    </span>
                  )}
                </div>
              </section>

              {/* ============ 2. CHOOSE ATTACK MODE ============ */}
              <section className="rounded-xl border border-amber-400/60 bg-gradient-to-b from-[#1d1813] to-[#12100d] p-4 shadow-[0_0_18px_rgba(251,191,36,0.12)] flex flex-col gap-3">
                <h3 className="font-display text-sm font-bold tracking-wider text-[#f3cf88]">
                  2. CHOOSE ATTACK MODE
                </h3>

                <div className="flex flex-col gap-2">
                  {EFFECT_MODES.map((mode) => {
                    const Icon = mode.icon;
                    const isSelected = attackModeId === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          soundEngine.playClick();
                          const nextMode = isSelected ? null : mode.id;
                          setAttackModeId(nextMode);
                          if (nextMode) {
                            setAttackArtId(
                              attackArtByMode[nextMode] ??
                                selectedAttackCard?.attackArt ??
                                'element'
                            );
                          }
                        }}
                        className={`w-full px-3 py-2.5 rounded-lg border flex items-center gap-2.5 cursor-pointer transition-all text-left ${
                          isSelected
                            ? 'bg-gradient-to-b from-[#4a3620] to-[#241a10] border-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.35)]'
                            : 'bg-[#181310] border-[#5a442e] hover:border-[#8f6e43] hover:bg-[#1d1712]'
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 border ${
                            isSelected
                              ? 'bg-black/45 border-amber-400/50'
                              : 'bg-black/35 border-[#4a3a26]'
                          }`}
                        >
                          <Icon className={`w-4 h-4 ${mode.iconClass}`} />
                        </span>
                        <span
                          className={`flex-1 font-display text-[11px] sm:text-xs font-bold tracking-wider ${
                            isSelected ? 'text-amber-100' : 'text-[#cfc2ab]'
                          }`}
                        >
                          {mode.label}
                        </span>
                        {isSelected && (
                          <span
                            aria-hidden="true"
                            className="w-5 h-5 rounded-full bg-amber-400 border border-amber-200 text-[#241a0c] flex items-center justify-center shrink-0 shadow-[0_2px_8px_rgba(0,0,0,0.7)]"
                          >
                            <Check className="w-3 h-3" strokeWidth={4} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="fantasy-inset rounded-lg px-3 py-2 text-[11px] text-[#cbb89a] mt-auto">
                  {activeAttackMode ? (
                    <>
                      Selected:{' '}
                      <strong className="text-amber-200">{activeAttackMode.label}</strong>
                    </>
                  ) : (
                    <span className="text-[#8a7d6a]">
                      Optional: pick a default wheel mode, or choose any Attack Art directly in step 3.
                    </span>
                  )}
                </div>
              </section>

              {/* ============ 3. ALL ATTACK ARTS GALLERY ============ */}
              <section className="rounded-xl border border-amber-400/60 bg-gradient-to-b from-[#1d1813] to-[#12100d] p-4 shadow-[0_0_18px_rgba(251,191,36,0.12)] flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold tracking-wider text-[#f3cf88]">
                    3. ATTACK ART GALLERY
                  </h3>
                  <span className="text-[10px] font-display font-bold tracking-wider text-amber-300/90">
                    {ATTACK_ART_OPTIONS.length} ARTS
                  </span>
                </div>

                {selectedAttackCard ? (
                  <>
                    {/* Active attack card preview + quick Play Preview trigger */}
                    <div id="attack-visual-preview" className="flex items-center justify-center gap-4 py-1.5 scroll-mt-24">
                      <div className="relative inline-flex">
                        <GameCard
                          card={selectedAttackCard}
                          cachedArtMap={cachedArtMap}
                          socketLayout="none"
                          compact
                          enableTilt={false}
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute -inset-2 rounded-[26px] border-2"
                          style={{
                            borderColor: resolvedAttackPreview.beamColor,
                            boxShadow: `0 0 20px ${resolvedAttackPreview.beamColor}99, inset 0 0 18px ${resolvedAttackPreview.beamSecondary}55`,
                          }}
                        />
                      </div>
                    </div>

                    <div className="text-center">
                      <div
                        className="font-display text-[11px] font-bold tracking-wider"
                        style={{ color: resolvedAttackPreview.beamColor }}
                      >
                        {activeAttackArtOption.label}
                      </div>
                      <p className="text-[10px] text-[#b5a58d] mt-0.5">
                        {activeAttackArtOption.subtitle}
                      </p>
                    </div>

                    {/* All collected attack beam & VFX arts in the game */}
                    <div className="grid grid-cols-3 gap-2 max-h-[300px] overflow-y-auto pr-1 pt-1">
                      {ATTACK_ART_OPTIONS.map((option: AttackArtOption) => {
                        const isActive = attackArtId === option.id;
                        const visual = attackArtSpec(option.id, selectedAttackCard.element);
                        return (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={isActive}
                            aria-label={`Select ${option.label} attack art`}
                            onClick={() => {
                              soundEngine.playClick();
                              setAttackArtId(option.id);
                              if (attackModeId) {
                                setAttackArtByMode((prev) => ({
                                  ...prev,
                                  [attackModeId]: option.id,
                                }));
                              }
                            }}
                            className={`group relative rounded-lg p-1.5 border text-left cursor-pointer transition-all flex flex-col items-center gap-1 ${
                              isActive
                                ? 'border-amber-300 bg-[#2b2013] shadow-[0_0_14px_rgba(253,224,71,0.45)]'
                                : 'border-[#4e3d28] bg-[#15110d] hover:border-amber-400/70'
                            }`}
                          >
                            <div
                              className="relative w-full h-[52px] rounded overflow-hidden border border-black/60"
                              style={{ background: option.gradient }}
                            >
                              {/* Miniature curved beam / lightning / shockwave preview matching combat */}
                              <svg viewBox="0 0 80 52" className="w-full h-full">
                                <circle
                                  cx="20"
                                  cy="38"
                                  r="10"
                                  fill="none"
                                  stroke={visual.beamColor}
                                  strokeWidth="1.6"
                                  opacity="0.75"
                                />
                                <circle
                                  cx="20"
                                  cy="38"
                                  r="2.5"
                                  fill={visual.beamSecondary}
                                  opacity="0.9"
                                />
                                {visual.vfxType === 'lightning' ? (
                                  <>
                                    <polyline
                                      points="20,38 33,24 41,28 53,13 64,14"
                                      fill="none"
                                      stroke={visual.beamColor}
                                      strokeWidth="5"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      opacity="0.55"
                                    />
                                    <polyline
                                      points="20,38 33,24 41,28 53,13 64,14"
                                      fill="none"
                                      stroke="#ffffff"
                                      strokeWidth="1.8"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                    />
                                  </>
                                ) : (
                                  <>
                                    <path
                                      d="M 20 38 Q 34 12 63 14"
                                      fill="none"
                                      stroke={visual.beamColor}
                                      strokeWidth="6.5"
                                      strokeLinecap="round"
                                      opacity="0.55"
                                    />
                                    <path
                                      d="M 20 38 Q 34 12 63 14"
                                      fill="none"
                                      stroke={visual.beamSecondary}
                                      strokeWidth="2.4"
                                      strokeLinecap="round"
                                    />
                                    <circle cx="63" cy="14" r="4" fill={visual.beamSecondary} />
                                  </>
                                )}
                                <circle cx="31" cy="25" r="1.4" fill={visual.beamColor} opacity="0.85" />
                                <circle cx="42" cy="18" r="1.6" fill={visual.beamSecondary} opacity="0.9" />
                                <circle cx="52" cy="15" r="1.3" fill={visual.beamColor} opacity="0.85" />
                                {(visual.vfxType === 'slash' || visual.vfxType === 'blood') && (
                                  <path
                                    d="M 55 8 Q 64 14 70 22 M 55 21 Q 63 14 70 9"
                                    fill="none"
                                    stroke={visual.beamSecondary}
                                    strokeWidth="1.6"
                                    strokeLinecap="round"
                                  />
                                )}
                                {visual.vfxType === 'void' && (
                                  <circle
                                    cx="63"
                                    cy="14"
                                    r="8"
                                    fill="none"
                                    stroke={visual.beamColor}
                                    strokeWidth="1.6"
                                    strokeDasharray="4 3"
                                  />
                                )}
                              </svg>
                              {isActive && (
                                <span
                                  aria-hidden="true"
                                  className="absolute top-1 right-1 w-4 h-4 rounded-full bg-amber-400 border border-amber-200 text-[#241a0c] flex items-center justify-center shadow"
                                >
                                  <Check className="w-2.5 h-2.5" strokeWidth={4} />
                                </span>
                              )}
                            </div>
                            <span
                              className={`text-[9px] font-display font-bold tracking-wider text-center leading-tight line-clamp-2 ${
                                isActive ? 'text-amber-200' : 'text-[#b5a58d]'
                              }`}
                            >
                              {option.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="fantasy-inset rounded-lg py-10 px-3 text-center text-[11px] text-[#b8aa93]">
                    Pick a card in step 1 first.
                  </div>
                )}
              </section>

              {/* ============ 4. PLAY PREVIEW & APPLY ============ */}
              <section className="rounded-xl border border-amber-400/60 bg-gradient-to-b from-[#1d1813] to-[#12100d] p-4 shadow-[0_0_18px_rgba(251,191,36,0.12)] flex flex-col gap-3 min-h-[320px]">
                <h3 className="font-display text-sm font-bold tracking-wider text-[#f3cf88]">
                  4. PLAY PREVIEW &amp; APPLY
                </h3>

                <p className="text-[11px] text-[#b5a58d] leading-snug">
                  Launch a live mini-battle scene showing how <strong className="text-amber-200">{selectedAttackCard?.name ?? 'this card'}</strong> strikes an enemy card with <strong className="text-amber-200">{activeAttackArtOption.label}</strong>.
                </p>

                {/* Open small battle preview window */}
                <button
                  type="button"
                  onClick={handleAttackPlayPreview}
                  className="w-full py-2.5 rounded-lg border border-amber-400/60 bg-[#241a10] hover:border-amber-300 hover:bg-[#312314] font-display text-xs font-bold tracking-wider text-amber-100 cursor-pointer transition-colors inline-flex items-center justify-center gap-2 shadow-[0_0_14px_rgba(251,191,36,0.2)]"
                >
                  <Play className="w-3.5 h-3.5 text-amber-300 fill-current" />
                  PLAY PREVIEW
                </button>

                {/* Commit the attack art/mode onto the card chosen in step 1 */}
                <button
                  type="button"
                  onClick={handleAttackApply}
                  className="w-full btn-bronze-gold py-2.5 rounded-lg font-display text-xs font-bold tracking-wider cursor-pointer mt-auto"
                >
                  APPLY ATTACK ART TO CARD
                </button>

                {/* Recipe summary + apply confirmation / validation */}
                <div className="fantasy-inset rounded-lg px-3 py-2 text-[11px] text-[#cbb89a] space-y-1">
                  <div>
                    {selectedAttackCard ? (
                      <>
                        <strong className="text-amber-200">{activeAttackArtOption.label}</strong>
                        {activeAttackMode ? ` · ${activeAttackMode.label}` : ''}
                      </>
                    ) : (
                      <span className="text-[#8a7d6a]">
                        Select a card in step 1 first.
                      </span>
                    )}
                  </div>

                  {selectedAttackCard && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {attackSavedOnCard ? (
                        <>
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 border border-emerald-400/40 px-1.5 py-0.5 text-[10px] font-display font-bold tracking-wider text-emerald-300">
                            <Check className="w-2.5 h-2.5" strokeWidth={4} />
                            SAVED ON THIS CARD
                          </span>
                          <span className="text-[10px] text-[#8a7d6a]">
                            {selectedAttackCard.name} fires this attack art in battle.
                          </span>
                        </>
                      ) : (
                        <span className="text-[10px] text-[#e0b458]">
                          Not saved yet — press APPLY to store it on {selectedAttackCard.name}.
                        </span>
                      )}
                    </div>
                  )}

                  {attackApplyNotice && (
                    <p
                      role="status"
                      className={`text-[10.5px] leading-snug ${
                        attackApplyNotice.startsWith('Applied')
                          ? 'text-emerald-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {attackApplyNotice}
                    </p>
                  )}
                </div>
              </section>
            </div>
          </div>
        )}

        {mainCategory === 'art-forge' && artForgeSubTab === 'target-impacts' && (
          <div className="space-y-6">
            <div className="fantasy-panel rounded-xl p-6">
              <h2 className="font-display text-xl font-bold tracking-wider text-[#f5d28c] mb-2">
                TARGETING &amp; IMPACT MECHANICS
              </h2>
              <p className="text-sm text-[#c8b99f] mb-6">
                Tactical combat uses dynamic targeting diamonds and beam VFX to indicate valid targets (enemies for strikes/curses, allies for heals/shields).
              </p>
              <div className="fantasy-inset rounded-lg p-5 space-y-3">
                <div className="text-sm font-bold text-amber-200">Interactive Targeting Rules</div>
                <ul className="list-disc list-inside text-xs text-[#d6c9b2] space-y-2">
                  <li>Selecting a ready unit on your board highlights valid enemy targets with pulsating red/purple rings.</li>
                  <li>Healer units highlight friendly wounded allies with emerald target indicators.</li>
                  <li>Dragging cards across the field or clicking targets triggers animated impact shockwaves and floating damage/heal numbers.</li>
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* ================= CORE PRINCIPLES ================= */}
        {mainCategory === 'core-principles' && coreSubTab === 'trigger-abilities' && (
          <div className="space-y-6">
            <div className="fantasy-panel rounded-xl p-6">
              <h2 className="font-display text-xl font-bold tracking-wider text-[#f5d28c] mb-2">
                TRIGGER ABILITIES (DEATHRATTLE, ON SUMMON, PASSIVES)
              </h2>
              <p className="text-sm text-[#c8b99f] mb-6">
                Advanced combat cards feature automated triggers that fire when units enter the battlefield, cast abilities, or fall in combat.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="fantasy-inset rounded-lg p-4 space-y-2">
                  <div className="font-display text-sm font-bold text-purple-300">ON SUMMON</div>
                  <p className="text-xs text-[#d6c9b2] leading-snug">
                    Triggers immediate surge damage, armor gain, or card draw the moment the unit is summoned from hand into a board slot.
                  </p>
                </div>
                <div className="fantasy-inset rounded-lg p-4 space-y-2">
                  <div className="font-display text-sm font-bold text-amber-300">DEATHRATTLE</div>
                  <p className="text-xs text-[#d6c9b2] leading-snug">
                    Fires a final vengeance strike or graveyard echo when the unit&apos;s health reaches zero and it is sent to the graveyard.
                  </p>
                </div>
                <div className="fantasy-inset rounded-lg p-4 space-y-2">
                  <div className="font-display text-sm font-bold text-sky-300">PASSIVE TRIGGERS</div>
                  <p className="text-xs text-[#d6c9b2] leading-snug">
                    Continuous auras and stat scaling that enhance adjacent allies or weaken opposing vanguard units each turn.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {mainCategory === 'core-principles' && coreSubTab === 'summoned-tokens' && (
          <div className="space-y-6">
            <div className="fantasy-panel rounded-xl p-6">
              <h2 className="font-display text-xl font-bold tracking-wider text-[#f5d28c] mb-2">
                SUMMONED TOKENS &amp; FIELD MECHANICS
              </h2>
              <p className="text-sm text-[#c8b99f] mb-6">
                Each player controls a mirrored 9-slot tactical battlefield (Slots 1–4, Center Hero Slot 5, Slots 6–9).
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="fantasy-inset rounded-lg p-4 space-y-2">
                  <div className="font-display text-sm font-bold text-amber-300">SUMMON LIMIT (2 PER TURN)</div>
                  <p className="text-xs text-[#d6c9b2]">
                    You may summon up to two cards from your hand into open board slots per turn before striking with your active roster.
                  </p>
                </div>
                <div className="fantasy-inset rounded-lg p-4 space-y-2">
                  <div className="font-display text-sm font-bold text-sky-300">REPOSITIONING &amp; SWAPPING</div>
                  <p className="text-xs text-[#d6c9b2]">
                    Units that have already attacked can be dragged and dropped onto other friendly slots to reposition or swap places.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {mainCategory === 'core-principles' && coreSubTab === 'combat-rules' && (
          <div className="space-y-6">
            <div className="fantasy-panel rounded-xl p-6">
              <h2 className="font-display text-xl font-bold tracking-wider text-[#f5d28c] mb-2">
                COMBAT RULES &amp; TURN PHASES
              </h2>
              <p className="text-sm text-[#c8b99f] mb-6">
                Master the flow of battle to outmaneuver the AI opponent and claim victory.
              </p>
              <div className="fantasy-inset rounded-lg p-5 space-y-3">
                <ol className="list-decimal list-inside text-xs text-[#d6c9b2] space-y-2">
                  <li><strong>Turn Start &amp; Draw:</strong> Draw cards from your deck and refresh status ticks (Burn damage, cooldown decrements).</li>
                  <li><strong>Summon Phase:</strong> Deploy up to 2 cards from your hand into open slots on your 9-slot board.</li>
                  <li><strong>Combat Phase:</strong> Select ready units and strike enemy combatants or opposing commanders.</li>
                  <li><strong>End Turn:</strong> Pass the turn to the AI opponent, who executes automated tactical summons and strikes.</li>
                </ol>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Inspect Card Modal */}
      {inspectedCard && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80"
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect ${inspectedCard.name}`}
        >
          <div className="fantasy-panel rounded-xl p-4 sm:p-6 max-w-2xl w-full max-h-[90dvh] overflow-y-auto flex flex-col md:flex-row gap-5 sm:gap-6 items-center">
            <GameCard card={inspectedCard} cachedArtMap={cachedArtMap} socketLayout="none" />
            <div className="flex-1 space-y-3">
              <h3 className="font-display text-xl font-bold text-[#f3cf88]">
                {inspectedCard.name}
              </h3>
              <p className="text-sm text-[#d9ccb4]">{inspectedCard.effectText}</p>
              <div className="space-y-2 pt-2">
                {inspectedCard.sockets.map((sid, idx) => {
                  const def = POWER_SOCKETS[sid];
                  return (
                    <div key={`${sid}-${idx}`} className="fantasy-inset rounded-lg p-2.5 flex items-center gap-3">
                      <PowerSocketIcon socketId={sid} size="sm" />
                      <div>
                        <div className="text-xs font-display font-bold text-amber-200">
                          {def.name} ({def.shortLabel})
                        </div>
                        <div className="text-xs text-[#b8aa93]">{def.effectText}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
              {regenError && (
                <p className="text-xs text-rose-300">{regenError}</p>
              )}
              <div className="pt-2 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={regenBusyKey === inspectedCard.artKey}
                  onClick={() => handleRegenCardArt(inspectedCard)}
                  className="btn-bronze-gold px-4 py-2 rounded font-display text-xs font-bold tracking-wider cursor-pointer disabled:opacity-50"
                >
                  {regenBusyKey === inspectedCard.artKey ? 'Painting AI Art...' : 'Regenerate Art'}
                </button>
                <button
                  type="button"
                  onClick={() => setInspectedCard(null)}
                  className="btn-bronze-stone px-6 py-2 rounded font-display text-xs font-bold tracking-wider cursor-pointer"
                >
                  CLOSE
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {modifyingAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
          role="dialog"
          aria-modal="true"
        >
          <div className="relative w-full max-w-[560px] fantasy-panel rounded-xl p-6 text-[#f3ead8]">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-[#f5cf87] flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-amber-400" />
                MODIFY ARTWORK: {modifyingAsset.title}
              </h3>
              <button
                type="button"
                onClick={() => setModifyingAsset(null)}
                className="w-7 h-7 rounded bg-[#99382f] text-white flex items-center justify-center font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-[#cbb89a] mb-4">
              Edit the AI generation prompt/description for this asset below. When you click Regenerate with AI, it will paint a new dark-fantasy illustration and auto-update across the battlefield.
            </p>
            <div className="space-y-3 mb-5">
              <label className="block text-xs font-display font-bold text-amber-200 uppercase tracking-wider">
                AI Illustration Prompt
              </label>
              <textarea
                value={modifyingAsset.prompt}
                onChange={(e) =>
                  setModifyingAsset({ ...modifyingAsset, prompt: e.target.value })
                }
                rows={4}
                className="w-full bg-[#0a080d] border border-[#715635] rounded-lg p-3 text-sm text-[#f3ead8] focus:outline-none focus:border-amber-400"
              />
            </div>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setModifyingAsset(null)}
                className="btn-bronze-stone px-4 py-2 rounded text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={regenBusyKey === modifyingAsset.key}
                onClick={async () => {
                  const key = modifyingAsset.key;
                  const prompt = modifyingAsset.prompt;
                  setModifyingAsset(null);
                  await handleRegenAssetArtWithPrompt(key, prompt);
                }}
                className="btn-bronze-gold px-5 py-2 rounded font-display text-xs font-bold tracking-wider cursor-pointer disabled:opacity-50 flex items-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                {regenBusyKey === modifyingAsset?.key ? 'Painting AI...' : 'Regenerate with AI'}
              </button>
            </div>
          </div>
        </div>
      )}
      {assigningCardBack && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
          role="dialog"
          aria-modal="true"
        >
          <div className="relative w-full max-w-[440px] fantasy-panel rounded-xl p-6 text-[#f3ead8] text-center">
            <h3 className="font-display text-lg font-bold text-[#f5cf87] mb-2">
              ASSIGN CARD BACK
            </h3>
            <p className="text-xs text-[#cbb89a] mb-4">
              Choose whether to equip this card back for yourself (Player) or for the Enemy.
            </p>
            <div className="flex justify-center mb-5">
              <div className="w-[120px] aspect-[3/4] rounded-lg overflow-hidden border-2 border-amber-400 shadow-xl">
                <img src={assigningCardBack.src} alt="Card Back Preview" className="w-full h-full object-cover" />
              </div>
            </div>
            <div className="space-y-3">
              <button
                type="button"
                onClick={async () => {
                  soundEngine.playClick();
                  await onAssignArtKey?.('card-back', assigningCardBack.src);
                  setAssigningCardBack(null);
                }}
                className="w-full btn-bronze-gold py-2.5 rounded font-display text-xs font-bold tracking-wider cursor-pointer"
              >
                Assign to Player (Me)
              </button>
              <button
                type="button"
                onClick={async () => {
                  soundEngine.playClick();
                  await onAssignArtKey?.('card-back-enemy', assigningCardBack.src);
                  setAssigningCardBack(null);
                }}
                className="w-full btn-bronze-purple py-2.5 rounded font-display text-xs font-bold tracking-wider cursor-pointer"
              >
                Assign to Enemy
              </button>
              <button
                type="button"
                onClick={() => {
                  const key = assigningCardBack.key;
                  const src = assigningCardBack.src;
                  setAssigningCardBack(null);
                  setModifyingAsset({
                    key,
                    title: 'Modify Card Back Prompt',
                    prompt: AI_ART_PROMPTS[key]?.prompt || 'Dark fantasy ornate trading card back',
                  });
                }}
                className="w-full btn-bronze-stone py-2 rounded text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Modify Artwork Prompt
              </button>
              <button
                type="button"
                onClick={() => setAssigningCardBack(null)}
                className="w-full py-1.5 text-xs text-[#b5a58d] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {attackPreviewModalOpen && selectedAttackCard && (
        <AttackPreviewModal
          attackerCard={selectedAttackCard}
          enemyCards={cards}
          attackArtId={attackArtId}
          attackModeLabel={activeAttackMode?.label ?? null}
          cachedArtMap={cachedArtMap}
          onClose={() => setAttackPreviewModalOpen(false)}
        />
      )}

      {effectPreviewModalOpen && selectedEffectCard && activeEffectMode && (
        <EffectPreviewModal
          card={selectedEffectCard}
          modeId={activeEffectMode.id}
          visualArtId={visualArtId}
          durationMs={durationMs}
          cachedArtMap={cachedArtMap}
          onClose={() => setEffectPreviewModalOpen(false)}
        />
      )}

      {summonPreviewModalOpen && selectedSummonCard && (
        <SummonPreviewModal
          card={selectedSummonCard}
          summonArtId={summonArtId}
          cachedArtMap={cachedArtMap}
          onClose={() => setSummonPreviewModalOpen(false)}
        />
      )}

      {/* Hover preview for the Effect Triggers card picker */}
      {effectInspect && (
        <div
          data-testid="effect-trigger-card-inspect"
          className="fixed z-50 pointer-events-none drop-shadow-[0_18px_40px_rgba(0,0,0,0.95)]"
          style={inspectStyle(effectInspect.rect)}
        >
          <GameCard
            card={effectInspect.card}
            cachedArtMap={cachedArtMap}
            socketLayout="none"
            enableTilt={false}
            compact
            effectOpen
          />
        </div>
      )}
    </div>
  );
};
