import React from 'react';
import { Grid, Hammer, Swords, X } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';

export type CardForgeMode = 'duel' | 'battle';

interface CardForgeModeModalProps {
  isOpen: boolean;
  /** Short summary of the equipped battle deck, e.g. "ABYSSAL HORDE · 27 CARDS". */
  battleDeckSummary?: string;
  onSelectMode: (mode: CardForgeMode) => void;
  onClose: () => void;
}

export const CardForgeModeModal: React.FC<CardForgeModeModalProps> = ({
  isOpen,
  battleDeckSummary,
  onSelectMode,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-4 pt-10 sm:pt-4 bg-black/78"
      role="dialog"
      aria-modal="true"
      aria-labelledby="card-forge-mode-title"
    >
      <div className="relative w-full max-w-[660px] my-auto fantasy-panel rounded-xl p-5 sm:p-6 text-[#f3ead8]">
        {/* Corner sapphire jewel rivets */}
        <span className="pointer-events-none absolute top-2 left-2 w-2.5 h-2.5 rounded-full bg-cyan-400 border border-cyan-100 shadow-[0_0_8px_#22d3ee]" />
        <span className="pointer-events-none absolute bottom-2 left-2 w-2.5 h-2.5 rounded-full bg-cyan-400 border border-cyan-100 shadow-[0_0_8px_#22d3ee]" />
        <span className="pointer-events-none absolute bottom-2 right-2 w-2.5 h-2.5 rounded-full bg-cyan-400 border border-cyan-100 shadow-[0_0_8px_#22d3ee]" />

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onClose();
          }}
          aria-label="Close card forge mode selection"
          className="absolute top-3 right-3 w-8 h-8 rounded flex items-center justify-center bg-gradient-to-b from-[#99382f] to-[#631e18] border border-[#d69f5c] text-amber-100 hover:brightness-115 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Title Plaque */}
        <div className="flex justify-center -mt-10 mb-5">
          <div className="px-8 py-2 rounded-lg bg-gradient-to-b from-[#3d3126] to-[#211a14] border-2 border-[#b78c4f] shadow-[0_6px_18px_rgba(0,0,0,0.8)] flex items-center gap-2.5">
            <Hammer className="w-5 h-5 text-amber-300" />
            <h2
              id="card-forge-mode-title"
              className="font-display text-xl font-bold tracking-[0.14em] text-[#f5cf87] whitespace-nowrap"
            >
              CARD FORGE - CHOOSE MODE
            </h2>
          </div>
        </div>

        <p className="text-center text-xs text-[#cbb89a] mb-5">
          Forge a new champion with Gemini AI assistance · Pick which arena the card is destined for
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* DUEL MODE FORGE */}
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onSelectMode('duel');
            }}
            className="group fantasy-inset rounded-xl p-5 text-left flex flex-col justify-between gap-4 border-2 border-[#7f6039] hover:border-amber-400 hover:bg-[#231b15] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <div className="space-y-2.5">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-lg bg-gradient-to-b from-[#c95d28] to-[#7f3110] border border-[#eab364] flex items-center justify-center shadow-[0_0_14px_rgba(201,93,40,0.4)]">
                  <Swords className="w-5 h-5 text-amber-100" />
                </div>
                <div>
                  <div className="font-display text-lg font-extrabold tracking-wider text-[#f7d894] group-hover:text-amber-200">
                    DUEL MODE
                  </div>
                  <div className="text-[11px] font-semibold text-amber-300/85">
                    1v1 Hero Clash
                  </div>
                </div>
              </div>
              <p className="text-xs text-[#d1c3aa] leading-relaxed">
                Open the classic Admin Forge: craft a hero with up to 5 power-up sockets for your 3-Hero Duel roster.
              </p>
            </div>

            <div className="btn-bronze-orange w-full py-2.5 rounded-lg text-center font-display text-xs font-bold tracking-widest text-white">
              FORGE FOR DUEL
            </div>
          </button>

          {/* BATTLE MODE FORGE */}
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onSelectMode('battle');
            }}
            className="group fantasy-inset rounded-xl p-5 text-left flex flex-col justify-between gap-4 border-2 border-[#6e528c] hover:border-purple-300 hover:bg-[#1e1826] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
          >
            <div className="space-y-2.5">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-lg bg-gradient-to-b from-[#745399] to-[#422b5e] border border-[#d1a158] flex items-center justify-center shadow-[0_0_14px_rgba(147,51,234,0.4)]">
                  <Grid className="w-5 h-5 text-purple-100" />
                </div>
                <div>
                  <div className="font-display text-lg font-extrabold tracking-wider text-[#f7d894] group-hover:text-purple-200">
                    BATTLE MODE
                  </div>
                  <div className="text-[11px] font-semibold text-purple-300/90">
                    Tactical 9-Slot Grid
                  </div>
                </div>
              </div>
              <p className="text-xs text-[#d1c3aa] leading-relaxed">
                Gemini-assisted Battle Card Forge: describe a concept, generate stats, effect and artwork, then save to your library or straight into your battle deck.
              </p>
              {battleDeckSummary && (
                <div className="text-[10px] font-display font-bold tracking-widest text-sky-200/90 truncate">
                  EQUIPPED: {battleDeckSummary}
                </div>
              )}
            </div>

            <div className="btn-bronze-purple w-full py-2.5 rounded-lg text-center font-display text-xs font-bold tracking-widest text-white">
              FORGE FOR BATTLE
            </div>
          </button>
        </div>

        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onClose();
            }}
            className="btn-bronze-stone px-8 py-2 rounded-md font-display text-sm font-bold tracking-widest text-[#f3ead8] cursor-pointer"
          >
            RETURN TO MAIN MENU
          </button>
        </div>
      </div>
    </div>
  );
};
