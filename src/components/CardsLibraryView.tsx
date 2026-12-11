import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Cog,
  Crosshair,
  Edit3,
  Flame,
  Grid,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Palette,
  RotateCcw,
  Search,
  Shield,
  Shuffle,
  Skull,
  Sparkles,
  Sword,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import type { CardData, ElementType, RarityTier } from '../types/game';
import { GameCard } from './GameCard';
import { POWER_SOCKETS } from '../data/powerSockets';
import { AI_ART_PROMPTS, BUNDLED_ART_URLS } from '../data/artRegistry';
import { PowerSocketIcon } from './PowerSocketIcon';
import { soundEngine } from '../audio/soundEngine';

interface CardsLibraryViewProps {
  cards: CardData[];
  cachedArtMap: Record<string, string>;
  onRegenerateArt: (key: string, prompt: string) => Promise<void>;
  onUploadArtKey?: (key: string, dataUrl: string) => Promise<void>;
  onResetArtKey?: (key: string) => Promise<void>;
  onAssignArtKey?: (targetKey: string, url: string) => Promise<void>;
  onBack: () => void;
  onDeleteCustomCard?: (cardId: string) => void;
}

type MainCategory = 'general' | 'art-forge' | 'core-principles';
type GeneralSubTab = 'tutorial' | 'all';
type ArtForgeSubTab = 'arena-art' | 'effect-triggers' | 'attack-modes' | 'target-impacts';
type CoreSubTab = 'trigger-abilities' | 'summoned-tokens' | 'combat-rules';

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
}) => {
  const [mainCategory, setMainCategory] = useState<MainCategory>('general');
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
            <div className="fantasy-panel rounded-xl p-6">
              <h2 className="font-display text-xl font-bold tracking-wider text-[#f5d28c] mb-2">
                EFFECT TRIGGERS &amp; STATUS CONDITIONS
              </h2>
              <p className="text-sm text-[#c8b99f] mb-6">
                Cards inflict ongoing status effects and power triggers during tactical combat. Here is how each status operates:
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="fantasy-inset rounded-lg p-4 space-y-2">
                  <div className="flex items-center gap-2 text-amber-400 font-display font-bold">
                    <Flame className="w-5 h-5" />
                    <span>BURN &amp; MAGMA</span>
                  </div>
                  <p className="text-xs text-[#d6c9b2] leading-relaxed">
                    Deals ongoing fire damage at the start of the afflicted unit&apos;s turn and scales critical executioner abilities.
                  </p>
                </div>
                <div className="fantasy-inset rounded-lg p-4 space-y-2">
                  <div className="flex items-center gap-2 text-purple-400 font-display font-bold">
                    <Skull className="w-5 h-5" />
                    <span>SKULL CURSE &amp; VOID</span>
                  </div>
                  <p className="text-xs text-[#d6c9b2] leading-relaxed">
                    Reduces enemy attack power by 25% and leeches health back to the caster whenever the cursed unit casts an ability.
                  </p>
                </div>
                <div className="fantasy-inset rounded-lg p-4 space-y-2">
                  <div className="flex items-center gap-2 text-sky-400 font-display font-bold">
                    <Zap className="w-5 h-5" />
                    <span>HASTE &amp; OVERCHARGE</span>
                  </div>
                  <p className="text-xs text-[#d6c9b2] leading-relaxed">
                    Boosts casting speed and overcharges abilities when the caster&apos;s power exceeds the defender&apos;s rating.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {mainCategory === 'art-forge' && artForgeSubTab === 'attack-modes' && (
          <div className="space-y-6">
            <div className="fantasy-panel rounded-xl p-6">
              <h2 className="font-display text-xl font-bold tracking-wider text-[#f5d28c] mb-2">
                BATTLEFIELD ATTACK MODES
              </h2>
              <p className="text-sm text-[#c8b99f] mb-6">
                Hovering over a card on the field and scrolling the mouse wheel opens the curved 5-hexagon effect wheel, letting you select between Strike, Heal, Shield, Lightning, and Curse modes.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                {[
                  { title: 'Strike Mode', desc: 'Direct weapon strike inflicting base attack damage plus elemental scaling.' },
                  { title: 'Healing Mode', desc: 'Restores health to damaged allies on the board with glowing vitality.' },
                  { title: 'Shield Mode', desc: 'Erects an arcane barrier absorbing incoming strike damage.' },
                  { title: 'Chain Lightning', desc: 'Arcs high-voltage energy through enemy defenses.' },
                  { title: 'Curse Mode', desc: 'Afflicts foes with shadow hexes and soul drain.' },
                ].map((modeItem, idx) => (
                  <div key={idx} className="fantasy-inset rounded-lg p-4 text-center space-y-2">
                    <div className="font-display text-sm font-bold text-amber-300">{modeItem.title}</div>
                    <p className="text-xs text-[#b8aa93] leading-snug">{modeItem.desc}</p>
                  </div>
                ))}
              </div>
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
    </div>
  );
};
