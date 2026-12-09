import React from 'react';
import { Volume2, Settings, X, Layers, PlusSquare, Maximize2, Eye } from 'lucide-react';
import type { GameSettings } from '../types/game';
import { soundEngine } from '../audio/soundEngine';

const FadeSlider: React.FC<{
  label: string;
  value: number;
  onChange: (value: number) => void;
  max?: number;
  step?: number;
}> = ({ label, value, onChange, max = 2000, step = 50 }) => (
  <div>
    <div className="flex items-center justify-between mb-1">
      <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">{label}</span>
      <span className="font-mono-nums text-[11px] font-bold text-amber-200">{value}ms</span>
    </div>
    <input
      type="range"
      min={0}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label={label}
      className="fantasy-slider w-full cursor-pointer"
      style={{
        background: `linear-gradient(90deg, #e59a34 ${(value / max) * 100}%, #14100d ${
          (value / max) * 100
        }%)`,
      }}
    />
  </div>
);

interface OptionsModalProps {
  isOpen: boolean;
  settings: GameSettings;
  onUpdateSettings: (next: GameSettings) => void;
  onClose: () => void;
  onOpenCreateCard: () => void;
  onOpenLibraries: () => void;
}

export const OptionsModal: React.FC<OptionsModalProps> = ({
  isOpen,
  settings,
  onUpdateSettings,
  onClose,
  onOpenCreateCard,
  onOpenLibraries,
}) => {
  if (!isOpen) return null;

  const handleVolumeChange = (value: number) => {
    soundEngine.setVolume(value);
    onUpdateSettings({ ...settings, soundVolume: value });
  };

  const handleToggleAdmin = () => {
    const nextAdmin = !settings.adminActivated;
    soundEngine.playToggle(nextAdmin);
    onUpdateSettings({ ...settings, adminActivated: nextAdmin });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-4 pt-10 sm:pt-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="options-modal-title"
    >
      <div className="relative w-full max-w-[460px] my-auto fantasy-panel rounded-xl p-5 sm:p-6 text-[#f3ead8]">
        {/* Corner sapphire jewel rivets matching mockup */}
        <span className="pointer-events-none absolute top-2 left-2 w-2.5 h-2.5 rounded-full bg-cyan-400 border border-cyan-100 shadow-[0_0_8px_#22d3ee]" />
        <span className="pointer-events-none absolute bottom-2 left-2 w-2.5 h-2.5 rounded-full bg-cyan-400 border border-cyan-100 shadow-[0_0_8px_#22d3ee]" />
        <span className="pointer-events-none absolute bottom-2 right-2 w-2.5 h-2.5 rounded-full bg-cyan-400 border border-cyan-100 shadow-[0_0_8px_#22d3ee]" />

        {/* Close (X) button */}
        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onClose();
          }}
          aria-label="Close options"
          className="absolute top-3 right-3 w-8 h-8 rounded flex items-center justify-center bg-gradient-to-b from-[#99382f] to-[#631e18] border border-[#d69f5c] text-amber-100 hover:brightness-115 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Title Plaque */}
        <div className="flex justify-center -mt-10 mb-5">
          <div className="px-8 py-2 rounded-lg bg-gradient-to-b from-[#3d3126] to-[#211a14] border-2 border-[#b78c4f] shadow-[0_6px_18px_rgba(0,0,0,0.8)]">
            <h2
              id="options-modal-title"
              className="font-display text-xl font-bold tracking-[0.14em] text-[#f5cf87]"
            >
              OPTIONS
            </h2>
          </div>
        </div>

        <div className="space-y-4">
          {/* SOUND Slider Section */}
          <div className="fantasy-inset rounded-lg p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Volume2 className="w-5 h-5 text-[#e6b96d]" />
                <span className="font-display text-sm font-bold tracking-wider text-[#f3cf88]">
                  SOUND
                </span>
              </div>
              <span className="text-xs text-[#cbb89a]">Adjust Sound</span>
            </div>

            <div className="flex items-center gap-3">
              <input
                id="sound-volume-slider"
                type="range"
                min={0}
                max={100}
                value={settings.soundVolume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                aria-label="Adjust Sound Volume"
                className="fantasy-slider flex-1 cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${settings.soundVolume}%, #14100d ${settings.soundVolume}%)`,
                }}
              />
              <span className="w-12 text-right font-mono-nums text-sm font-bold text-amber-200">
                {settings.soundVolume}%
              </span>
            </div>

            <div className="mt-3 pt-3 border-t border-[#3b2d1f] flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wide text-[#d9ccb4]">
                AMBIENT SOUNDSCAPE
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.ambientEnabled}
                aria-label="Ambient Soundscape"
                onClick={() => {
                  const next = !settings.ambientEnabled;
                  soundEngine.playToggle(next);
                  onUpdateSettings({ ...settings, ambientEnabled: next });
                }}
                className={`px-3 py-1 rounded text-[11px] font-display font-bold tracking-wider border cursor-pointer transition-colors ${
                  settings.ambientEnabled
                    ? 'bg-emerald-900/80 border-emerald-400/70 text-emerald-200'
                    : 'bg-[#251f1b] border-[#5f4b32] text-[#a99a82]'
                }`}
              >
                {settings.ambientEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          {/* HAND CARD HOVER Behaviour Section */}
          <div className="fantasy-inset rounded-lg p-4">
            <div className="flex items-center gap-2 mb-3">
              {settings.handPreviewMode === 'enlarge' ? (
                <Maximize2 className="w-4 h-4 text-[#e6b96d]" />
              ) : (
                <Eye className="w-4 h-4 text-[#e6b96d]" />
              )}
              <span className="font-display text-sm font-bold tracking-wider text-[#f3cf88]">
                HAND CARD HOVER
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={settings.handPreviewMode === 'preview'}
                onClick={() => {
                  soundEngine.playToggle(false);
                  onUpdateSettings({ ...settings, handPreviewMode: 'preview' });
                }}
                className={`py-2 px-2 rounded-lg border text-[11px] font-display font-bold tracking-wider cursor-pointer transition-colors flex flex-col items-center gap-1 ${
                  settings.handPreviewMode === 'preview'
                    ? 'bg-amber-900/70 border-amber-400/70 text-amber-100'
                    : 'bg-[#251f1b] border-[#5f4b32] text-[#a99a82] hover:border-[#8e6e43]'
                }`}
              >
                <Eye className="w-4 h-4" />
                PREVIEW CARD
              </button>
              <button
                type="button"
                aria-pressed={settings.handPreviewMode === 'enlarge'}
                onClick={() => {
                  soundEngine.playToggle(true);
                  onUpdateSettings({ ...settings, handPreviewMode: 'enlarge' });
                }}
                className={`py-2 px-2 rounded-lg border text-[11px] font-display font-bold tracking-wider cursor-pointer transition-colors flex flex-col items-center gap-1 ${
                  settings.handPreviewMode === 'enlarge'
                    ? 'bg-amber-900/70 border-amber-400/70 text-amber-100'
                    : 'bg-[#251f1b] border-[#5f4b32] text-[#a99a82] hover:border-[#8e6e43]'
                }`}
              >
                <Maximize2 className="w-4 h-4" />
                ENLARGE +30%
              </button>
            </div>
          </div>

          {/* CARD PREVIEW TIMING Section (hover appear/disappear, detected per card source) */}
          <div className="fantasy-inset rounded-lg p-4">
            <div className="flex items-center gap-2 mb-1">
              <Eye className="w-4 h-4 text-[#e6b96d]" />
              <span className="font-display text-sm font-bold tracking-wider text-[#f3cf88]">
                CARD PREVIEW TIMING
              </span>
            </div>
            <p className="text-[10px] leading-relaxed text-[#a99a82] mb-3">
              How long to hover before the big card preview appears, and how long it stays after
              you move away. Hand cards default to 1s, field cards to 2s.
            </p>
            <div className="space-y-3">
              <FadeSlider
                label="HAND — APPEAR AFTER"
                value={settings.handPreviewAppearMs}
                max={3000}
                step={100}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, handPreviewAppearMs: value })
                }
              />
              <FadeSlider
                label="HAND — DISAPPEAR AFTER"
                value={settings.handPreviewDisappearMs}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, handPreviewDisappearMs: value })
                }
              />
              <FadeSlider
                label="FIELD — APPEAR AFTER"
                value={settings.fieldPreviewAppearMs}
                max={3000}
                step={100}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, fieldPreviewAppearMs: value })
                }
              />
              <FadeSlider
                label="FIELD — DISAPPEAR AFTER"
                value={settings.fieldPreviewDisappearMs}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, fieldPreviewDisappearMs: value })
                }
              />
            </div>
          </div>

          {/* ADMIN Toggle Section */}
          <div className="fantasy-inset rounded-lg p-4">
            <div className="flex items-center gap-2 mb-3">
              <Settings className="w-4 h-4 text-[#e6b96d]" />
              <span className="font-display text-sm font-bold tracking-wider text-[#f3cf88]">
                ADMIN
              </span>
            </div>

            <div className="flex items-center justify-between gap-4">
              <span className="text-sm font-bold tracking-wide text-[#f3ead8]">
                ADMIN ACTIVATE
              </span>

              <button
                type="button"
                role="switch"
                aria-checked={settings.adminActivated}
                aria-label="Admin Activate"
                onClick={handleToggleAdmin}
                className={`relative inline-flex items-center w-16 h-8 rounded-full border-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
                  settings.adminActivated
                    ? 'bg-emerald-600 border-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.55)]'
                    : 'bg-[#2a2420] border-[#6e563a]'
                }`}
              >
                <span
                  className={`inline-block w-6 h-6 rounded-full border border-amber-100 shadow-md transition-transform duration-150 ${
                    settings.adminActivated
                      ? 'translate-x-8 bg-gradient-to-b from-[#fff3c4] to-[#eab308]'
                      : 'translate-x-1 bg-gradient-to-b from-[#9ca3af] to-[#4b5563]'
                  }`}
                />
              </button>
            </div>

            {/* Revealed Admin Buttons when ADMIN ACTIVATE is ON */}
            {settings.adminActivated && (
              <div className="mt-4 pt-4 border-t border-[#4b3a26] space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onOpenCreateCard();
                  }}
                  className="w-full py-2.5 px-4 rounded-lg btn-bronze-crimson flex items-center justify-center gap-2.5 font-display text-sm font-bold tracking-wider text-amber-100 cursor-pointer whitespace-nowrap"
                >
                  <PlusSquare className="w-4 h-4 text-amber-300" />
                  CREATE CARD
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onOpenLibraries();
                  }}
                  className="w-full py-2.5 px-4 rounded-lg btn-bronze-gold flex items-center justify-center gap-2.5 font-display text-sm font-bold tracking-wider text-amber-100 cursor-pointer whitespace-nowrap"
                >
                  <Layers className="w-4 h-4 text-amber-300" />
                  CARDS LIBRARIES
                </button>

                {/* Admin-only preview fade tuning */}
                <div className="pt-3 mt-1 border-t border-[#4b3a26] space-y-3">
                  <div className="flex items-center gap-2">
                    <Eye className="w-4 h-4 text-[#e6b96d]" />
                    <span className="font-display text-xs font-bold tracking-wider text-[#f3cf88]">
                      CARD PREVIEW FADE
                    </span>
                  </div>
                  <FadeSlider
                    label="HAND FADE IN"
                    value={settings.handPreviewFadeInMs}
                    onChange={(value) =>
                      onUpdateSettings({ ...settings, handPreviewFadeInMs: value })
                    }
                  />
                  <FadeSlider
                    label="HAND FADE OUT"
                    value={settings.handPreviewFadeOutMs}
                    onChange={(value) =>
                      onUpdateSettings({ ...settings, handPreviewFadeOutMs: value })
                    }
                  />
                  <FadeSlider
                    label="FIELD FADE IN"
                    value={settings.fieldPreviewFadeInMs}
                    onChange={(value) =>
                      onUpdateSettings({ ...settings, fieldPreviewFadeInMs: value })
                    }
                  />
                  <FadeSlider
                    label="FIELD FADE OUT"
                    value={settings.fieldPreviewFadeOutMs}
                    onChange={(value) =>
                      onUpdateSettings({ ...settings, fieldPreviewFadeOutMs: value })
                    }
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Back Button */}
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
