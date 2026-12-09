import React from 'react';
import { LayoutGrid, Swords } from 'lucide-react';
import type { CardData } from '../types/game';
import { FantasyArt } from './FantasyArt';
import { MainMenuBackdrop } from './MainMenuBackdrop';
import { soundEngine } from '../audio/soundEngine';

interface DeckEditSelectViewProps {
  cards: CardData[];
  cachedArtMap: Record<string, string>;
  chosenHeroCount: number;
  /** Short summary of the equipped battle deck, e.g. "ABYSSAL HORDE · 27 CARDS". */
  battleDeckSummary?: string;
  menuBackgroundUrl?: string;
  onBack: () => void;
  onSelectDuel: () => void;
  onSelectBattle: () => void;
}

export const DeckEditSelectView: React.FC<DeckEditSelectViewProps> = ({
  cards,
  cachedArtMap,
  chosenHeroCount,
  battleDeckSummary,
  menuBackgroundUrl,
  onBack,
  onSelectDuel,
  onSelectBattle,
}) => {
  const duelArtCard = cards[0];
  const battleArtCards = cards.slice(1, 4);

  const optionClass =
    'group relative text-left rounded-xl overflow-hidden border-2 border-[#8a6a3e] bg-[#171310] shadow-[0_10px_28px_rgba(0,0,0,0.85)] hover:border-amber-300 hover:shadow-[0_0_26px_rgba(245,185,66,0.35),0_10px_28px_rgba(0,0,0,0.85)] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300';

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden text-[#f3ead8] flex flex-col items-center justify-center px-4 py-8">
      <MainMenuBackdrop backgroundUrl={menuBackgroundUrl} />
      <div className="pointer-events-none fixed inset-0 bg-black/45" />

      <div className="relative z-10 w-full max-w-[880px] fantasy-panel rounded-2xl px-5 sm:px-8 py-6 sm:py-8">
        {/* Ornamented Title */}
        <div className="flex items-center gap-3 mb-6 sm:mb-7">
          <span className="hidden sm:block h-px flex-1 bg-gradient-to-r from-transparent via-[#8a6a3e] to-[#8a6a3e]" />
          <span className="w-2 h-2 rotate-45 bg-[#3a2d1e] border border-amber-400/80 shrink-0" />
          <h1 className="font-display text-center text-base sm:text-xl lg:text-2xl font-extrabold tracking-[0.12em] text-[#f3cf88] whitespace-nowrap">
            DECK EDITING SANCTUARY - CHOOSE YOUR MODE
          </h1>
          <span className="w-2 h-2 rotate-45 bg-[#3a2d1e] border border-amber-400/80 shrink-0" />
          <span className="hidden sm:block h-px flex-1 bg-gradient-to-l from-transparent via-[#8a6a3e] to-[#8a6a3e]" />
        </div>

        <div className="grid sm:grid-cols-2 gap-5">
          {/* DUEL MODE DECK EDIT */}
          <button type="button" onClick={() => { soundEngine.playClick(); onSelectDuel(); }} className={optionClass}>
            <div className="relative h-44 sm:h-48 overflow-hidden bg-[#14100d]">
              {duelArtCard && (
                <FantasyArt
                  artKey={duelArtCard.artKey}
                  customArtUrl={duelArtCard.customArtUrl}
                  cachedArtMap={cachedArtMap}
                  alt={duelArtCard.name}
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#171310] via-black/35 to-black/20" />
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
                <Swords className="w-16 h-16 sm:w-20 sm:h-20 text-amber-300 drop-shadow-[0_0_18px_rgba(245,185,66,0.9)] transition-transform duration-200 group-hover:scale-110" />
                {duelArtCard && (
                  <span className="px-2 py-0.5 rounded bg-black/70 border border-amber-400/70 font-display text-[10px] font-bold tracking-widest text-amber-200">
                    {duelArtCard.name}
                  </span>
                )}
              </div>
            </div>
            <div className="px-4 sm:px-5 py-4">
              <div className="font-display text-sm sm:text-base font-extrabold tracking-wider text-[#f3cf88] group-hover:text-amber-200">
                DUEL MODE DECK EDIT
              </div>
              <p className="mt-1 text-[11px] sm:text-xs leading-relaxed text-[#b8aa93]">
                Build your 3-Hero battle roster with mirrored Power Circles.
              </p>
              <div className="mt-2 text-[10px] font-display font-bold tracking-widest text-amber-300/90">
                CHOSEN HEROES ({chosenHeroCount}/3)
              </div>
            </div>
          </button>

          {/* BATTLE MODE DECK EDIT */}
          <button type="button" onClick={() => { soundEngine.playClick(); onSelectBattle(); }} className={optionClass}>
            <div className="relative h-44 sm:h-48 overflow-hidden bg-[#120f14]">
              {/* Mini tactical 9-slot grid backdrop */}
              <div className="absolute inset-0 flex items-center justify-center px-10 pb-10">
                <div className="grid grid-cols-3 gap-1.5 w-full max-w-[220px] opacity-80">
                  {Array.from({ length: 9 }).map((_, i) => (
                    <div
                      key={i}
                      className={`aspect-[4/3] rounded-[4px] border ${
                        i === 4
                          ? 'border-sky-300 bg-sky-950/60 shadow-[0_0_10px_rgba(96,165,250,0.55)]'
                          : 'border-[#6e5638] bg-black/50'
                      }`}
                    />
                  ))}
                </div>
              </div>
              <div className="absolute inset-0 bg-gradient-to-t from-[#171310] via-transparent to-black/25" />
              {/* Fanned hand-card previews */}
              <div className="absolute inset-x-0 bottom-2 flex items-end justify-center">
                {battleArtCards.map((c, i) => (
                  <div
                    key={c.id}
                    className="relative w-14 h-[4.7rem] sm:w-16 sm:h-20 -ml-3 first:ml-0 rounded-md overflow-hidden border-2 border-[#8b8f96] shadow-[0_6px_16px_rgba(0,0,0,0.9),0_0_14px_rgba(96,165,250,0.45)] transition-transform duration-200 group-hover:-translate-y-1"
                    style={{ transform: `rotate(${(i - 1) * 7}deg) translateY(${Math.abs(i - 1) * 4}px)` }}
                  >
                    <FantasyArt artKey={c.artKey} customArtUrl={c.customArtUrl} cachedArtMap={cachedArtMap} alt={c.name} />
                  </div>
                ))}
              </div>
              <div className="absolute top-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2 py-0.5 rounded bg-black/70 border border-sky-400/60">
                <LayoutGrid className="w-3.5 h-3.5 text-sky-300" />
                <span className="text-[9px] font-display font-bold tracking-widest text-sky-200">9-SLOT GRID</span>
              </div>
            </div>
            <div className="px-4 sm:px-5 py-4">
              <div className="font-display text-sm sm:text-base font-extrabold tracking-wider text-[#f3cf88] group-hover:text-amber-200">
                BATTLE MODE DECK EDIT
              </div>
              <p className="mt-1 text-[11px] sm:text-xs leading-relaxed text-[#b8aa93]">
                Construct your 10-50 card tactical army deck &amp; choose your Lead Hero.
              </p>
              <div className="mt-2 text-[10px] font-display font-bold tracking-widest text-sky-300/90 truncate">
                {battleDeckSummary ?? 'NO BATTLE DECK EQUIPPED'}
              </div>
            </div>
          </button>
        </div>

        <div className="mt-6 sm:mt-7 flex justify-center">
          <button
            type="button"
            onClick={() => { soundEngine.playClick(); onBack(); }}
            className="btn-bronze-gold px-6 py-2.5 rounded-lg font-display text-xs sm:text-sm font-bold tracking-wider cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            RETURN TO MAIN MENU
          </button>
        </div>
      </div>
    </div>
  );
};
