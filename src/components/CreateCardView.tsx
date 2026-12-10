import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, PlusCircle, Upload, AlertCircle, Sparkles } from 'lucide-react';
import type {
  ArtPresetKey,
  CardData,
  ElementType,
  PowerSocketId,
  RarityTier,
} from '../types/game';
import { ART_PRESET_OPTIONS } from './FantasyArt';
import { POWER_SOCKET_LIST, POWER_SOCKETS } from '../data/powerSockets';
import { GameCard } from './GameCard';
import { PowerSocketIcon } from './PowerSocketIcon';
import { validateAndBuildCustomCard } from '../game/cardLogic';
import { requestGeneratedArt, setCachedArt } from '../utils/imageCache';
import { soundEngine } from '../audio/soundEngine';

interface CreateCardViewProps {
  cachedArtMap: Record<string, string>;
  onSaveCard: (card: CardData) => void;
  onBack: () => void;
  onGoToLibrary: () => void;
}

const ELEMENTS: ElementType[] = [
  'DARK',
  'FIRE',
  'LIGHT',
  'POISON / DARK',
  'LIGHTNING',
  'FROST',
  'EARTH',
];

const RARITIES: RarityTier[] = [
  'COMMON',
  'UNCOMMON',
  'RARE',
  'EPIC',
  'LEGENDARY',
];

export const CreateCardView: React.FC<CreateCardViewProps> = ({
  cachedArtMap,
  onSaveCard,
  onBack,
  onGoToLibrary,
}) => {
  const [name, setName] = useState('INFERNAL WARDEN');
  const [element, setElement] = useState<ElementType>('FIRE');
  const [power, setPower] = useState(84);
  const [attack, setAttack] = useState(740);
  const [health, setHealth] = useState(820);
  const [rarity, setRarity] = useState<RarityTier>('LEGENDARY');
  const [effectText, setEffectText] = useState(
    'Calls down obsidian firestorms on entry, igniting enemies with Burn +15 and amplifying Flame Slash.'
  );
  const [artKey, setArtKey] = useState<ArtPresetKey>('ember-drake');
  const [customArtUrl, setCustomArtUrl] = useState<string>('');
  const [aiPrompt, setAiPrompt] = useState(
    'Obsidian fire warden knight with blazing magma greatsword and molten armor'
  );
  const [isGeneratingArt, setIsGeneratingArt] = useState(false);
  const [sockets, setSockets] = useState<PowerSocketId[]>([
    'burn',
    'armor',
    'haste',
    'drain',
    'crit',
  ]);
  const [errors, setErrors] = useState<string[]>([]);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const previewCard: CardData = {
    id: 'preview-custom',
    name: (name.trim() || 'UNNAMED HERO').toUpperCase(),
    element,
    power,
    attack,
    health,
    rarity,
    effectText: effectText.trim() || 'Describe this card ability...',
    artKey,
    customArtUrl: customArtUrl || undefined,
    sockets: sockets.length > 0 ? sockets : ['burn'],
    isCustom: true,
  };

  const handleToggleSocket = (id: PowerSocketId) => {
    soundEngine.playClick();
    setSavedNotice(null);
    setSockets((prev) => {
      if (prev.includes(id) && prev.length > 1) {
        return prev.filter((item) => item !== id);
      }
      if (!prev.includes(id) && prev.length < 5) {
        return [...prev, id];
      }
      if (!prev.includes(id) && prev.length >= 5) {
        return [...prev.slice(0, 4), id];
      }
      return prev;
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomArtUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateAiArt = async () => {
    soundEngine.playClick();
    setErrors([]);
    setSavedNotice(null);
    setIsGeneratingArt(true);
    try {
      const promptToUse =
        aiPrompt.trim() ||
        `Dark fantasy trading card portrait of ${name || 'Abyssal Champion'}, ${element} element, ${effectText}`;
      const imageUrl = await requestGeneratedArt(promptToUse, '1:1');
      setCustomArtUrl(imageUrl);
      await setCachedArt(`custom-preview-${Date.now()}`, imageUrl);
    } catch (err) {
      setErrors([
        err instanceof Error
          ? err.message
          : 'Failed to generate AI artwork. Ensure GEMINI_API_KEY is configured or upload an image file.',
      ]);
    } finally {
      setIsGeneratingArt(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateAndBuildCustomCard({
      name,
      element,
      power,
      attack,
      health,
      rarity,
      effectText,
      artKey,
      customArtUrl: customArtUrl || undefined,
      sockets,
    });
    if (!res.valid || !res.sanitized) {
      setErrors(res.errors);
      setSavedNotice(null);
      return;
    }
    setErrors([]);
    soundEngine.playVictory();
    onSaveCard(res.sanitized);
    setSavedNotice(`Saved "${res.sanitized.name}" to Cards Libraries & Deck Pool!`);
  };

  return (
    <div className="min-h-[100dvh] w-full overflow-x-hidden bg-[#0d1016] text-[#f3ead8] flex flex-col">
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
              DUEL CARD FORGE - CREATE CUSTOM CARD
            </h1>
            <p className="text-[11px] sm:text-xs text-[#b5a58d]">
              MODE: DUEL (3-HERO ROSTER) · Up to 5 power-up sockets
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onGoToLibrary();
          }}
          className="btn-bronze-gold px-4 py-2 rounded-md font-display text-xs font-bold tracking-wider cursor-pointer whitespace-nowrap"
        >
          VIEW CARDS LIBRARIES
        </button>
      </div>

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
        {/* Form Controls */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 fantasy-panel rounded-xl p-4 sm:p-6 space-y-5"
        >
          {errors.length > 0 && (
            <div className="rounded-lg p-3.5 bg-red-950/70 border border-red-400/70 text-red-200 text-sm space-y-1">
              {errors.map((err, i) => (
                <div key={i} className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{err}</span>
                </div>
              ))}
            </div>
          )}

          {savedNotice && (
            <div className="rounded-lg p-3.5 bg-emerald-950/75 border border-emerald-400/70 text-emerald-200 text-sm flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-300" />
                <span>{savedNotice}</span>
              </div>
              <button
                type="button"
                onClick={onGoToLibrary}
                className="underline font-semibold text-amber-200 cursor-pointer whitespace-nowrap"
              >
                Open Library
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="card-name-input" className="block text-xs font-display font-bold text-amber-200 mb-1.5">
                CARD NAME
              </label>
              <input
                id="card-name-input"
                type="text"
                maxLength={26}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. SHADOW FIEND"
                className="w-full fantasy-inset rounded-lg px-3.5 py-2.5 text-sm text-[#f3ead8] focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div>
              <label htmlFor="card-element-select" className="block text-xs font-display font-bold text-amber-200 mb-1.5">
                ELEMENT / TYPE
              </label>
              <select
                id="card-element-select"
                value={element}
                onChange={(e) => setElement(e.target.value as ElementType)}
                className="w-full fantasy-inset rounded-lg px-3.5 py-2.5 text-sm text-[#f3ead8] focus:outline-none focus:ring-2 focus:ring-amber-400"
              >
                {ELEMENTS.map((el) => (
                  <option key={el} value={el} className="bg-[#181412]">
                    {el}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="card-power-input" className="block text-xs font-display font-bold text-sky-300 mb-1.5">
                POWER (0–100)
              </label>
              <input
                id="card-power-input"
                type="number"
                min={0}
                max={100}
                value={power}
                onChange={(e) => setPower(Number(e.target.value))}
                className="w-full fantasy-inset rounded-lg px-3.5 py-2.5 text-sm font-mono-nums text-[#f3ead8] focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div>
              <label htmlFor="card-attack-input" className="block text-xs font-display font-bold text-rose-300 mb-1.5">
                ATTACK (0–1000)
              </label>
              <input
                id="card-attack-input"
                type="number"
                min={0}
                max={1000}
                value={attack}
                onChange={(e) => setAttack(Number(e.target.value))}
                className="w-full fantasy-inset rounded-lg px-3.5 py-2.5 text-sm font-mono-nums text-[#f3ead8] focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div>
              <label htmlFor="card-health-input" className="block text-xs font-display font-bold text-emerald-300 mb-1.5">
                HEALTH (1–1000)
              </label>
              <input
                id="card-health-input"
                type="number"
                min={1}
                max={1000}
                value={health}
                onChange={(e) => setHealth(Number(e.target.value))}
                className="w-full fantasy-inset rounded-lg px-3.5 py-2.5 text-sm font-mono-nums text-[#f3ead8] focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>
          </div>

          {/* Rarity 5 Tiers */}
          <div>
            <span className="block text-xs font-display font-bold text-amber-200 mb-2">
              RARITY TIER
            </span>
            <div className="flex flex-wrap gap-2">
              {RARITIES.map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setRarity(tier);
                  }}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-display font-bold tracking-wider cursor-pointer transition-all ${
                    rarity === tier
                      ? 'btn-bronze-gold text-amber-100 ring-2 ring-amber-300'
                      : 'btn-bronze-stone text-[#bfb198]'
                  }`}
                >
                  {tier}
                </button>
              ))}
            </div>
          </div>

          {/* Card Effect Text */}
          <div>
            <label htmlFor="card-effect-input" className="block text-xs font-display font-bold text-amber-200 mb-1.5">
              CARD EFFECT TEXT (SHOWN IN RARITY OVERLAY)
            </label>
            <textarea
              id="card-effect-input"
              rows={3}
              maxLength={220}
              value={effectText}
              onChange={(e) => setEffectText(e.target.value)}
              className="w-full fantasy-inset rounded-lg px-3.5 py-2.5 text-sm text-[#f3ead8] focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>

          {/* Artwork Preset, AI Prompt Generator & Custom Upload */}
          <div className="fantasy-inset rounded-lg p-4 space-y-3">
            <div className="text-xs font-display font-bold text-amber-200">
              AI PAINTED ARTWORK GENERATOR (GEMINI)
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Describe creature/hero painting..."
                aria-label="AI Artwork Prompt"
                className="flex-1 bg-[#120f0d] border border-[#594429] rounded-lg px-3 py-2 text-sm text-[#f3ead8] focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <button
                type="button"
                disabled={isGeneratingArt}
                onClick={handleGenerateAiArt}
                className="btn-bronze-purple px-4 py-2 rounded-lg flex items-center justify-center gap-2 text-xs font-display font-bold tracking-wider cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4 text-amber-300" />
                {isGeneratingArt ? 'Painting...' : 'Generate AI Art'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label htmlFor="card-art-select" className="block text-xs font-display font-bold text-amber-200 mb-1.5">
                ARTWORK PRESET
              </label>
              <select
                id="card-art-select"
                value={artKey}
                onChange={(e) => {
                  setCustomArtUrl('');
                  setArtKey(e.target.value as ArtPresetKey);
                }}
                className="w-full fantasy-inset rounded-lg px-3.5 py-2.5 text-sm text-[#f3ead8]"
              >
                {ART_PRESET_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key} className="bg-[#181412]">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="btn-bronze-stone w-full px-4 py-2.5 rounded-lg flex items-center justify-center gap-2 text-xs font-bold tracking-wider cursor-pointer">
                <Upload className="w-4 h-4 text-amber-300" />
                {customArtUrl ? 'Replace Uploaded Art' : 'Upload Custom Artwork'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* 5 Power-Up Sockets Picker */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-display font-bold text-amber-200">
                ASSIGN POWER-UP SOCKETS ({sockets.length}/5)
              </span>
              <span className="text-[11px] text-[#b4a68f]">
                Click to toggle up to 5 sockets
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {POWER_SOCKET_LIST.map((sock) => {
                const selected = sockets.includes(sock.id);
                return (
                  <button
                    key={sock.id}
                    type="button"
                    onClick={() => handleToggleSocket(sock.id)}
                    className={`p-2.5 rounded-lg flex flex-col items-center gap-1.5 text-center cursor-pointer transition-all ${
                      selected
                        ? 'bg-[#2c2217] border-2 border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.3)]'
                        : 'fantasy-inset opacity-75 hover:opacity-100'
                    }`}
                  >
                    <PowerSocketIcon socketId={sock.id} size="sm" />
                    <span className="text-[11px] font-display font-bold text-[#f3ead8]">
                      {sock.name}
                    </span>
                    <span className="text-[10px] text-amber-300">{sock.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              className="btn-bronze-orange px-8 py-3 rounded-lg flex items-center gap-2 font-display text-base font-bold tracking-wider text-white cursor-pointer"
            >
              <PlusCircle className="w-5 h-5" />
              SAVE CUSTOM CARD
            </button>
          </div>
        </form>

        {/* Live Interactive Card Preview */}
        <div className="lg:col-span-5 fantasy-panel rounded-xl p-6 flex flex-col items-center">
          <h2 className="font-display text-sm font-bold tracking-widest text-amber-200 mb-4">
            LIVE CARD PREVIEW
          </h2>
          <GameCard card={previewCard} cachedArtMap={cachedArtMap} socketLayout="bottom" />
          <div className="mt-5 w-full fantasy-inset rounded-lg p-3.5 space-y-1.5">
            <div className="text-xs font-display font-bold text-amber-200">
              EQUIPPED SOCKETS ({sockets.length}/5):
            </div>
            <div className="flex flex-wrap gap-2 text-xs text-[#cfc2ab]">
              {sockets.map((sid, idx) => (
                <span key={`${sid}-${idx}`}>
                  {POWER_SOCKETS[sid].name} ({POWER_SOCKETS[sid].shortLabel})
                  {idx < sockets.length - 1 ? ' ·' : ''}
                </span>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
