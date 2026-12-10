import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Crown,
  Play,
  Save,
  Search,
  Swords,
  Trash2,
} from 'lucide-react';
import type { BattleDecksState, CardData, ElementType, RarityTier } from '../types/game';
import {
  MAX_BATTLE_DECK_COPIES,
  MAX_BATTLE_DECK_SIZE,
  MIN_EQUIPPABLE_BATTLE_DECK,
} from '../game/cardLogic';
import { FantasyArt } from './FantasyArt';
import { BattleCardTile } from './BattleCardTile';
import { GameCard } from './GameCard';
import { ElementEmblem } from './PowerSocketIcon';
import { soundEngine } from '../audio/soundEngine';

interface BattleDeckBuilderViewProps {
  cards: CardData[];
  cachedArtMap: Record<string, string>;
  battleDecks: BattleDecksState;
  onPersist: (state: BattleDecksState) => void;
  onBack: () => void;
  onEnterBattle: (state: BattleDecksState) => void;
}

const RARITY_OPTIONS: ('ALL' | RarityTier)[] = ['ALL', 'COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY'];
const MAX_SAVED_DECKS = 12;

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

const inputClass =
  'bg-[#141110] border border-[#5b472f] rounded px-2 py-1.5 text-xs text-[#f3ead8] placeholder:text-[#7a6c58] focus:outline-none focus:border-amber-400/80';
const labelClass = 'block text-[8.5px] font-display font-bold tracking-[0.14em] text-[#b8aa93] mb-1';

export const BattleDeckBuilderView: React.FC<BattleDeckBuilderViewProps> = ({
  cards,
  cachedArtMap,
  battleDecks,
  onPersist,
  onBack,
  onEnterBattle,
}) => {
  const [decks, setDecks] = useState(battleDecks.decks);
  const [equippedIndex, setEquippedIndex] = useState(battleDecks.equippedIndex);
  const [activeIdx, setActiveIdx] = useState(battleDecks.equippedIndex);

  const firstActive = battleDecks.decks[battleDecks.equippedIndex] ?? battleDecks.decks[0];
  const [draftName, setDraftName] = useState(firstActive?.name ?? 'NEW DECK');
  const [leadHeroId, setLeadHeroId] = useState(firstActive?.leadHeroId ?? cards[0]?.id ?? '');
  const [deckIds, setDeckIds] = useState<string[]>(firstActive?.cardIds ?? []);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [elementFilter, setElementFilter] = useState<'ALL' | ElementType>('ALL');
  const [rarityFilter, setRarityFilter] = useState<'ALL' | RarityTier>('ALL');
  const [powerMin, setPowerMin] = useState('0');
  const [powerMax, setPowerMax] = useState('100');
  const [attackMin, setAttackMin] = useState('0');
  const [attackMax, setAttackMax] = useState('1000');
  const [showEffectText, setShowEffectText] = useState(true);
  // Hover inspect: the hovered card plus the anchor rect of the grid tile.
  const [inspect, setInspect] = useState<{ card: CardData; rect: DOMRect } | null>(null);

  const elements = useMemo(() => {
    const seen: ElementType[] = [];
    for (const c of cards) if (!seen.includes(c.element)) seen.push(c.element);
    return seen;
  }, [cards]);

  const deckCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const id of deckIds) map.set(id, (map.get(id) ?? 0) + 1);
    return map;
  }, [deckIds]);

  const deckCards = useMemo(
    () =>
      Array.from(deckCounts.entries())
        .map(([id, count]) => ({ card: cards.find((c) => c.id === id), count, id }))
        .filter((row): row is { card: CardData; count: number; id: string } => Boolean(row.card)),
    [deckCounts, cards]
  );

  const leadCard = cards.find((c) => c.id === leadHeroId);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    const pMin = Number(powerMin) || 0;
    const pMax = powerMax === '' ? 100 : Number(powerMax) || 100;
    const aMin = Number(attackMin) || 0;
    const aMax = attackMax === '' ? 1000 : Number(attackMax) || 1000;
    return cards.filter((c) => {
      if (elementFilter !== 'ALL' && c.element !== elementFilter) return false;
      if (rarityFilter !== 'ALL' && c.rarity !== rarityFilter) return false;
      if (c.power < pMin || c.power > pMax) return false;
      if (c.attack < aMin || c.attack > aMax) return false;
      if (
        q &&
        !`${c.name} ${c.effectText} ${c.element} ${c.rarity}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [cards, search, elementFilter, rarityFilter, powerMin, powerMax, attackMin, attackMax]);

  // Mana curve: card counts per 10-power bucket
  const manaCurve = useMemo(() => {
    const buckets = Array.from({ length: 10 }, () => 0);
    for (const id of deckIds) {
      const card = cards.find((c) => c.id === id);
      if (!card) continue;
      buckets[Math.min(9, Math.max(0, Math.floor(card.power / 10)))]++;
    }
    return buckets;
  }, [deckIds, cards]);
  const manaMax = Math.max(1, ...manaCurve);
  const avgPower =
    deckIds.length > 0
      ? Math.round(
          deckIds.reduce((sum, id) => sum + (cards.find((c) => c.id === id)?.power ?? 0), 0) /
            deckIds.length
        )
      : 0;

  const persist = (next: BattleDecksState) => {
    setDecks(next.decks);
    setEquippedIndex(next.equippedIndex);
    onPersist(next);
  };

  const commitDraft = (equip: boolean, enterBattle: boolean): BattleDecksState | null => {
    const name = draftName.trim().toUpperCase().slice(0, 24) || `DECK ${activeIdx + 1}`;
    if ((equip || enterBattle) && !leadHeroId) {
      setNotice('Choose a Lead Hero before equipping this deck.');
      return null;
    }
    if ((equip || enterBattle) && deckIds.length < MIN_EQUIPPABLE_BATTLE_DECK) {
      setNotice(
        `Battle decks need at least ${MIN_EQUIPPABLE_BATTLE_DECK} cards to equip (now ${deckIds.length}/${MAX_BATTLE_DECK_SIZE}).`
      );
      return null;
    }
    const nextDecks = decks.map((d, i) =>
      i === activeIdx ? { ...d, name, leadHeroId, cardIds: deckIds } : d
    );
    const next: BattleDecksState = {
      decks: nextDecks,
      equippedIndex: equip || enterBattle ? activeIdx : equippedIndex,
    };
    persist(next);
    setDraftName(name);
    if (enterBattle) {
      soundEngine.playVictory();
      setNotice(`Equipped "${name}" — entering battle!`);
      onEnterBattle(next);
    } else if (equip) {
      soundEngine.playVictory();
      setNotice(`Saved & equipped "${name}" (${deckIds.length} cards).`);
    } else {
      soundEngine.playClick();
      setNotice(`Saved "${name}" (${deckIds.length} cards).`);
    }
    return next;
  };

  const loadDeck = (idx: number) => {
    const deck = decks[idx];
    if (!deck) return;
    soundEngine.playClick();
    setActiveIdx(idx);
    setDraftName(deck.name);
    setLeadHeroId(deck.leadHeroId);
    setDeckIds(deck.cardIds);
    setNotice(`Loaded deck "${deck.name}".`);
  };

  const createNewDeck = () => {
    if (decks.length >= MAX_SAVED_DECKS) {
      setNotice(`Deck vault is full (${MAX_SAVED_DECKS} decks max).`);
      return;
    }
    soundEngine.playClick();
    const entry = {
      name: `NEW DECK ${decks.length + 1}`,
      leadHeroId: cards[0]?.id ?? '',
      cardIds: [] as string[],
    };
    const nextDecks = [...decks, entry];
    persist({ decks: nextDecks, equippedIndex });
    setActiveIdx(nextDecks.length - 1);
    setDraftName(entry.name);
    setLeadHeroId(entry.leadHeroId);
    setDeckIds([]);
    setNotice('New empty deck created — add cards, then Save Deck.');
  };

  const addCopy = (card: CardData) => {
    const count = deckCounts.get(card.id) ?? 0;
    if (count >= MAX_BATTLE_DECK_COPIES) {
      setNotice(`${card.name} is already at max copies (${MAX_BATTLE_DECK_COPIES}).`);
      return;
    }
    if (deckIds.length >= MAX_BATTLE_DECK_SIZE) {
      setNotice(`Deck is full (${MAX_BATTLE_DECK_SIZE} cards max).`);
      return;
    }
    soundEngine.playClick();
    setNotice(null);
    setDeckIds((prev) => [...prev, card.id]);
  };

  const removeCopy = (cardId: string) => {
    soundEngine.playClick();
    setDeckIds((prev) => {
      const idx = prev.lastIndexOf(cardId);
      if (idx === -1) return prev;
      const next = [...prev];
      next.splice(idx, 1);
      return next;
    });
  };

  const setLead = (card: CardData) => {
    soundEngine.playClick();
    setLeadHeroId(card.id);
    setNotice(`${card.name} set as Lead Hero (center Slot 5).`);
  };

  // Keep the inspect card fully on screen: prefer the tile's right side,
  // flip to the left near the edge, and clamp vertically.
  const inspectStyle = (rect: DOMRect) => {
    const popW = 240;
    const popH = 210;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    let left = rect.right + 14;
    if (left + popW > vw - 10) left = rect.left - popW - 14;
    if (left < 10) left = Math.max(10, Math.min(vw - popW - 10, rect.left));
    const top = Math.max(10, Math.min(rect.top - 16, vh - popH - 10));
    return { left, top };
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#0d1016] text-[#f3ead8] flex flex-col">
      {/* Header */}
      <header className="relative border-b border-[#5b472f] bg-[#171311] px-4 sm:px-6 py-3 flex items-center gap-3">
        <button
          type="button"
          onClick={() => { soundEngine.playClick(); onBack(); }}
          className="btn-bronze-stone px-3 py-1.5 rounded-md flex items-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <h1 className="flex-1 text-center font-display text-base sm:text-xl font-extrabold tracking-[0.14em] text-[#f3cf88] truncate">
          BATTLE DECK BUILDER - FORGE YOUR ARMY
        </h1>
        <span
          title="Deck Builder"
          className="hidden sm:flex w-7 h-7 rounded-full items-center justify-center font-display text-[10px] font-extrabold text-[#3a2a12] bg-[radial-gradient(circle_at_35%_30%,#fde68a,#d99b38_60%,#9a631b)] border border-amber-200/70 shadow shrink-0"
        >
          +1
        </span>
      </header>

      {/* Toolbar: deck identity + saved decks + filters */}
      <section className="border-b border-[#403222] bg-[#141110] px-4 sm:px-6 py-3 space-y-2.5">
        <div className="max-w-[1420px] mx-auto space-y-2.5">
          {/* Row 1: active deck / saved decks */}
          <div className="flex flex-col lg:flex-row lg:items-end gap-2.5 lg:justify-between">
            <div className="flex items-end gap-2 min-w-0">
              <div className="min-w-0">
                <label className={labelClass} htmlFor="battle-deck-name">ACTIVE NAME:</label>
                <input
                  id="battle-deck-name"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value.toUpperCase())}
                  maxLength={24}
                  className={`${inputClass} w-52 max-w-full font-display font-bold tracking-wider`}
                  placeholder="DECK NAME"
                />
              </div>
              <button
                type="button"
                onClick={() => { soundEngine.playClick(); setNotice(`Deck renamed to "${draftName.trim().toUpperCase() || 'UNNAMED'}".`); }}
                className="btn-bronze-gold px-2.5 py-1.5 rounded font-display text-[10px] font-bold tracking-wider cursor-pointer whitespace-nowrap shrink-0"
              >
                RENAME DECK
              </button>
            </div>

            <div className="flex items-end gap-2 lg:justify-end">
              <div>
                <label className={labelClass} htmlFor="battle-saved-decks">SAVED DECKS ({decks.length}):</label>
                <select
                  id="battle-saved-decks"
                  value={activeIdx}
                  onChange={(e) => loadDeck(Number(e.target.value))}
                  className={`${inputClass} w-56 max-w-full cursor-pointer`}
                >
                  {decks.map((deck, i) => (
                    <option key={`${deck.name}-${i}`} value={i}>
                      DECK {i + 1}: {deck.name}
                      {i === equippedIndex ? '  ✓ EQUIPPED' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={createNewDeck}
                className="btn-bronze-stone px-3 py-1.5 rounded-md text-[10.5px] font-display font-bold tracking-wider whitespace-nowrap cursor-pointer"
              >
                + CREATE NEW DECK
              </button>
            </div>
          </div>

          {/* Row 2: filters */}
          <div className="flex flex-wrap items-end gap-x-4 gap-y-2.5">
            <div className="min-w-[210px] flex-1 max-w-[320px]">
              <label className={labelClass} htmlFor="battle-deck-search">ADVANCED FILTER &amp; SEARCH:</label>
              <div className="relative">
                <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#8a7d6a] pointer-events-none" />
                <input
                  id="battle-deck-search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className={`${inputClass} w-full pl-7`}
                  placeholder="Search Name, Effect, Stats..."
                />
              </div>
            </div>

            <div>
              <span className={labelClass}>ELEMENT / TYPE:</span>
              <div className="flex flex-wrap gap-1.5 max-w-[430px]">
                <button
                  type="button"
                  onClick={() => setElementFilter('ALL')}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wider border cursor-pointer transition-colors ${
                    elementFilter === 'ALL'
                      ? 'bg-amber-400/90 text-[#241a0c] border-amber-200'
                      : 'bg-[#1d1813] text-[#cfc1a8] border-[#5b472f] hover:border-amber-400/70'
                  }`}
                >
                  All
                </button>
                {elements.map((el) => (
                  <button
                    key={el}
                    type="button"
                    onClick={() => setElementFilter(el)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wider border cursor-pointer transition-colors inline-flex items-center gap-1 ${
                      elementFilter === el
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

            <div>
              <span className={labelClass}>POWER RANGE:</span>
              <div className="flex items-center gap-1 text-[10px] text-[#8a7d6a]">
                <input type="number" min={0} max={100} value={powerMin} onChange={(e) => setPowerMin(e.target.value)} className={`${inputClass} w-14`} aria-label="Minimum power" />
                <span>-</span>
                <input type="number" min={0} max={100} value={powerMax} onChange={(e) => setPowerMax(e.target.value)} className={`${inputClass} w-14`} aria-label="Maximum power" />
              </div>
            </div>

            <div>
              <span className={labelClass}>ATTACK RANGE:</span>
              <div className="flex items-center gap-1 text-[10px] text-[#8a7d6a]">
                <input type="number" min={0} max={1000} step={10} value={attackMin} onChange={(e) => setAttackMin(e.target.value)} className={`${inputClass} w-16`} aria-label="Minimum attack" />
                <span>-</span>
                <input type="number" min={0} max={1000} step={10} value={attackMax} onChange={(e) => setAttackMax(e.target.value)} className={`${inputClass} w-16`} aria-label="Maximum attack" />
              </div>
            </div>

            <div>
              <label className={labelClass} htmlFor="battle-deck-rarity">RARITY:</label>
              <select
                id="battle-deck-rarity"
                value={rarityFilter}
                onChange={(e) => setRarityFilter(e.target.value as 'ALL' | RarityTier)}
                className={`${inputClass} w-32 cursor-pointer`}
              >
                {RARITY_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r === 'ALL' ? 'All' : r.charAt(0) + r.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end gap-2 ml-auto">
              <span className="text-[8.5px] font-display font-bold tracking-[0.14em] text-[#b8aa93] pb-2 hidden xl:inline">
                SHOW CARD EFFECT TEXT:
              </span>
              <div className="flex rounded-full overflow-hidden border border-[#5b472f] shrink-0">
                <button
                  type="button"
                  onClick={() => setShowEffectText(true)}
                  aria-pressed={showEffectText}
                  className={`px-2.5 py-1 text-[10px] font-bold tracking-wider cursor-pointer ${showEffectText ? 'bg-amber-400 text-[#241a0c]' : 'bg-[#1d1813] text-[#8a7d6a]'}`}
                >
                  ON
                </button>
                <button
                  type="button"
                  onClick={() => setShowEffectText(false)}
                  aria-pressed={!showEffectText}
                  className={`px-2.5 py-1 text-[10px] font-bold tracking-wider cursor-pointer ${!showEffectText ? 'bg-amber-400 text-[#241a0c]' : 'bg-[#1d1813] text-[#8a7d6a]'}`}
                >
                  OFF
                </button>
              </div>
            </div>
          </div>

          {notice && (
            <p className="text-[11px] font-semibold text-emerald-300 max-w-[720px]">{notice}</p>
          )}
        </div>
      </section>

      {/* Card vault grid — the same in-game battle cards */}
      <main className="flex-1 w-full max-w-[1420px] mx-auto px-4 sm:px-6 py-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-xs font-bold tracking-[0.16em] text-[#f3cf88]">
            CARD VAULT ({filteredCards.length} SHOWN)
          </h2>
          <span className="text-[10px] text-[#8a7d6a] hidden sm:inline">
            Click a card to add a copy · crown sets Lead Hero · right-click removes a copy
          </span>
        </div>

        {filteredCards.length === 0 ? (
          <div className="fantasy-inset rounded-xl py-14 text-center text-sm text-[#b8aa93]">
            No cards match those filters. Widen the Power / Attack ranges or clear the search.
          </div>
        ) : (
          <div className="grid grid-cols-4 sm:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8 justify-items-center gap-x-2 gap-y-4">
            {filteredCards.map((card) => {
              const count = deckCounts.get(card.id) ?? 0;
              const isLead = leadHeroId === card.id;
              return (
                <div key={card.id} className="relative flex justify-center">
                  <BattleCardTile
                    card={card}
                    cachedArtMap={cachedArtMap}
                    variant="hand"
                    isSelected={isLead}
                    ariaLabel={`Add ${card.name} to battle deck (${card.power} power, ${card.attack} attack, ${card.health} health)`}
                    onClick={() => addCopy(card)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      removeCopy(card.id);
                    }}
                    onHoverStart={(el) => setInspect({ card, rect: el.getBoundingClientRect() })}
                    onHoverEnd={() => setInspect(null)}
                  />
                  {/* In-deck count badge */}
                  {count > 0 && (
                    <span className="pointer-events-none absolute -top-1.5 -right-1.5 z-10 min-w-5 h-5 px-1 rounded-full bg-amber-400 text-[#241a0c] font-display text-[10px] font-extrabold flex items-center justify-center border border-amber-200 shadow tabular-nums">
                      ×{count}
                    </span>
                  )}
                  {/* Set Lead Hero */}
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setLead(card); }}
                    aria-label={`Set ${card.name} as Lead Hero`}
                    title="Set as Lead Hero"
                    className={`absolute -bottom-1.5 -right-1.5 z-10 w-6 h-6 rounded-full flex items-center justify-center border shadow cursor-pointer transition-colors ${
                      isLead
                        ? 'bg-amber-400 border-amber-200 text-[#241a0c]'
                        : 'bg-black/75 border-amber-400/60 text-amber-300 hover:bg-amber-400 hover:text-[#241a0c]'
                    }`}
                  >
                    <Crown className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Hover inspect — the game's big card with effect text */}
      {inspect && (
        <div
          data-testid="deck-card-inspect"
          className="fixed z-50 pointer-events-none drop-shadow-[0_18px_40px_rgba(0,0,0,0.95)]"
          style={inspectStyle(inspect.rect)}
        >
          <GameCard
            card={inspect.card}
            cachedArtMap={cachedArtMap}
            socketLayout="none"
            enableTilt={false}
            compact
            effectOpen={showEffectText}
          />
        </div>
      )}

      {/* Bottom bar: Lead Hero | deck contents strip | save actions */}
      <footer className="sticky bottom-0 z-30 border-t border-[#5b472f] bg-[#141110]/97 backdrop-blur-sm px-4 sm:px-6 py-2.5">
        <div className="max-w-[1420px] mx-auto flex flex-col lg:flex-row items-stretch gap-2.5">
          {/* Lead Hero Slot */}
          <section className="fantasy-panel rounded-lg px-3 py-2 w-full lg:w-[190px] shrink-0">
            <h3 className="font-display text-[10px] font-extrabold tracking-[0.16em] text-[#f3cf88] text-center">
              LEAD HERO SLOT
            </h3>
            {leadCard ? (
              <div className="mt-1.5 flex items-center gap-2 min-w-0">
                <div className="relative w-[46px] h-[62px] rounded-md overflow-hidden border-2 border-[#8b8f96] shrink-0">
                  <FantasyArt artKey={leadCard.artKey} customArtUrl={leadCard.customArtUrl} cachedArtMap={cachedArtMap} alt={leadCard.name} />
                  <span
                    className="absolute top-0.5 right-0.5 min-w-4 h-4 px-0.5 rounded-full flex items-center justify-center border border-amber-300 font-display text-[8px] font-extrabold text-white tabular-nums"
                    style={{ background: 'radial-gradient(circle at 35% 30%, #60a5fa 0%, #1d4ed8 58%, #0f172a 100%)' }}
                  >
                    {leadCard.power}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="font-display text-[11px] font-bold text-[#f3ead8] truncate">{leadCard.name}</div>
                  <div className="text-[9px] font-mono-nums text-[#b8aa93]">
                    ATK {leadCard.attack} · HP {leadCard.health}
                  </div>
                  <div className="text-[8px] text-[#8a7d6a] truncate">{leadCard.element}</div>
                  <button
                    type="button"
                    onClick={() => { soundEngine.playClick(); setLeadHeroId(''); setNotice('Lead Hero cleared — click a crown on any card to set one.'); }}
                    className="text-[8.5px] font-bold tracking-wider text-[#8a7d6a] hover:text-rose-300 cursor-pointer"
                  >
                    REMOVE LEAD
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-1.5 rounded-md border border-dashed border-[#6e5638] py-3 px-2 text-center text-[9px] font-display tracking-wider text-[#8a7d6a] leading-relaxed">
                NO LEAD HERO
                <span className="block text-[8px] font-sans tracking-normal">Click a crown on any card</span>
              </div>
            )}
          </section>

          {/* Deck contents strip — card pictures at the bottom */}
          <section className="fantasy-panel rounded-lg px-3 py-2 flex-1 min-w-0">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h3 className="font-display text-[11px] font-extrabold tracking-[0.16em] text-[#f3cf88] tabular-nums">
                DECK CARDS ({deckIds.length} / {MAX_BATTLE_DECK_SIZE})
              </h3>
              <div className="flex items-center gap-3">
                <div className="hidden sm:flex items-end gap-[3px] h-6" title="Total power curve" aria-hidden="true">
                  {manaCurve.map((n, i) => (
                    <span
                      key={i}
                      className="w-[5px] rounded-t-sm bg-gradient-to-t from-[#7c4a12] via-[#d99b38] to-[#fde68a]"
                      style={{ height: `${Math.max(10, (n / manaMax) * 100)}%` }}
                    />
                  ))}
                </div>
                <span className="text-[9px] font-mono-nums text-[#b8aa93] whitespace-nowrap">AVG PWR {avgPower}</span>
                {deckIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => { soundEngine.playClick(); setDeckIds([]); setNotice('Deck emptied.'); }}
                    className="inline-flex items-center gap-1 text-[9px] font-bold tracking-wider text-[#8a7d6a] hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" /> CLEAR
                  </button>
                )}
              </div>
            </div>
            <div className="mt-1.5 flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5 items-center min-h-[64px]">
              {deckCards.length === 0 ? (
                <p className="text-[10.5px] text-[#8a7d6a] px-1">
                  No cards yet — click cards in the vault above to add copies.
                </p>
              ) : (
                deckCards.map(({ card, count }) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => removeCopy(card.id)}
                    title={`${card.name} — click to remove one copy`}
                    aria-label={`Remove one copy of ${card.name}`}
                    className="relative shrink-0 w-[46px] h-[62px] rounded-[5px] overflow-hidden border border-[#8b8f96] bg-[#0b0d12] hover:border-rose-300 cursor-pointer transition-colors shadow-[0_2px_8px_rgba(0,0,0,0.7)]"
                  >
                    <FantasyArt artKey={card.artKey} customArtUrl={card.customArtUrl} cachedArtMap={cachedArtMap} alt={card.name} />
                    <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/80 text-[7.5px] font-bold text-amber-200 text-center truncate px-0.5 py-px tabular-nums">
                      {card.power}
                    </span>
                    {count > 1 && (
                      <span className="pointer-events-none absolute top-0 right-0 px-1 rounded-bl bg-amber-400 text-[#241a0c] text-[8px] font-extrabold leading-3.5">
                        ×{count}
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>
          </section>

          {/* Save actions */}
          <div className="w-full lg:w-[200px] shrink-0 flex flex-col gap-1.5 justify-center">
            <button
              type="button"
              onClick={() => commitDraft(false, false)}
              className="btn-bronze-gold py-2 rounded-lg font-display text-xs font-bold tracking-wider cursor-pointer inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              <Save className="w-4 h-4" />
              SAVE DECK
            </button>
            <button
              type="button"
              onClick={() => commitDraft(true, false)}
              className="btn-bronze-orange py-2 rounded-lg font-display text-xs font-bold tracking-wider text-white cursor-pointer inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              <Check className="w-4 h-4" />
              SAVE &amp; EQUIP
            </button>
            <button
              type="button"
              onClick={() => commitDraft(true, true)}
              className="py-1.5 rounded-lg border border-sky-400/60 bg-sky-950/50 hover:bg-sky-900/60 font-display text-[10px] font-bold tracking-wider text-sky-200 cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
            >
              <Play className="w-3 h-3 fill-current" />
              ENTER BATTLE
            </button>
            <p className="text-center text-[8.5px] text-[#8a7d6a] leading-tight inline-flex items-center justify-center gap-1">
              <Swords className="w-2.5 h-2.5 shrink-0" />
              MIN {MIN_EQUIPPABLE_BATTLE_DECK} · MAX {MAX_BATTLE_DECK_SIZE} · equipped deck powers Battle Mode
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
};
