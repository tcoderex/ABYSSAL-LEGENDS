import React, { useState } from 'react';
import { ArrowLeft, Check, Play, RotateCcw, ShieldCheck } from 'lucide-react';
import type { CardData } from '../types/game';
import { GameCard } from './GameCard';
import { FantasyArt } from './FantasyArt';
import { toggleHeroInDeck } from '../game/cardLogic';
import { soundEngine } from '../audio/soundEngine';

interface DeckEditViewProps {
  cards: CardData[];
  chosenHeroIds: string[];
  cachedArtMap: Record<string, string>;
  onSaveDeck: (ids: string[]) => void;
  onBack: () => void;
  onStartBattle: (ids: string[]) => void;
}

export const DeckEditView: React.FC<DeckEditViewProps> = ({
  cards,
  chosenHeroIds,
  cachedArtMap,
  onSaveDeck,
  onBack,
  onStartBattle,
}) => {
  const [draftIds, setDraftIds] = useState<string[]>(chosenHeroIds);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedCards = draftIds
    .map((id) => cards.find((c) => c.id === id))
    .filter((c): c is CardData => Boolean(c));

  const handleToggleCard = (cardId: string) => {
    soundEngine.playClick();
    setNotice(null);
    setDraftIds((prev) => toggleHeroInDeck(prev, cardId));
  };

  const handleSave = () => {
    if (draftIds.length === 0) {
      setNotice('Choose at least 1 Hero before saving your deck.');
      return;
    }
    soundEngine.playVictory();
    onSaveDeck(draftIds);
    setNotice(`Saved ${draftIds.length}/3 Chosen Heroes to your battle roster.`);
  };

  const handlePlayNow = () => {
    if (draftIds.length === 0) {
      setNotice('Choose at least 1 Hero to enter battle.');
      return;
    }
    soundEngine.playClick();
    onSaveDeck(draftIds);
    onStartBattle(draftIds);
  };

  return (
    <div className="min-h-[100dvh] w-full overflow-x-hidden bg-[#0d1016] text-[#f3ead8] flex flex-col">
      {/* Header */}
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
              DECK EDIT · CHOSEN HEROES
            </h1>
            <p className="text-[11px] sm:text-xs text-[#b5a58d]">
              Select up to 3 Heroes ({draftIds.length}/3 Active) · Hero 1 enters Turn 1 first
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setDraftIds(cards.slice(0, 3).map((c) => c.id));
              setNotice(null);
            }}
            className="btn-bronze-stone px-3 sm:px-4 py-2 rounded-md flex items-center gap-1.5 text-xs font-bold tracking-wider cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Auto-Fill 3
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="btn-bronze-gold px-4 sm:px-5 py-2 rounded-md flex items-center gap-1.5 font-display text-xs font-bold tracking-wider cursor-pointer whitespace-nowrap"
          >
            <Check className="w-4 h-4" />
            Save Deck
          </button>

          <button
            type="button"
            onClick={handlePlayNow}
            className="btn-bronze-orange px-4 sm:px-5 py-2 rounded-md flex items-center gap-1.5 font-display text-xs font-bold tracking-wider text-white cursor-pointer whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" />
            Start Play
          </button>
        </div>
      </div>

      {/* Chosen Heroes 3-Slot Strip */}
      <section className="border-b border-[#403222] bg-[#141110] px-4 sm:px-6 py-4 sm:py-5">
        <div className="max-w-[1360px] mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-amber-300" />
              <h2 className="font-display text-sm font-bold tracking-widest text-[#f3cf88]">
                CHOSEN HEROES ({draftIds.length} OF 3)
              </h2>
            </div>
            {notice && (
              <span className="text-xs font-semibold text-emerald-300">{notice}</span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[0, 1, 2].map((slotIndex) => {
              const hero = selectedCards[slotIndex];
              return (
                <div
                  key={slotIndex}
                  className={`rounded-xl p-3 flex items-center gap-3.5 ${
                    hero ? 'fantasy-panel' : 'fantasy-inset border-dashed'
                  }`}
                >
                  {hero ? (
                    <>
                      <div className="w-16 h-16 rounded-lg overflow-hidden border border-amber-400/70 shrink-0">
                        <FantasyArt
                          artKey={hero.artKey}
                          customArtUrl={hero.customArtUrl}
                          cachedArtMap={cachedArtMap}
                          alt={hero.name}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-display font-bold tracking-wider text-amber-300">
                          {slotIndex === 0 ? 'HERO 1 (STARTER)' : `HERO ${slotIndex + 1} (RESERVE)`}
                        </div>
                        <div className="font-display font-bold text-sm text-[#f3ead8] truncate">
                          {hero.name}
                        </div>
                        <div className="text-xs text-[#b8aa93] font-mono-nums">
                          PWR {hero.power} · ATK {hero.attack} · HP {hero.health}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleCard(hero.id)}
                        className="btn-bronze-stone px-2.5 py-1 rounded text-xs font-semibold cursor-pointer shrink-0"
                      >
                        Remove
                      </button>
                    </>
                  ) : (
                    <div className="w-full py-4 text-center text-xs font-display tracking-wider text-[#8a7d6a]">
                      HERO {slotIndex + 1} · SELECT A CARD BELOW
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Card Pool Grid */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 sm:gap-6 justify-items-center">
          {cards.map((card) => {
            const slotIdx = draftIds.indexOf(card.id);
            const isSelected = slotIdx !== -1;
            return (
              <div key={card.id} className="flex flex-col items-center gap-2.5">
                <div
                  className={`rounded-2xl transition-all ${
                    isSelected ? 'ring-3 ring-amber-400 shadow-[0_0_24px_rgba(245,158,11,0.35)]' : ''
                  }`}
                >
                  <GameCard card={card} cachedArtMap={cachedArtMap} compact socketLayout="bottom" />
                </div>

                <button
                  type="button"
                  onClick={() => handleToggleCard(card.id)}
                  className={`w-[228px] py-2 rounded-lg font-display text-xs font-bold tracking-wider cursor-pointer transition-all ${
                    isSelected
                      ? 'btn-bronze-crimson text-amber-100'
                      : 'btn-bronze-gold text-amber-100'
                  }`}
                >
                  {isSelected
                    ? `HERO ${slotIdx + 1} SELECTED (REMOVE)`
                    : 'ADD TO CHOSEN HEROES'}
                </button>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
};
