import React from 'react';
import { Grid, Swords, X } from 'lucide-react';
import type { PlayMode } from '../types/game';
import { soundEngine } from '../audio/soundEngine';

interface PlayModeModalProps {
  isOpen: boolean;
  chosenHeroCount: number;
  onSelectMode: (mode: PlayMode) => void;
  onClose: () => void;
}

export const PlayModeModal: React.FC<PlayModeModalProps> = ({
  isOpen,
  chosenHeroCount,
  onSelectMode,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-4 pt-10 sm:pt-4 bg-black/78"
      role="dialog"
      aria-modal="true"
      aria-labelledby="play-mode-modal-title"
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
          aria-label="Close play mode selection"
          className="absolute top-3 right-3 w-8 h-8 rounded flex items-center justify-center bg-gradient-to-b from-[#99382f] to-[#631e18] border border-[#d69f5c] text-amber-100 hover:brightness-115 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Title Plaque */}
        <div className="flex justify-center -mt-10 mb-5">
          <div className="px-8 py-2 rounded-lg bg-gradient-to-b from-[#3d3126] to-[#211a14] border-2 border-[#b78c4f] shadow-[0_6px_18px_rgba(0,0,0,0.8)]">
            <h2
              id="play-mode-modal-title"
              className="font-display text-xl font-bold tracking-[0.14em] text-[#f5cf87]"
            >
              CHOOSE PLAY MODE
            </h2>
          </div>
        </div>

        <p className="text-center text-xs text-[#cbb89a] mb-5">
          Active Roster: <span className="font-bold text-amber-200">{chosenHeroCount}/3 Chosen Heroes</span> · Select your arena format
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* DUEL MODE */}
          <button
            type="button"
            data-testid="mode-duel-btn"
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
                Face enemy champions head-to-head with mirrored 5 Power-Up Circles, elemental beams, and your 3-hero swap dock.
              </p>
            </div>

            <div className="btn-bronze-orange w-full py-2.5 rounded-lg text-center font-display text-xs font-bold tracking-widest text-white">
              ENTER DUEL
            </div>
          </button>

          {/* BATTLE MODE (TACTICAL 9-SLOT GRID) */}
          <button
            type="button"
            data-testid="mode-battle-btn"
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
                Deploy your Hero in Slot 5, summon allies from your fanned Hand across a mirrored 9-slot battlefield, and crush the enemy commander.
              </p>
            </div>

            <div className="btn-bronze-purple w-full py-2.5 rounded-lg text-center font-display text-xs font-bold tracking-widest text-white">
              ENTER BATTLEFIELD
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
            BACK
          </button>
        </div>
      </div>
    </div>
  );
};
