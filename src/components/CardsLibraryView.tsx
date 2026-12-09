import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Grid,
  HelpCircle,
  Image as ImageIcon,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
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
  onBack: () => void;
  onDeleteCustomCard?: (cardId: string) => void;
}

type LibraryMode = 'tutorial' | 'all' | 'arena-art';

const ARENA_ART_ASSETS = [
  {
    key: 'card-back',
    title: 'Ornate Card Back',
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
  onBack,
  onDeleteCustomCard,
}) => {
  const [mode, setMode] = useState<LibraryMode>('tutorial');
  const [tutorialCardId, setTutorialCardId] = useState<string>(
    cards[0]?.id || 'card-shadow-fiend'
  );
  const [tutorialEffectOpen, setTutorialEffectOpen] = useState(false);
  const [regenBusyKey, setRegenBusyKey] = useState<string | null>(null);
  const [regenError, setRegenError] = useState<string | null>(null);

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
      {/* Top Bar */}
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

        {/* Two Mode Tabs matching Screenshot 3 */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setMode('tutorial');
            }}
            className={`px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-lg font-display text-xs sm:text-sm font-bold tracking-wider flex items-center gap-2 cursor-pointer whitespace-nowrap transition-all ${
              mode === 'tutorial'
                ? 'btn-bronze-gold text-amber-100 ring-2 ring-amber-300/60'
                : 'btn-bronze-stone text-[#cfc2ab]'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Tutorial Show
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setMode('all');
            }}
            className={`px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-lg font-display text-xs sm:text-sm font-bold tracking-wider flex items-center gap-2 cursor-pointer whitespace-nowrap transition-all ${
              mode === 'all'
                ? 'btn-bronze-gold text-amber-100 ring-2 ring-amber-300/60'
                : 'btn-bronze-stone text-[#cfc2ab]'
            }`}
          >
            <Grid className="w-4 h-4" />
            Show All Cards ({cards.length})
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setMode('arena-art');
            }}
            className={`px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-lg font-display text-xs sm:text-sm font-bold tracking-wider flex items-center gap-2 cursor-pointer whitespace-nowrap transition-all ${
              mode === 'arena-art'
                ? 'btn-bronze-gold text-amber-100 ring-2 ring-amber-300/60'
                : 'btn-bronze-stone text-[#cfc2ab]'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            Arena &amp; Pile Art
          </button>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {mode === 'tutorial' && tutorialCard && (
          <div className="space-y-8">
            {/* Tutorial Controls Header */}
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

            {/* 2-Column Anatomy Showcase matching Screenshot 4 */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left: Interactive Showcase Card */}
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

              {/* Right: Anatomy Guide + 5 Power-Up Sockets */}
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

                {/* 5 Power-Up Sockets Panel matching Screenshot 4 Panel 3 */}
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

        {mode === 'all' && (
          <div className="space-y-6">
            {/* Filter Toolbar */}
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

        {mode === 'arena-art' && (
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
                        onClick={() => handleRegenAssetArt(asset.key, asset.title)}
                        className="flex-1 min-w-[130px] btn-bronze-gold px-3 py-2 rounded font-display text-xs font-bold tracking-wider flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {isBusy ? 'Painting AI...' : 'Regenerate AI'}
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
    </div>
  );
};
