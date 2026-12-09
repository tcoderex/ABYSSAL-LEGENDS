import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Crown,
  Heart,
  Minus,
  Play,
  Plus,
  Save,
  Search,
  Sword,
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
  const [inspectedId, setInspectedId] = useState<string | null>(null);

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

      {/* Filter & Deck Toolbar */}
      <section className="border-b border-[#403222] bg-[#141110] px-4 sm:px-6 py-3.5">
        <div className="max-w-[1420px] mx-auto grid grid-cols-2 lg:grid-cols-[minmax(220px,300px)_minmax(240px,320px)_minmax(260px,1fr)_auto] gap-x-5 gap-y-3 items-end">
          <div>
            <label className={labelClass} htmlFor="battle-deck-name">ACTIVE NAME:</label>
            <div className="flex gap-1.5">
              <input
                id="battle-deck-name"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value.toUpperCase())}
                maxLength={24}
                className={`${inputClass} flex-1 min-w-0 font-display font-bold tracking-wider`}
                placeholder="DECK NAME"
              />
              <button
                type="button"
                onClick={() => { soundEngine.playClick(); setNotice(`Deck renamed to "${draftName.trim().toUpperCase() || 'UNNAMED'}".`); }}
                className="btn-bronze-gold px-2.5 py-1.5 rounded font-display text-[10px] font-bold tracking-wider cursor-pointer whitespace-nowrap shrink-0"
              >
                RENAME DECK
              </button>
            </div>
          </div>

          <div className="col-span-2 lg:col-span-1">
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

          <div className="col-span-2 lg:col-span-1">
            <span className={labelClass}>ELEMENT / TYPE:</span>
            <div className="flex flex-wrap gap-1.5">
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

          <div className="col-span-2 lg:col-span-1 flex items-end gap-2 justify-end">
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

          <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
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
            {notice && <span className="text-[11px] font-semibold text-emerald-300 max-w-[420px]">{notice}</span>}
          </div>
        </div>
      </section>

      {/* Main: pool grid + right rail */}
      <div className="flex-1 w-full max-w-[1420px] mx-auto px-4 sm:px-6 py-4 sm:py-5 flex flex-col xl:flex-row gap-4 items-start">
        <main className="flex-1 min-w-0 w-full">
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="font-display text-xs font-bold tracking-[0.16em] text-[#f3cf88]">
              CARD VAULT ({filteredCards.length} SHOWN)
            </h2>
            <span className="text-[10px] text-[#8a7d6a]">Click a card to add a copy · crown sets Lead Hero · hover to inspect</span>
          </div>

          {filteredCards.length === 0 ? (
            <div className="fantasy-inset rounded-xl py-14 text-center text-sm text-[#b8aa93]">
              No cards match those filters. Widen the Power / Attack ranges or clear the search.
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 2xl:grid-cols-5 gap-2.5 sm:gap-3">
              {filteredCards.map((card) => {
                const count = deckCounts.get(card.id) ?? 0;
                const isLead = leadHeroId === card.id;
                const inspected = inspectedId === card.id;
                return (
                  <div
                    key={card.id}
                    onMouseEnter={() => setInspectedId(card.id)}
                    onMouseLeave={() => setInspectedId(null)}
                    className={`relative rounded-lg p-[3px] bg-gradient-to-b from-[#4a4d52] via-[#23272c] to-[#3d4045] transition-all ${
                      isLead
                        ? 'border-2 border-amber-300 shadow-[0_0_18px_rgba(245,185,66,0.55)]'
                        : 'border-2 border-[#8b8f96] shadow-[0_4px_14px_rgba(0,0,0,0.75)] hover:border-sky-400 hover:shadow-[0_0_16px_rgba(96,165,250,0.45)]'
                    }`}
                    title={`${card.name} · ${card.element} · ${card.rarity}`}
                  >
                    <button
                      type="button"
                      onClick={() => addCopy(card)}
                      aria-label={`Add ${card.name} to battle deck`}
                      className="relative block w-full aspect-[3/4] rounded-[5px] overflow-hidden bg-[#0b0d12] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
                    >
                      <FantasyArt artKey={card.artKey} customArtUrl={card.customArtUrl} cachedArtMap={cachedArtMap} alt={card.name} />
                      <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_16px_rgba(0,0,0,0.8)]" />
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-9 bg-gradient-to-t from-black/90 to-transparent" />
                      {/* Element emblem */}
                      <span className="absolute top-1 left-1 w-4 h-4 rounded-full bg-black/70 border border-amber-300/70 flex items-center justify-center">
                        <ElementEmblem element={card.element} className="w-2.5 h-2.5" />
                      </span>
                      {/* Power orb */}
                      <span
                        className="absolute top-1 right-1 min-w-5 h-5 px-1 rounded-full flex items-center justify-center border border-amber-300 shadow-[0_0_8px_rgba(59,130,246,0.9)] font-display text-[9px] font-extrabold text-white tabular-nums"
                        style={{ background: 'radial-gradient(circle at 35% 30%, #60a5fa 0%, #1d4ed8 58%, #0f172a 100%)' }}
                      >
                        {card.power}
                      </span>
                      {/* In-deck count badge */}
                      {count > 0 && (
                        <span className="absolute top-5 right-1 px-1.5 py-px rounded bg-amber-400 text-[#241a0c] font-display text-[9px] font-extrabold tabular-nums shadow">
                          ×{count}
                        </span>
                      )}
                      {/* Bottom stats */}
                      <span className="absolute inset-x-1 bottom-1 grid grid-cols-[1fr_auto_1fr] items-center text-[9px] font-bold tabular-nums">
                        <span className="justify-self-start inline-flex items-center gap-0.5 text-sky-200">
                          <Sword className="w-2.5 h-2.5" />{card.attack}
                        </span>
                        <span className="justify-self-center font-display text-[8px] tracking-wide text-[#f8eedb] truncate max-w-[64px]">{card.name}</span>
                        <span className="justify-self-end inline-flex items-center gap-0.5 text-rose-200">
                          <Heart className="w-2.5 h-2.5 fill-rose-500 text-rose-500" />{card.health}
                        </span>
                      </span>
                    </button>

                    {/* Set Lead Hero */}
                    <button
                      type="button"
                      onClick={() => setLead(card)}
                      aria-label={`Set ${card.name} as Lead Hero`}
                      title="Set as Lead Hero"
                      className={`absolute left-1 bottom-8 w-6 h-6 rounded-full flex items-center justify-center border shadow cursor-pointer transition-colors ${
                        isLead
                          ? 'bg-amber-400 border-amber-200 text-[#241a0c]'
                          : 'bg-black/75 border-amber-400/60 text-amber-300 hover:bg-amber-400 hover:text-[#241a0c]'
                      }`}
                    >
                      <Crown className="w-3.5 h-3.5" />
                    </button>

                    {/* Hover inspect overlay (Screenshot 3) */}
                    {inspected && showEffectText && (
                      <div className="pointer-events-none absolute inset-x-1.5 top-8 bottom-8 z-20 rounded-md px-2 py-1.5 bg-[#0f0c10]/94 border border-amber-400/85 shadow-[0_8px_20px_rgba(0,0,0,0.95)] flex flex-col items-center justify-center text-center">
                        <div className="font-display font-bold text-[8px] tracking-wider text-amber-300 leading-tight">
                          CARD EFFECT [{card.rarity}]
                        </div>
                        <p className="mt-0.5 text-[8.5px] leading-snug text-[#f5efe2] line-clamp-5">{card.effectText}</p>
                        <div className="mt-1 text-[7.5px] font-mono-nums text-[#b8aa93]">
                          PWR {card.power} · ATK {card.attack} · HP {card.health}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </main>

        {/* Right rail */}
        <aside className="w-full xl:w-[320px] shrink-0 space-y-3.5 xl:sticky xl:top-4">
          {/* Lead Hero Slot */}
          <section className="fantasy-panel rounded-xl p-3.5">
            <h3 className="font-display text-[11px] font-extrabold tracking-[0.16em] text-[#f3cf88] text-center mb-2.5">
              LEAD HERO SLOT
            </h3>
            {leadCard ? (
              <div className="flex flex-col items-center">
                <div className="relative w-24 h-32 rounded-lg overflow-hidden border-2 border-[#8b8f96] shadow-[0_0_18px_rgba(245,185,66,0.35)]">
                  <FantasyArt artKey={leadCard.artKey} customArtUrl={leadCard.customArtUrl} cachedArtMap={cachedArtMap} alt={leadCard.name} />
                  <span
                    className="absolute top-1 right-1 min-w-6 h-6 px-1 rounded-full flex items-center justify-center border border-amber-300 shadow-[0_0_10px_rgba(59,130,246,0.95)] font-display text-[11px] font-extrabold text-white tabular-nums"
                    style={{ background: 'radial-gradient(circle at 35% 30%, #60a5fa 0%, #1d4ed8 58%, #0f172a 100%)' }}
                  >
                    {leadCard.power}
                  </span>
                </div>
                <div className="mt-2 font-display text-sm font-bold text-[#f3ead8] text-center truncate max-w-full">{leadCard.name}</div>
                <div className="text-[10px] font-mono-nums text-[#b8aa93]">
                  {leadCard.element} · ATK {leadCard.attack} · HP {leadCard.health} · {leadCard.rarity}
                </div>
                <button
                  type="button"
                  onClick={() => { soundEngine.playClick(); setLeadHeroId(''); setNotice('Lead Hero cleared — click a crown on any card to set one.'); }}
                  className="mt-2 text-[10px] font-bold tracking-wider text-[#8a7d6a] hover:text-rose-300 cursor-pointer"
                >
                  REMOVE LEAD
                </button>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-[#6e5638] py-8 text-center text-[10px] font-display tracking-widest text-[#8a7d6a] px-3">
                NO LEAD HERO
                <div className="mt-1 text-[9px] tracking-normal font-sans">Click the crown on a card to assign your commander</div>
              </div>
            )}
          </section>

          {/* Saved Decks */}
          <section className="fantasy-panel rounded-xl p-3.5">
            <h3 className="font-display text-[11px] font-extrabold tracking-[0.16em] text-[#f3cf88] mb-2.5">
              DECKS ({decks.length})
            </h3>
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
              {decks.map((deck, i) => {
                const isActive = i === activeIdx;
                const isEquipped = i === equippedIndex;
                return (
                  <button
                    key={`${deck.name}-${i}`}
                    type="button"
                    onClick={() => loadDeck(i)}
                    className={`w-full text-left rounded-md px-2.5 py-1.5 border cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-[#2a2113] border-amber-400/85'
                        : 'bg-[#171310] border-[#4a3a26] hover:border-amber-400/60'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 font-display text-[10.5px] font-bold tracking-wider text-[#f3ead8] truncate">
                      <span className="text-[#8a7d6a]">DECK {i + 1}:</span>
                      <span className="truncate">{deck.name}</span>
                      {isEquipped && (
                        <span className="ml-auto inline-flex items-center gap-0.5 text-[8px] font-extrabold tracking-widest text-amber-300 shrink-0">
                          <Check className="w-3 h-3" /> EQUIPPED
                        </span>
                      )}
                    </span>
                    <span className="block text-[9px] text-[#8a7d6a] mt-0.5">
                      {deck.cardIds.length > 0 ? `${deck.cardIds.length} CARDS` : 'Empty'}
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={createNewDeck}
              className="mt-2.5 w-full py-1.5 rounded-md border border-dashed border-[#8a6a3e] text-[10.5px] font-display font-bold tracking-widest text-amber-200 hover:border-amber-300 hover:bg-amber-400/10 cursor-pointer transition-colors"
            >
              + CREATE NEW DECK
            </button>
          </section>

          {/* Deck Cards list */}
          <section className="fantasy-panel rounded-xl p-3.5">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-display text-[11px] font-extrabold tracking-[0.16em] text-[#f3cf88]">
                DECK CARDS ({deckIds.length} / {MAX_BATTLE_DECK_SIZE})
              </h3>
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
            {deckCards.length === 0 ? (
              <p className="text-[11px] text-[#8a7d6a] py-3 text-center">No cards yet — click cards in the vault to add copies.</p>
            ) : (
              <div className="space-y-1 max-h-56 overflow-y-auto pr-0.5">
                {deckCards.map(({ card, count }) => (
                  <div key={card.id} className="flex items-center gap-2 rounded-md bg-[#171310] border border-[#3d2f1e] pl-1.5 pr-1.5 py-1">
                    <span className="w-7 h-9 rounded overflow-hidden border border-[#8b8f96] shrink-0 relative">
                      <FantasyArt artKey={card.artKey} customArtUrl={card.customArtUrl} cachedArtMap={cachedArtMap} alt={card.name} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-[10.5px] font-bold text-[#f3ead8] truncate">{card.name}</span>
                      <span className="block text-[8.5px] font-mono-nums text-[#8a7d6a]">
                        PWR {card.power} · ATK {card.attack} · HP {card.health}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => removeCopy(card.id)}
                      aria-label={`Remove one copy of ${card.name}`}
                      className="w-5 h-5 rounded flex items-center justify-center bg-[#241d17] border border-[#5b472f] text-amber-200 hover:border-rose-400 cursor-pointer shrink-0"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-6 text-center font-display text-xs font-extrabold tabular-nums text-amber-200">{count}</span>
                    <button
                      type="button"
                      onClick={() => addCopy(card)}
                      aria-label={`Add one copy of ${card.name}`}
                      className="w-5 h-5 rounded flex items-center justify-center bg-[#241d17] border border-[#5b472f] text-amber-200 hover:border-emerald-400 cursor-pointer shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Total Mana (Power) Curve */}
            <div className="mt-3 pt-3 border-t border-[#403222]">
              <div className="flex items-baseline justify-between">
                <h4 className="font-display text-[10px] font-extrabold tracking-[0.16em] text-[#f3cf88]">TOTAL POWER CURVE</h4>
                <span className="text-[9px] font-mono-nums text-[#8a7d6a]">AVG PWR {avgPower}</span>
              </div>
              <div className="mt-2 flex items-end gap-1 h-14" aria-hidden="true">
                {manaCurve.map((n, i) => (
                  <div key={i} className="flex-1 flex flex-col items-center justify-end h-full gap-0.5">
                    <span className="text-[8px] font-mono-nums text-amber-200/90 leading-none">{n > 0 ? n : ''}</span>
                    <div
                      className="w-full rounded-t-sm bg-gradient-to-t from-[#7c4a12] via-[#d99b38] to-[#fde68a] shadow-[0_0_6px_rgba(245,185,66,0.35)] transition-all duration-200"
                      style={{ height: `${Math.max(4, (n / manaMax) * 100)}%` }}
                    />
                  </div>
                ))}
              </div>
              <div className="flex gap-1 mt-1 text-[7px] font-mono-nums text-[#8a7d6a]">
                {manaCurve.map((_, i) => (
                  <span key={i} className="flex-1 text-center">{i * 10}-{i * 10 + 9}</span>
                ))}
              </div>
            </div>
          </section>

          {/* Save actions */}
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="font-display text-[10px] font-bold tracking-wider text-[#cfc1a8] tabular-nums">
              CARDS: {deckIds.length} / {MAX_BATTLE_DECK_SIZE}
              <span className="block text-[8px] text-[#8a7d6a] tracking-normal">MIN {MIN_EQUIPPABLE_BATTLE_DECK} · MAX {MAX_BATTLE_DECK_SIZE}</span>
            </span>
            <span className="w-8 h-8 rounded-full flex items-center justify-center font-display text-[9px] font-extrabold text-[#3a2a12] bg-[radial-gradient(circle_at_35%_30%,#fde68a,#d99b38_60%,#9a631b)] border border-amber-200/70 shadow tabular-nums" title="Average power">
              {avgPower}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => commitDraft(false, false)}
              className="btn-bronze-gold py-2.5 rounded-lg font-display text-xs font-bold tracking-wider cursor-pointer inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              <Save className="w-4 h-4" />
              SAVE DECK
            </button>
            <button
              type="button"
              onClick={() => commitDraft(true, false)}
              className="btn-bronze-orange py-2.5 rounded-lg font-display text-xs font-bold tracking-wider text-white cursor-pointer inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              <Check className="w-4 h-4" />
              SAVE &amp; EQUIP
            </button>
          </div>
          <button
            type="button"
            onClick={() => commitDraft(true, true)}
            className="w-full py-2 rounded-lg border border-sky-400/60 bg-sky-950/50 hover:bg-sky-900/60 font-display text-[11px] font-bold tracking-wider text-sky-200 cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            SAVE, EQUIP &amp; ENTER BATTLE MODE
          </button>
          <p className="text-center text-[9.5px] text-[#8a7d6a] inline-flex items-center justify-center gap-1">
            <Swords className="w-3 h-3" /> Equipped deck is used by Start Play → BATTLE MODE
          </p>
        </aside>
      </div>
    </div>
  );
};
