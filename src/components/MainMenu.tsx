import React, { useEffect } from 'react';
import { Layers, PlusSquare } from 'lucide-react';
import { MainMenuBackdrop } from './MainMenuBackdrop';
import { soundEngine } from '../audio/soundEngine';

interface MainMenuProps {
  adminActivated: boolean;
  chosenHeroCount: number;
  menuBackgroundUrl?: string;
  onStartPlay: () => void;
  onDeckEdit: () => void;
  onOpenOptions: () => void;
  onOpenCreateCard: () => void;
  onOpenLibraries: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  adminActivated,
  chosenHeroCount,
  menuBackgroundUrl,
  onStartPlay,
  onDeckEdit,
  onOpenOptions,
  onOpenCreateCard,
  onOpenLibraries,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'BUTTON' || tag === 'INPUT') return;
        e.preventDefault();
        soundEngine.playClick();
        onStartPlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStartPlay]);

  return (
    <div className="relative min-h-[100dvh] w-full flex flex-col justify-between overflow-x-hidden overflow-y-auto">
      <MainMenuBackdrop backgroundUrl={menuBackgroundUrl} />

      {/* Top Negative-Space Title Emblem */}
      <header className="relative z-10 pt-4 sm:pt-5 px-4 sm:px-6 flex flex-col items-center text-center pointer-events-none">
        <div className="max-w-full px-4 sm:px-8 py-1.5 sm:py-2 rounded-xl bg-[#0d1016]/80 border border-[#8a6a3e]/80 shadow-[0_8px_28px_rgba(0,0,0,0.85)]">
          <svg viewBox="0 0 380 48" className="w-[240px] sm:w-[336px] h-9 sm:h-11 max-w-full">
            <defs>
              <linearGradient id="crest-gold" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fde68a" />
                <stop offset="55%" stopColor="#d99b38" />
                <stop offset="100%" stopColor="#9a631b" />
              </linearGradient>
            </defs>
            <path d="M10 24 L85 24 L100 12 L280 12 L295 24 L370 24" stroke="#b88642" strokeWidth="1.5" fill="none" opacity="0.7" />
            <polygon points="190,4 198,12 190,20 182,12" fill="#22d3ee" stroke="#fef08a" strokeWidth="1.2" />
            <text
              x="190"
              y="38"
              textAnchor="middle"
              fill="url(#crest-gold)"
              fontFamily="Cinzel, Georgia, serif"
              fontWeight="800"
              fontSize="24"
              letterSpacing="4"
            >
              ABYSSAL LEGENDS
            </text>
          </svg>
        </div>
      </header>

      {/* Bottom Beveled Wood/Bronze Action Cluster matching Reference 1 */}
      <main className="relative z-10 pb-6 sm:pb-10 px-4 sm:px-6 flex flex-col items-center gap-3 sm:gap-4">
        <div className="w-full max-w-md sm:max-w-none flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3 sm:gap-6">
          <button
            type="button"
            data-start="true"
            onClick={() => {
              soundEngine.playClick();
              onStartPlay();
            }}
            className="btn-bronze-orange w-full sm:w-auto sm:min-w-[225px] px-7 sm:px-8 py-3.5 sm:py-4 rounded-lg font-display text-base sm:text-lg font-bold tracking-wide text-[#fff7e8] cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            Start Play
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onDeckEdit();
            }}
            className="btn-bronze-orange w-full sm:w-auto sm:min-w-[225px] px-7 sm:px-8 py-3.5 sm:py-4 rounded-lg font-display text-base sm:text-lg font-bold tracking-wide text-[#fff7e8] cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            Deck Edit ({chosenHeroCount}/3)
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onOpenOptions();
          }}
          className="btn-bronze-purple w-full max-w-md sm:w-auto sm:min-w-[280px] px-8 sm:px-10 py-3 sm:py-3.5 rounded-lg font-display text-lg sm:text-xl font-bold tracking-wider text-[#f8f2ff] cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
        >
          Option
        </button>

        {/* Admin Quick-Access Row when ADMIN ACTIVATE is ON */}
        {adminActivated && (
          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onOpenCreateCard();
              }}
              className="btn-bronze-crimson px-4 sm:px-5 py-2.5 rounded-lg flex items-center gap-2 font-display text-xs sm:text-sm font-bold tracking-wider text-amber-100 cursor-pointer whitespace-nowrap"
            >
              <PlusSquare className="w-4 h-4 text-amber-300" />
              Create Card
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onOpenLibraries();
              }}
              className="btn-bronze-gold px-4 sm:px-5 py-2.5 rounded-lg flex items-center gap-2 font-display text-xs sm:text-sm font-bold tracking-wider text-amber-100 cursor-pointer whitespace-nowrap"
            >
              <Layers className="w-4 h-4 text-amber-300" />
              Cards Libraries
            </button>
          </div>
        )}

        <p className="text-[11px] sm:text-xs text-[#b7aa93] tracking-wide mt-1 text-center">
          Press Enter or Space to Start · Click Option for Sound &amp; Admin Tools
        </p>
      </main>
    </div>
  );
};
