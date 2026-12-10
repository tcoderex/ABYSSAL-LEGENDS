import React, { useEffect, useRef, useState } from 'react';
import {
  Volume2,
  Settings,
  X,
  Layers,
  Flame,
  Maximize2,
  Eye,
  ChevronDown,
  Sparkles,
  Layout,
} from 'lucide-react';
import type { GameSettings } from '../types/game';
import { DEFAULT_SETTINGS } from '../game/cardLogic';
import { soundEngine } from '../audio/soundEngine';

const FadeSlider: React.FC<{
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
}> = ({ label, value, onChange, min = 0, max = 2000, step = 50 }) => (
  <div>
    <div className="flex items-center justify-between mb-1">
      <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">{label}</span>
      <span className="font-mono-nums text-[11px] font-bold text-amber-200">{value}ms</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label={label}
      className="fantasy-slider w-full cursor-pointer"
      style={{
        background: `linear-gradient(90deg, #e59a34 ${((value - min) / (max - min)) * 100}%, #14100d ${
          ((value - min) / (max - min)) * 100
        }%)`,
      }}
    />
  </div>
);

/** Collapsible options block. Its open/closed state is saved with the settings. */
const OptionsSection: React.FC<{
  title: string;
  icon: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ title, icon, isOpen, onToggle, children }) => {
  const panelId = `options-section-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

  return (
    <div className="fantasy-inset rounded-lg">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={panelId}
        className="w-full flex items-center gap-2 px-4 py-3 text-left cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
      >
        {icon}
        <span className="flex-1 font-display text-sm font-bold tracking-wider text-[#f3cf88]">
          {title}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#e6b96d] transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>
      {isOpen && (
        <div id={panelId} className="px-4 pb-4">
          {children}
        </div>
      )}
    </div>
  );
};

interface OptionsModalProps {
  isOpen: boolean;
  settings: GameSettings;
  onUpdateSettings: (next: GameSettings) => void;
  onClose: () => void;
  onOpenCardForge: () => void;
  onOpenLibraries: () => void;
  /** When true, modal is draggable with transparent background for in-battle adjustments */
  battleMode?: boolean;
}

export const OptionsModal: React.FC<OptionsModalProps> = ({
  isOpen,
  settings,
  onUpdateSettings,
  onClose,
  onOpenCardForge,
  onOpenLibraries,
  battleMode = false,
}) => {
  const [position, setPosition] = useState(() => ({
    x: typeof window !== 'undefined' ? window.innerWidth / 2 : 0,
    y: typeof window !== 'undefined' ? window.innerHeight / 2 : 0,
  }));
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });

  // Update position to center when opening in battle mode
  useEffect(() => {
    if (isOpen && battleMode) {
      setPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
    }
  }, [isOpen, battleMode]);

  // Keep the newest settings here, so two fast clicks cannot overwrite each other.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // Drag handlers for battle mode
  const handleMouseDown = (e: React.MouseEvent) => {
    if (!battleMode) return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('input')) return;

    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX - position.x,
      y: e.clientY - position.y,
    };
  };

  const handleMouseMove = (e: any) => {
    if (!isDragging || !battleMode) return;
    setPosition({
      x: e.clientX - dragStartRef.current.x,
      y: e.clientY - dragStartRef.current.y,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  useEffect(() => {
    if (battleMode) {
      window.addEventListener('mousemove', handleMouseMove as any);
      window.addEventListener('mouseup', handleMouseUp);
      return () => {
        window.removeEventListener('mousemove', handleMouseMove as any);
        window.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [battleMode, isDragging, position]);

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

  const handleResetAll = () => {
    soundEngine.playToggle(false);
    soundEngine.setVolume(DEFAULT_SETTINGS.soundVolume);
    onUpdateSettings({
      ...DEFAULT_SETTINGS,
      optionsSectionsOpen: { ...DEFAULT_SETTINGS.optionsSectionsOpen },
    });
  };

  const isSectionOpen = (id: string) => settings.optionsSectionsOpen?.[id] ?? true;

  const handleToggleSection = (id: string) => {
    const current = settingsRef.current;
    const nextOpen = !(current.optionsSectionsOpen?.[id] ?? true);
    const nextSettings = {
      ...current,
      optionsSectionsOpen: { ...current.optionsSectionsOpen, [id]: nextOpen },
    };
    settingsRef.current = nextSettings;
    soundEngine.playToggle(nextOpen);
    onUpdateSettings(nextSettings);
  };

  return (
    <div
      className={`fixed inset-0 z-[9999] overflow-y-auto p-3 sm:p-4 pt-10 sm:pt-4 ${battleMode ? 'bg-transparent pointer-events-none' : 'bg-black/75 flex items-start justify-center sm:items-center'}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="options-modal-title"
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      <div
        className={`relative w-full max-w-[460px] my-auto fantasy-panel rounded-xl p-5 sm:p-6 text-[#f3ead8] max-h-[calc(100vh-2rem)] overflow-y-auto overscroll-contain ${
          battleMode ? 'pointer-events-auto' : ''
        }`}
        style={
          battleMode
            ? {
                position: 'fixed',
                left: `${position.x}px`,
                top: `${position.y}px`,
                transform: 'translate(-50%, -50%)',
                background: 'rgba(28, 22, 16, 0.95)',
                border: '2px solid #8a6a3e',
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
                opacity: 1,
              }
            : undefined
        }
        onMouseDown={handleMouseDown}
      >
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
          className="fixed top-3 right-3 z-[10000] w-8 h-8 rounded flex items-center justify-center bg-gradient-to-b from-[#99382f] to-[#631e18] border border-[#d69f5c] text-amber-100 hover:brightness-115 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Draggable handle indicator in battle mode */}
        {battleMode && (
          <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2 py-1 rounded bg-[#1c1612]/80 border border-[#8a6a3e]/60 text-[#a99a82] text-[10px] font-semibold cursor-move">
            <Settings className="w-3 h-3" />
            <span>DRAG TO MOVE</span>
          </div>
        )}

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

        <div className="space-y-3">
          {/* SOUND Slider Section */}
          <OptionsSection
            title="SOUND"
            icon={<Volume2 className="w-5 h-5 text-[#e6b96d]" />}
            isOpen={isSectionOpen('sound')}
            onToggle={() => handleToggleSection('sound')}
          >
            <div className="flex items-center justify-between mb-3">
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
          </OptionsSection>

          {/* HAND CARD HOVER Behaviour Section */}
          <OptionsSection
            title="HAND CARD HOVER"
            icon={
              settings.handPreviewMode === 'enlarge' ? (
                <Maximize2 className="w-4 h-4 text-[#e6b96d]" />
              ) : (
                <Eye className="w-4 h-4 text-[#e6b96d]" />
              )
            }
            isOpen={isSectionOpen('hand-card-hover')}
            onToggle={() => handleToggleSection('hand-card-hover')}
          >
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
                ENLARGE
              </button>
            </div>
          </OptionsSection>

          {/* BATTLE FIELD SIZES Section */}
          <OptionsSection
            title="BATTLE FIELD SIZES"
            icon={<Layout className="w-4 h-4 text-[#e6b96d]" />}
            isOpen={isSectionOpen('battle-field-sizes')}
            onToggle={() => handleToggleSection('battle-field-sizes')}
          >
            <p className="text-[10px] leading-relaxed text-[#a99a82] mb-3">
              Adjust the size of cards and elements on the battlefield. Range: 60% to 150%.
            </p>
            <div className="space-y-3">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">MONSTER SLOTS</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.monsterSlotScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.1}
                value={settings.monsterSlotScale}
                onChange={(e) => onUpdateSettings({ ...settings, monsterSlotScale: Number(e.target.value) })}
                aria-label="Monster Slot Scale"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.monsterSlotScale - 0.6) / 0.9) * 100}%, #14100d ${((settings.monsterSlotScale - 0.6) / 0.9) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>60%</span>
                <span>150%</span>
              </div>

              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">HERO SLOTS</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.heroSlotScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.1}
                value={settings.heroSlotScale}
                onChange={(e) => onUpdateSettings({ ...settings, heroSlotScale: Number(e.target.value) })}
                aria-label="Hero Slot Scale"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.heroSlotScale - 0.6) / 0.9) * 100}%, #14100d ${((settings.heroSlotScale - 0.6) / 0.9) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>60%</span>
                <span>150%</span>
              </div>

              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">HAND CARDS</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.handCardScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.1}
                value={settings.handCardScale}
                onChange={(e) => onUpdateSettings({ ...settings, handCardScale: Number(e.target.value) })}
                aria-label="Hand Card Scale"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.handCardScale - 0.6) / 0.9) * 100}%, #14100d ${((settings.handCardScale - 0.6) / 0.9) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>60%</span>
                <span>150%</span>
              </div>

              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">ENEMY HAND CARDS</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.enemyHandCardScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.1}
                value={settings.enemyHandCardScale}
                onChange={(e) => onUpdateSettings({ ...settings, enemyHandCardScale: Number(e.target.value) })}
                aria-label="Enemy Hand Card Scale"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.enemyHandCardScale - 0.6) / 0.9) * 100}%, #14100d ${((settings.enemyHandCardScale - 0.6) / 0.9) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>60%</span>
                <span>150%</span>
              </div>

              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">DECK PILES</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.deckScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.1}
                value={settings.deckScale}
                onChange={(e) => onUpdateSettings({ ...settings, deckScale: Number(e.target.value) })}
                aria-label="Deck Scale"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.deckScale - 0.6) / 0.9) * 100}%, #14100d ${((settings.deckScale - 0.6) / 0.9) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>60%</span>
                <span>150%</span>
              </div>

              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">GRAVEYARD PILES</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.graveyardScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.1}
                value={settings.graveyardScale}
                onChange={(e) => onUpdateSettings({ ...settings, graveyardScale: Number(e.target.value) })}
                aria-label="Graveyard Scale"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.graveyardScale - 0.6) / 0.9) * 100}%, #14100d ${((settings.graveyardScale - 0.6) / 0.9) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>60%</span>
                <span>150%</span>
              </div>

              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">SLOT GAP SPACING</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.slotGapScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.1}
                value={settings.slotGapScale}
                onChange={(e) => onUpdateSettings({ ...settings, slotGapScale: Number(e.target.value) })}
                aria-label="Slot Gap Scale"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.slotGapScale - 0.5) / 1.5) * 100}%, #14100d ${((settings.slotGapScale - 0.5) / 1.5) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>50%</span>
                <span>200%</span>
              </div>

              <div className="mt-4 pt-4 border-t border-[#3b2d1f]">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">RIGHT-CLICK PREVIEW SIZE</span>
                  <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.rightClickPreviewScale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={settings.rightClickPreviewScale}
                  onChange={(e) => onUpdateSettings({ ...settings, rightClickPreviewScale: Number(e.target.value) })}
                  aria-label="Right-Click Preview Size"
                  className="fantasy-slider w-full cursor-pointer"
                  style={{
                    background: `linear-gradient(90deg, #e59a34 ${((settings.rightClickPreviewScale - 0.5) / 1.5) * 100}%, #14100d ${((settings.rightClickPreviewScale - 0.5) / 1.5) * 100}%)`,
                  }}
                />
                <div className="flex justify-between text-[10px] text-[#a99a82] mt-1">
                  <span>50%</span>
                  <span>200%</span>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-[#3b2d1f]">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">HOVER PREVIEW SIZE</span>
                  <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.hoverPreviewScale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={settings.hoverPreviewScale}
                  onChange={(e) => onUpdateSettings({ ...settings, hoverPreviewScale: Number(e.target.value) })}
                  aria-label="Hover Preview Size"
                  className="fantasy-slider w-full cursor-pointer"
                  style={{
                    background: `linear-gradient(90deg, #e59a34 ${((settings.hoverPreviewScale - 0.5) / 1.5) * 100}%, #14100d ${((settings.hoverPreviewScale - 0.5) / 1.5) * 100}%)`,
                  }}
                />
                <div className="flex justify-between text-[10px] text-[#a99a82] mt-1">
                  <span>50%</span>
                  <span>200%</span>
                </div>
              </div>

              {/* Enlarge mode settings - only shown when enlarge is active */}
              {settings.handPreviewMode === 'enlarge' && (
                <div className="mt-4 pt-4 border-t border-[#3b2d1f]">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">ENLARGE SIZE</span>
                    <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round((settings.handEnlargeScale - 1) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={1.0}
                    max={2.0}
                    step={0.1}
                    value={settings.handEnlargeScale}
                    onChange={(e) => onUpdateSettings({ ...settings, handEnlargeScale: Number(e.target.value) })}
                    aria-label="Enlarge Size"
                    className="fantasy-slider w-full cursor-pointer"
                    style={{
                      background: `linear-gradient(90deg, #e59a34 ${((settings.handEnlargeScale - 1.0) / 1.0) * 100}%, #14100d ${((settings.handEnlargeScale - 1.0) / 1.0) * 100}%)`,
                    }}
                  />
                  <div className="flex justify-between text-[10px] text-[#a99a82] mt-1">
                    <span>100%</span>
                    <span>200%</span>
                  </div>
                </div>
              )}
            </div>
          </OptionsSection>

          {/* CARD PREVIEW TIMING Section (hover appear/disappear, detected per card source) */}
          <OptionsSection
            title="CARD PREVIEW TIMING"
            icon={<Eye className="w-4 h-4 text-[#e6b96d]" />}
            isOpen={isSectionOpen('card-preview-timing')}
            onToggle={() => handleToggleSection('card-preview-timing')}
          >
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
          </OptionsSection>

          {/* FADE OPTIONS Section (collapsed by default) */}
          <OptionsSection
            title="FADE OPTIONS"
            icon={<Eye className="w-4 h-4 text-[#e6b96d]" />}
            isOpen={isSectionOpen('fade-options')}
            onToggle={() => handleToggleSection('fade-options')}
          >
            <p className="text-[10px] leading-relaxed text-[#a99a82] mb-3">
              How fast the big card preview fades in and out. Hand cards default to 400ms, field
              cards to 1000ms in and 500ms out.
            </p>
            <div className="space-y-3">
              <FadeSlider
                label="HAND FADE IN"
                value={settings.handPreviewFadeInMs}
                onChange={(value) => onUpdateSettings({ ...settings, handPreviewFadeInMs: value })}
              />
              <FadeSlider
                label="HAND FADE OUT"
                value={settings.handPreviewFadeOutMs}
                onChange={(value) => onUpdateSettings({ ...settings, handPreviewFadeOutMs: value })}
              />
              <FadeSlider
                label="FIELD FADE IN"
                value={settings.fieldPreviewFadeInMs}
                onChange={(value) => onUpdateSettings({ ...settings, fieldPreviewFadeInMs: value })}
              />
              <FadeSlider
                label="FIELD FADE OUT"
                value={settings.fieldPreviewFadeOutMs}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, fieldPreviewFadeOutMs: value })
                }
              />
            </div>
          </OptionsSection>

          {/* SPEED DRAW CARD Section (collapsed by default) */}
          <OptionsSection
            title="SPEED DRAW CARD"
            icon={<Sparkles className="w-4 h-4 text-[#e6b96d]" />}
            isOpen={isSectionOpen('speed-draw-card')}
            onToggle={() => handleToggleSection('speed-draw-card')}
          >
            <p className="text-[10px] leading-relaxed text-[#a99a82] mb-3">
              How long the card takes to fly from your deck into your hand, and how long the cards
              already in your hand take to spread aside for it. A lower value is faster. Defaults
              are 2800ms (2.8s) for the draw and 2600ms for the hand.
            </p>
            <FadeSlider
              label="CARD DRAW SPEED"
              value={settings.cardDrawSpeedMs}
              min={600}
              max={6000}
              step={100}
              onChange={(value) => onUpdateSettings({ ...settings, cardDrawSpeedMs: value })}
            />
            <div className="flex justify-between text-[10px] text-[#a99a82]">
              <span>FASTER</span>
              <span>SLOWER</span>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">DRAW MULTIPLE SPEED</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{settings.drawMultipleSpeed}x</span>
              </div>
              <input
                type="range"
                min={1}
                max={20}
                step={1}
                value={settings.drawMultipleSpeed}
                onChange={(e) => onUpdateSettings({ ...settings, drawMultipleSpeed: Number(e.target.value) })}
                aria-label="Draw Multiple Speed"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.drawMultipleSpeed - 1) / 19) * 100}%, #14100d ${((settings.drawMultipleSpeed - 1) / 19) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82] mt-1">
                <span>SLOWER</span>
                <span>FASTER</span>
              </div>
              <p className="text-[10px] leading-relaxed text-[#a99a82] mt-2">
                When drawing several cards at once (e.g. Abyssal Oracle), per-card draw speed is divided by (this value × number of cards). Default 2 gives 10x for 5 cards.
              </p>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <FadeSlider
                label="CARD DRAG SPEED (ENEMY)"
                value={settings.cardDragSpeedMs}
                min={100}
                max={1500}
                step={50}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, cardDragSpeedMs: value })
                }
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>FASTER</span>
                <span>SLOWER</span>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <FadeSlider
                label="HAND SPREAD SPEED"
                value={settings.handSpreadSpeedMs}
                min={400}
                max={4000}
                step={100}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, handSpreadSpeedMs: value })
                }
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>FASTER</span>
                <span>SLOWER</span>
              </div>
            </div>
          </OptionsSection>

          {/* AI CONTROL SPEED Section */}
          <OptionsSection
            title="AI CONTROL SPEED"
            icon={<Sparkles className="w-4 h-4 text-[#e6b96d]" />}
            isOpen={isSectionOpen('ai-control-speed')}
            onToggle={() => handleToggleSection('ai-control-speed')}
          >
            <p className="text-[10px] leading-relaxed text-[#a99a82] mb-3">
              How fast the enemy AI acts between draws, summons, and attacks. A lower value is
              faster. Default is 520ms.
            </p>
            <FadeSlider
              label="AI ACTION DELAY"
              value={settings.aiControlSpeedMs}
              min={200}
              max={2000}
              step={20}
              onChange={(value) =>
                onUpdateSettings({ ...settings, aiControlSpeedMs: value })
              }
            />
            <div className="flex justify-between text-[10px] text-[#a99a82]">
              <span>FASTER</span>
              <span>SLOWER</span>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <FadeSlider
                label="AI SUMMON DELAY"
                value={settings.aiSummonDelayMs}
                min={100}
                max={3000}
                step={20}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, aiSummonDelayMs: value })
                }
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>FASTER</span>
                <span>SLOWER</span>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <FadeSlider
                label="AI ATTACK DELAY"
                value={settings.aiAttackDelayMs}
                min={100}
                max={3000}
                step={20}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, aiAttackDelayMs: value })
                }
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>FASTER</span>
                <span>SLOWER</span>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <FadeSlider
                label="AI TURN TRANSITION DELAY"
                value={settings.aiTransitionDelayMs}
                min={100}
                max={3000}
                step={20}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, aiTransitionDelayMs: value })
                }
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>FASTER</span>
                <span>SLOWER</span>
              </div>
            </div>
          </OptionsSection>

          {/* BATTLE START INTRO Section */}
          <OptionsSection
            title="BATTLE START INTRO"
            icon={<Sparkles className="w-4 h-4 text-[#e6b96d]" />}
            isOpen={isSectionOpen('battle-start-intro')}
            onToggle={() => handleToggleSection('battle-start-intro')}
          >
            <p className="text-[10px] leading-relaxed text-[#a99a82] mb-3">
              Cinematic intro at the start of a battle: heroes summon with a super effect and screen shake, then a dark-fantasy start alert, then the first hand is dealt. Lower values are faster.
            </p>
            <FadeSlider
              label="HERO START SPEED"
              value={settings.heroStartSpeedMs}
              min={300}
              max={3000}
              step={50}
              onChange={(value) => onUpdateSettings({ ...settings, heroStartSpeedMs: value })}
            />
            <div className="flex justify-between text-[10px] text-[#a99a82]">
              <span>FASTER</span>
              <span>SLOWER</span>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <FadeSlider
                label="START ALERT SPEED"
                value={settings.startAlertSpeedMs}
                min={1000}
                max={6000}
                step={100}
                onChange={(value) => onUpdateSettings({ ...settings, startAlertSpeedMs: value })}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>FASTER</span>
                <span>SLOWER</span>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">START ALERT SIZE</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.startAlertSize * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.6}
                step={0.1}
                value={settings.startAlertSize}
                onChange={(e) => onUpdateSettings({ ...settings, startAlertSize: Number(e.target.value) })}
                aria-label="Start Alert Size"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.startAlertSize - 0.6) / 1.0) * 100}%, #14100d ${((settings.startAlertSize - 0.6) / 1.0) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>60%</span>
                <span>160%</span>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <p className="text-[10px] leading-relaxed text-[#a99a82] mb-3">
                3D transform of the start-combat text object on the field. Adjust position, depth and rotation.
              </p>
              {[
                { key: 'introTextOffsetX', label: 'TEXT OFFSET X', min: -400, max: 400, step: 5, suffix: 'px' },
                { key: 'introTextOffsetY', label: 'TEXT OFFSET Y', min: -300, max: 300, step: 5, suffix: 'px' },
                { key: 'introTextDepth', label: 'TEXT DEPTH (Z)', min: -600, max: 600, step: 10, suffix: 'px' },
                { key: 'introTextRotateX', label: 'TEXT ROTATE X', min: -90, max: 90, step: 1, suffix: '°' },
                { key: 'introTextRotateY', label: 'TEXT ROTATE Y', min: -90, max: 90, step: 1, suffix: '°' },
                { key: 'introTextRotateZ', label: 'TEXT ROTATE Z', min: -180, max: 180, step: 1, suffix: '°' },
              ].map((cfg) => (
                <div key={cfg.key} className="mt-3 first:mt-0">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">{cfg.label}</span>
                    <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round((settings as any)[cfg.key])}{cfg.suffix}</span>
                  </div>
                  <input
                    type="range"
                    min={cfg.min}
                    max={cfg.max}
                    step={cfg.step}
                    value={(settings as any)[cfg.key]}
                    onChange={(e) => onUpdateSettings({ ...settings, [cfg.key]: Number(e.target.value) })}
                    aria-label={cfg.label}
                    className="fantasy-slider w-full cursor-pointer"
                    style={{
                      background: `linear-gradient(90deg, #e59a34 ${(((settings as any)[cfg.key] - cfg.min) / (cfg.max - cfg.min)) * 100}%, #14100d ${(((settings as any)[cfg.key] - cfg.min) / (cfg.max - cfg.min)) * 100}%)`,
                    }}
                  />
                  <div className="flex justify-between text-[10px] text-[#a99a82]">
                    <span>{cfg.min}</span>
                    <span>{cfg.max}</span>
                  </div>
                </div>
              ))}
            </div>
          </OptionsSection>

          {/* ADMIN Toggle Section */}
          <OptionsSection
            title="ADMIN"
            icon={<Settings className="w-4 h-4 text-[#e6b96d]" />}
            isOpen={isSectionOpen('admin')}
            onToggle={() => handleToggleSection('admin')}
          >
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
                    onOpenCardForge();
                  }}
                  className="w-full py-2.5 px-4 rounded-lg btn-bronze-crimson flex items-center justify-center gap-2.5 font-display text-sm font-bold tracking-wider text-amber-100 cursor-pointer whitespace-nowrap"
                >
                  <Flame className="w-4 h-4 text-amber-300" />
                  CARD FORGE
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
              </div>
            )}
          </OptionsSection>
        </div>

        {/* Bottom Buttons */}
        <div className="mt-5 flex justify-center gap-3">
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
          <button
            type="button"
            onClick={handleResetAll}
            aria-label="Reset all settings to default"
            className="btn-bronze-crimson px-6 py-2 rounded-md font-display text-sm font-bold tracking-widest text-[#f3ead8] cursor-pointer"
          >
            RESET ALL
          </button>
        </div>
      </div>
    </div>
  );
};
