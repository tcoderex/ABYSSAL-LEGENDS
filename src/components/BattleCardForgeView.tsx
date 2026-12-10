import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Hammer,
  Layers,
  Loader2,
  PlusCircle,
  Sparkles,
  Swords,
  Upload,
} from 'lucide-react';
import type {
  ArtPresetKey,
  CardData,
  ElementType,
  PowerSocketId,
  RarityTier,
} from '../types/game';
import { ART_PRESET_OPTIONS } from './FantasyArt';
import { POWER_SOCKETS } from '../data/powerSockets';
import { GameCard } from './GameCard';
import {
  MAX_BATTLE_DECK_COPIES,
  MAX_BATTLE_DECK_SIZE,
  validateAndBuildCustomCard,
} from '../game/cardLogic';
import { requestGeneratedArt, setCachedArt } from '../utils/imageCache';
import {
  FORGE_ELEMENTS,
  FORGE_RARITIES,
  analyzeForgedCard,
  generateForgeArtPrompt,
  generateForgeDraft,
  type ForgeAnalysis,
  type ForgeCardDraft,
  type ForgeFieldKey,
} from '../utils/forgeAi';
import { soundEngine } from '../audio/soundEngine';

interface BattleCardForgeViewProps {
  cachedArtMap: Record<string, string>;
  onSaveCard: (card: CardData) => void;
  /** Replace an already-saved card (used when alternate artwork is painted after saving). */
  onUpdateCard?: (card: CardData) => void;
  /** Add one copy of a card id to the equipped battle deck. Returns false when the deck is full/at copy cap. */
  onAddToBattleDeck: (cardId: string) => boolean;
  equippedBattleDeckName?: string;
  equippedBattleDeckCount?: number;
  onBack: () => void;
  onGoToLibrary: () => void;
  onGoToBattleDeckBuilder: () => void;
}

const ALL_FORGE_FIELDS: ForgeFieldKey[] = [
  'name',
  'element',
  'power',
  'attack',
  'health',
  'rarity',
  'effectText',
  'artPrompt',
];

const AI_FIELD_LABELS: Record<ForgeFieldKey, string> = {
  name: 'AI Name',
  element: 'AI Element',
  power: 'AI Power',
  attack: 'AI Attack',
  health: 'AI Health',
  rarity: 'AI Rarity',
  effectText: 'AI Effect',
  artPrompt: 'AI Prompt',
};

const ELEMENT_TAGS: Record<ElementType, string[]> = {
  DARK: ['SHADOW ASSAULT', 'SOUL DRAIN'],
  FIRE: ['BURN SCALING', 'AGGRO PRESSURE'],
  LIGHT: ['HOLY RETRIBUTION', 'GUARDIAN STANCE'],
  'POISON / DARK': ['TOXIN STACKS', 'CORROSION'],
  LIGHTNING: ['STORM SURGE', 'BURST DAMAGE'],
  FROST: ['DEEP CHILL', 'CONTROL LOCK'],
  EARTH: ['TANK FRONTLINE', 'THORNS WALL'],
};

function buildFallbackAnalysis(draft: ForgeCardDraft, sockets: PowerSocketId[]): ForgeAnalysis {
  const tags = [...(ELEMENT_TAGS[draft.element] ?? [])];
  for (const sid of sockets.slice(0, 2)) {
    const tag = POWER_SOCKETS[sid]?.archetypeTag;
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  if (draft.rarity === 'LEGENDARY') tags.push('APEX THREAT');
  if (draft.rarity === 'COMMON') tags.push('SWARM FILLER');
  return {
    summary: `${draft.name} is a ${draft.rarity} ${draft.element} combatant forged for the front line of tactical battle.`,
    synergyTags: tags.slice(0, 5),
    alternateArtPrompts: [
      `${draft.name}, ${draft.element} champion in a dramatic alternate battle pose amid embers and broken obsidian, dark fantasy portrait, no text, no border`,
      `${draft.name}, ${draft.element} hero unleashing a signature ability surrounded by swirling energy, cinematic dark fantasy painting, no text, no border`,
    ],
    balanceNote: `Power ${draft.power} fits the ${draft.rarity} tier; ATK ${draft.attack} / HP ${draft.health} trades off cleanly against the deploy cost.`,
  };
}

export const BattleCardForgeView: React.FC<BattleCardForgeViewProps> = ({
  cachedArtMap,
  onSaveCard,
  onUpdateCard,
  onAddToBattleDeck,
  equippedBattleDeckName,
  equippedBattleDeckCount = 0,
  onBack,
  onGoToLibrary,
  onGoToBattleDeckBuilder,
}) => {
  // Concept description driving every AI button
  const [description, setDescription] = useState('');

  // Draft fields
  const [name, setName] = useState('CRIMSON HARBINGER');
  const [element, setElement] = useState<ElementType>('FIRE');
  const [power, setPower] = useState(72);
  const [attack, setAttack] = useState(640);
  const [health, setHealth] = useState(580);
  const [rarity, setRarity] = useState<RarityTier>('EPIC');
  const [effectText, setEffectText] = useState(
    'On summon, unleashes a firestorm that scorches all adjacent enemies with Burn and fuels Flame Slash.'
  );
  const [artPrompt, setArtPrompt] = useState(
    'Crimson armored harbinger wreathed in living flame, holding a burning halberd, obsidian battlefield backdrop'
  );
  const [artKey, setArtKey] = useState<ArtPresetKey>('ember-drake');
  const [customArtUrl, setCustomArtUrl] = useState<string>('');
  const [sockets, setSockets] = useState<PowerSocketId[]>(['burn', 'armor', 'haste', 'drain', 'crit']);

  // Flow state
  const [stage, setStage] = useState<'forge' | 'complete'>('forge');
  const [forgedCard, setForgedCard] = useState<CardData | null>(null);
  const [saved, setSaved] = useState(false);
  const [addedToDeck, setAddedToDeck] = useState(false);
  const [analysis, setAnalysis] = useState<ForgeAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  // Busy / feedback state ('description' | 'all' | 'artwork' | a ForgeFieldKey | `alt-${index}`)
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const busyAny = busy !== null;

  const currentDraft = (): ForgeCardDraft => ({
    name,
    element,
    power,
    attack,
    health,
    rarity,
    effectText,
    artPrompt,
  });

  const conceptText = (): string =>
    [
      description.trim(),
      name.trim() && `Name: ${name.trim()}`,
      `Element: ${element}`,
      effectText.trim() && `Effect: ${effectText.trim()}`,
      `Rarity: ${rarity}`,
    ]
      .filter(Boolean)
      .join('\n');

  const applyDraft = (partial: Partial<ForgeCardDraft>) => {
    if (partial.name !== undefined) setName(partial.name);
    if (partial.element !== undefined) setElement(partial.element);
    if (partial.power !== undefined) setPower(partial.power);
    if (partial.attack !== undefined) setAttack(partial.attack);
    if (partial.health !== undefined) setHealth(partial.health);
    if (partial.rarity !== undefined) setRarity(partial.rarity);
    if (partial.effectText !== undefined) setEffectText(partial.effectText);
    if (partial.artPrompt !== undefined) setArtPrompt(partial.artPrompt);
  };

  const failWith = (err: unknown, fallback: string) => {
    setErrors([err instanceof Error ? err.message : fallback]);
  };

  // ---------- AI generation ----------

  const handleAiField = async (field: ForgeFieldKey) => {
    soundEngine.playClick();
    setErrors([]);
    setNotice(null);
    setBusy(field);
    try {
      const partial = await generateForgeDraft(conceptText(), [field]);
      if (partial[field] === undefined) {
        throw new Error(`AI returned no value for ${AI_FIELD_LABELS[field]}. Try again.`);
      }
      applyDraft(partial);
    } catch (err) {
      failWith(err, 'Gemini could not generate that field. Fill it in manually or try again.');
    } finally {
      setBusy(null);
    }
  };

  const handleGenerateAll = async (fromDescriptionOnly: boolean) => {
    soundEngine.playClick();
    setErrors([]);
    setNotice(null);
    const concept = fromDescriptionOnly ? description.trim() : conceptText();
    if (concept.length < 4) {
      setErrors(['Describe your card concept first, then let Gemini forge it.']);
      return;
    }
    setBusy(fromDescriptionOnly ? 'description' : 'all');
    try {
      const partial = await generateForgeDraft(concept, ALL_FORGE_FIELDS);
      if (Object.keys(partial).length === 0) {
        throw new Error('AI returned an empty draft. Please try again.');
      }
      applyDraft(partial);
      setNotice('Gemini forged a complete draft — tweak any field, then paint the artwork.');
    } catch (err) {
      failWith(err, 'Gemini could not generate a card draft. Try a richer description.');
    } finally {
      setBusy(null);
    }
  };

  const paintArtwork = async (prompt: string): Promise<string> => {
    const url = await requestGeneratedArt(prompt, '1:1');
    await setCachedArt(`forge-preview-${Date.now()}`, url);
    return url;
  };

  const applyArtUrl = (url: string) => {
    setCustomArtUrl(url);
    if (forgedCard) {
      const updated: CardData = { ...forgedCard, customArtUrl: url };
      setForgedCard(updated);
      if (saved) onUpdateCard?.(updated);
    }
  };

  const handleGenerateArtwork = async () => {
    soundEngine.playClick();
    setErrors([]);
    setNotice(null);
    setBusy('artwork');
    try {
      let prompt = artPrompt.trim();
      if (!prompt) {
        prompt = await generateForgeArtPrompt(name, element, effectText);
        setArtPrompt(prompt);
      }
      const url = await paintArtwork(prompt);
      applyArtUrl(url);
      setNotice('Gemini painted new artwork for your card.');
    } catch (err) {
      failWith(
        err,
        'Failed to generate AI artwork. Ensure GEMINI_API_KEY is configured or upload an image file.'
      );
    } finally {
      setBusy(null);
    }
  };

  const handlePaintAlternateArt = async (prompt: string, index: number) => {
    soundEngine.playClick();
    setErrors([]);
    setNotice(null);
    setBusy(`alt-${index}`);
    try {
      const url = await paintArtwork(prompt);
      applyArtUrl(url);
      setNotice('Alternate artwork painted and applied to the card preview.');
    } catch (err) {
      failWith(err, 'Failed to paint alternate artwork. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  // ---------- Building / saving ----------

  const previewCard: CardData = {
    id: forgedCard?.id ?? 'forge-preview',
    name: (name.trim() || 'UNNAMED HERO').toUpperCase(),
    element,
    power: Number.isFinite(power) ? power : 0,
    attack: Number.isFinite(attack) ? attack : 0,
    health: Number.isFinite(health) ? health : 1,
    rarity,
    effectText: effectText.trim() || 'Describe this card ability...',
    artKey,
    customArtUrl: customArtUrl || undefined,
    sockets: sockets.length > 0 ? sockets : ['burn'],
    isCustom: true,
  };

  const buildForgedCard = (): CardData | null => {
    const res = validateAndBuildCustomCard({
      id: forgedCard?.id,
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
      return null;
    }
    setErrors([]);
    return res.sanitized;
  };

  const saveCardOnce = (card: CardData): boolean => {
    if (saved) {
      setForgedCard(card);
      onUpdateCard?.(card);
      return true;
    }
    onSaveCard(card);
    setForgedCard(card);
    setSaved(true);
    soundEngine.playVictory();
    return true;
  };

  const addCardToDeck = (card: CardData): boolean => {
    if (addedToDeck) return true;
    const ok = onAddToBattleDeck(card.id);
    if (!ok) {
      setErrors([
        `Could not add to the equipped battle deck: it holds ${equippedBattleDeckCount}/${MAX_BATTLE_DECK_SIZE} cards (max ${MAX_BATTLE_DECK_COPIES} copies per card). Open the Battle Deck Builder to make room.`,
      ]);
      return false;
    }
    setAddedToDeck(true);
    return true;
  };

  const runAnalysis = async (card: CardData) => {
    setAnalyzing(true);
    setAnalysis(null);
    const draft: ForgeCardDraft = {
      name: card.name,
      element: card.element,
      power: card.power,
      attack: card.attack,
      health: card.health,
      rarity: card.rarity,
      effectText: card.effectText,
      artPrompt: artPrompt.trim() || `${card.name}, ${card.element} dark fantasy portrait`,
    };
    try {
      setAnalysis(await analyzeForgedCard(draft));
    } catch {
      setAnalysis(buildFallbackAnalysis(draft, card.sockets));
    } finally {
      setAnalyzing(false);
    }
  };

  const enterComplete = (card: CardData) => {
    setStage('complete');
    setNotice(null);
    void runAnalysis(card);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleForgePreview = () => {
    soundEngine.playClick();
    const card = buildForgedCard();
    if (!card) return;
    setForgedCard(card);
    enterComplete(card);
  };

  const handleSaveToLibrary = () => {
    soundEngine.playClick();
    const card = buildForgedCard();
    if (!card) return;
    saveCardOnce(card);
    setNotice(`Saved "${card.name}" to your Cards Library & Deck Pool.`);
    enterComplete(card);
  };

  const handleAddToBattleDeck = () => {
    soundEngine.playClick();
    const card = buildForgedCard();
    if (!card) return;
    saveCardOnce(card);
    if (!addCardToDeck(card)) return;
    setNotice(`"${card.name}" saved and added to your equipped battle deck.`);
    enterComplete(card);
  };

  const handleForgeAndSave = () => {
    soundEngine.playClick();
    if (!forgedCard) return;
    saveCardOnce(forgedCard);
    setNotice(`"${forgedCard.name}" forged and saved to your collection.`);
  };

  const handleForgeAndAddToDeck = () => {
    soundEngine.playClick();
    if (!forgedCard) return;
    saveCardOnce(forgedCard);
    if (addCardToDeck(forgedCard)) {
      setNotice(`"${forgedCard.name}" saved and added to your equipped battle deck.`);
    }
  };

  const handleForgeAnother = () => {
    soundEngine.playClick();
    setStage('forge');
    setForgedCard(null);
    setSaved(false);
    setAddedToDeck(false);
    setAnalysis(null);
    setErrors([]);
    setNotice(null);
  };

  const handleBackToForge = () => {
    soundEngine.playClick();
    setStage('forge');
    setErrors([]);
    setNotice(null);
  };

  // ---------- Manual edits ----------

  const handleToggleSocket = (id: PowerSocketId) => {
    soundEngine.playClick();
    setNotice(null);
    setSockets((prev) => {
      if (prev.includes(id) && prev.length > 1) return prev.filter((item) => item !== id);
      if (!prev.includes(id) && prev.length < 5) return [...prev, id];
      if (!prev.includes(id) && prev.length >= 5) return [...prev.slice(0, 4), id];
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
        setNotice(null);
      }
    };
    reader.readAsDataURL(file);
  };

  // ---------- Small render helpers ----------

  const aiFieldButton = (field: ForgeFieldKey) => (
    <button
      type="button"
      disabled={busyAny}
      onClick={() => void handleAiField(field)}
      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-display font-bold tracking-wider cursor-pointer disabled:opacity-50 btn-bronze-purple whitespace-nowrap"
      aria-label={`Generate ${AI_FIELD_LABELS[field]} with AI`}
    >
      {busy === field ? (
        <Loader2 className="w-3 h-3 animate-spin text-amber-300" />
      ) : (
        <Sparkles className="w-3 h-3 text-amber-300" />
      )}
      {busy === field ? 'Forging…' : AI_FIELD_LABELS[field]}
    </button>
  );

  const labelRow = (field: ForgeFieldKey, text: string, textClass = 'text-amber-200') => (
    <div className="flex items-center justify-between gap-2 mb-1.5">
      <span className={`block text-xs font-display font-bold ${textClass}`}>{text}</span>
      {aiFieldButton(field)}
    </div>
  );

  const inputClass =
    'w-full fantasy-inset rounded-lg px-3.5 py-2.5 text-sm text-[#f3ead8] focus:outline-none focus:ring-2 focus:ring-amber-400';

  const completeCard = forgedCard ?? previewCard;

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
            <h1 className="font-display text-lg sm:text-2xl font-bold tracking-wider text-[#f3cf88] truncate flex items-center gap-2">
              <Hammer className="w-5 h-5 text-amber-300 shrink-0" />
              BATTLE CARD FORGE - CREATE TACTICAL CARD
            </h1>
            <p className="text-[11px] sm:text-xs text-[#b5a58d]">
              MODE: BATTLE (9-SLOT ARENA) · Gemini AI-assisted
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onGoToBattleDeckBuilder();
            }}
            className="btn-bronze-purple px-4 py-2 rounded-md font-display text-xs font-bold tracking-wider cursor-pointer whitespace-nowrap"
          >
            BATTLE DECK BUILDER
          </button>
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
      </div>

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {errors.length > 0 && (
          <div className="rounded-lg p-3.5 bg-red-950/70 border border-red-400/70 text-red-200 text-sm space-y-1 mb-5">
            {errors.map((err, i) => (
              <div key={i} className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{err}</span>
              </div>
            ))}
          </div>
        )}

        {notice && (
          <div className="rounded-lg p-3.5 bg-emerald-950/75 border border-emerald-400/70 text-emerald-200 text-sm flex items-center gap-2 mb-5">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-300" />
            <span>{notice}</span>
          </div>
        )}

        {stage === 'forge' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
            {/* Forge Form */}
            <div className="lg:col-span-7 fantasy-panel rounded-xl p-4 sm:p-6 space-y-5">
              {/* Concept description + bulk AI */}
              <div className="fantasy-inset rounded-lg p-4 space-y-3">
                <label
                  htmlFor="forge-description-input"
                  className="block text-xs font-display font-bold text-purple-300"
                >
                  DESCRIBE YOUR CARD CONCEPT (GEMINI)
                </label>
                <textarea
                  id="forge-description-input"
                  rows={3}
                  maxLength={400}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. A frost revenant knight who freezes the front line and heals allies when enemies die..."
                  className={`${inputClass} resize-none`}
                />
                <div className="flex flex-col sm:flex-row flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={busyAny}
                    onClick={() => void handleGenerateAll(true)}
                    className="btn-bronze-purple px-4 py-2 rounded-lg flex items-center justify-center gap-2 text-xs font-display font-bold tracking-wider cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {busy === 'description' ? (
                      <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-amber-300" />
                    )}
                    {busy === 'description' ? 'Forging…' : 'Generate from Description'}
                  </button>
                  <button
                    type="button"
                    disabled={busyAny}
                    onClick={() => void handleGenerateAll(false)}
                    className="btn-bronze-gold px-4 py-2 rounded-lg flex items-center justify-center gap-2 text-xs font-display font-bold tracking-wider cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {busy === 'all' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    {busy === 'all' ? 'Forging…' : 'Generate All with AI'}
                  </button>
                </div>
                <p className="text-[11px] text-[#b4a68f]">
                  Use the small AI buttons beside each field to regenerate just that stat from your concept.
                </p>
              </div>

              {/* Name / Element */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  {labelRow('name', 'CARD NAME')}
                  <input
                    id="forge-name-input"
                    type="text"
                    maxLength={26}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. SHADOW FIEND"
                    className={inputClass}
                  />
                </div>
                <div>
                  {labelRow('element', 'ELEMENT / TYPE')}
                  <select
                    id="forge-element-select"
                    value={element}
                    onChange={(e) => setElement(e.target.value as ElementType)}
                    className={inputClass}
                  >
                    {FORGE_ELEMENTS.map((el) => (
                      <option key={el} value={el} className="bg-[#181412]">
                        {el}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Power / Attack / Health — slider + numeric value, per the forge mockup */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  {labelRow('power', 'POWER (0–100)', 'text-sky-300')}
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={Number.isFinite(power) ? power : 0}
                      onChange={(e) => setPower(Number(e.target.value))}
                      aria-label="Power slider"
                      className="flex-1 min-w-0 accent-sky-400 cursor-pointer"
                    />
                    <input
                      id="forge-power-input"
                      type="number"
                      min={0}
                      max={100}
                      value={power}
                      onChange={(e) => setPower(Number(e.target.value))}
                      className="w-[68px] shrink-0 fantasy-inset rounded-lg px-2.5 py-2 text-sm font-mono-nums text-[#f3ead8] focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                  </div>
                </div>
                <div>
                  {labelRow('attack', 'ATTACK (0–1000)', 'text-rose-300')}
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0}
                      max={1000}
                      step={5}
                      value={Number.isFinite(attack) ? attack : 0}
                      onChange={(e) => setAttack(Number(e.target.value))}
                      aria-label="Attack slider"
                      className="flex-1 min-w-0 accent-rose-400 cursor-pointer"
                    />
                    <input
                      id="forge-attack-input"
                      type="number"
                      min={0}
                      max={1000}
                      value={attack}
                      onChange={(e) => setAttack(Number(e.target.value))}
                      className="w-[76px] shrink-0 fantasy-inset rounded-lg px-2.5 py-2 text-sm font-mono-nums text-[#f3ead8] focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                  </div>
                </div>
                <div>
                  {labelRow('health', 'HEALTH (1–1000)', 'text-emerald-300')}
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={1}
                      max={1000}
                      step={5}
                      value={Number.isFinite(health) ? health : 1}
                      onChange={(e) => setHealth(Number(e.target.value))}
                      aria-label="Health slider"
                      className="flex-1 min-w-0 accent-emerald-400 cursor-pointer"
                    />
                    <input
                      id="forge-health-input"
                      type="number"
                      min={1}
                      max={1000}
                      value={health}
                      onChange={(e) => setHealth(Number(e.target.value))}
                      className="w-[76px] shrink-0 fantasy-inset rounded-lg px-2.5 py-2 text-sm font-mono-nums text-[#f3ead8] focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                  </div>
                </div>
              </div>

              {/* Rarity */}
              <div>
                {labelRow('rarity', 'RARITY TIER')}
                <div className="flex flex-wrap gap-2">
                  {FORGE_RARITIES.map((tier) => (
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

              {/* Effect */}
              <div>
                {labelRow('effectText', 'CARD EFFECT TEXT (SHOWN IN RARITY OVERLAY)')}
                <textarea
                  id="forge-effect-input"
                  rows={3}
                  maxLength={220}
                  value={effectText}
                  onChange={(e) => setEffectText(e.target.value)}
                  className={`${inputClass} resize-none`}
                />
              </div>

              {/* Artwork prompt + paint */}
              <div>
                {labelRow('artPrompt', 'ARTWORK PROMPT (GEMINI IMAGE)')}
                <textarea
                  id="forge-art-prompt-input"
                  rows={2}
                  maxLength={400}
                  value={artPrompt}
                  onChange={(e) => setArtPrompt(e.target.value)}
                  placeholder="Describe the creature/hero painting..."
                  className={`${inputClass} resize-none`}
                />
                <div className="mt-2.5 flex justify-end">
                  <button
                    type="button"
                    disabled={busyAny}
                    onClick={() => void handleGenerateArtwork()}
                    className="btn-bronze-purple px-4 py-2 rounded-lg flex items-center justify-center gap-2 text-xs font-display font-bold tracking-wider cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {busy === 'artwork' ? (
                      <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-amber-300" />
                    )}
                    {busy === 'artwork' ? 'Painting…' : 'Generate Artwork'}
                  </button>
                </div>
              </div>

              {/* Preset / Upload */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div>
                  <span className="block text-xs font-display font-bold text-amber-200 mb-1.5">
                    ARTWORK PRESET
                  </span>
                  <select
                    id="forge-art-select"
                    value={artKey}
                    onChange={(e) => {
                      setCustomArtUrl('');
                      setArtKey(e.target.value as ArtPresetKey);
                    }}
                    className={inputClass}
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
                    <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
                  </label>
                </div>
              </div>

              {/* Battle Mode cards do not use power-up socket circles (duel-only). */}
              <p className="text-[11px] text-[#b4a68f] italic">
                Battle Mode cards use element-based on-summon effects and basic strikes — power-up socket circles are a Duel Mode feature, so they are not part of this forge.
              </p>

              {/* Actions */}
              <div className="pt-2 space-y-3">
                <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 sm:justify-between">
                  <button
                    type="button"
                    disabled={busyAny}
                    onClick={handleSaveToLibrary}
                    className="btn-bronze-gold px-5 py-2.5 rounded-lg flex items-center justify-center gap-2 font-display text-xs sm:text-sm font-bold tracking-wider cursor-pointer disabled:opacity-50"
                  >
                    <Layers className="w-4 h-4" />
                    Save to Library
                  </button>
                  <button
                    type="button"
                    disabled={busyAny || addedToDeck}
                    onClick={handleAddToBattleDeck}
                    className="btn-bronze-purple px-5 py-2.5 rounded-lg flex items-center justify-center gap-2 font-display text-xs sm:text-sm font-bold tracking-wider cursor-pointer disabled:opacity-50"
                  >
                    <Swords className="w-4 h-4 text-amber-300" />
                    {addedToDeck ? 'Added to Battle Deck' : 'Add to Battle Deck'}
                  </button>
                  <button
                    type="button"
                    disabled={busyAny}
                    onClick={handleForgePreview}
                    className="btn-bronze-orange px-6 py-2.5 rounded-lg flex items-center justify-center gap-2 font-display text-sm sm:text-base font-bold tracking-wider text-white cursor-pointer disabled:opacity-50"
                  >
                    <Hammer className="w-5 h-5" />
                    Forge Card
                  </button>
                </div>
                <p className="text-[11px] text-[#b4a68f]">
                  Equipped battle deck:{' '}
                  <span className="text-sky-200 font-semibold">
                    {equippedBattleDeckName ?? 'NO DECK EQUIPPED'} · {equippedBattleDeckCount}/{MAX_BATTLE_DECK_SIZE} cards
                  </span>{' '}
                  (max {MAX_BATTLE_DECK_COPIES} copies per card). Forge Card runs the Gemini AI analysis first; saving happens on the next screen.
                </p>
              </div>
            </div>

            {/* Live Preview */}
            <div className="lg:col-span-5 fantasy-panel rounded-xl p-6 flex flex-col items-center">
              <h2 className="font-display text-sm font-bold tracking-widest text-amber-200 mb-4">
                LIVE CARD PREVIEW
              </h2>
              <GameCard card={previewCard} cachedArtMap={cachedArtMap} socketLayout="none" />
            </div>
          </div>
        ) : (
          /* ---------- CARD COMPLETE ---------- */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
            {/* Left: completed forge summary with checks (mockup screen 3) */}
            <div className="lg:col-span-7 fantasy-panel rounded-xl p-4 sm:p-6 space-y-4">
              <h2 className="font-display text-base sm:text-lg font-bold tracking-widest text-center text-[#f3cf88] flex items-center justify-center gap-2">
                <Hammer className="w-5 h-5 text-amber-300 shrink-0" />
                BATTLE CARD FORGE - CARD COMPLETE
              </h2>

              {[
                { label: 'CARD NAME', value: completeCard.name },
                { label: 'ELEMENT / TYPE', value: completeCard.element },
                { label: 'POWER (0-100)', value: String(completeCard.power) },
                { label: 'ATTACK (0-1000)', value: String(completeCard.attack) },
                { label: 'HEALTH (0-1000)', value: String(completeCard.health) },
              ].map((row) => (
                <div key={row.label}>
                  <span className="block text-[11px] font-display font-bold tracking-wider text-[#b5a58d] mb-1.5">
                    {row.label}
                  </span>
                  <div className="fantasy-inset rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-sm font-mono-nums text-[#f3ead8] truncate">{row.value}</span>
                    <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                  </div>
                </div>
              ))}

              <div>
                <span className="block text-[11px] font-display font-bold tracking-wider text-[#b5a58d] mb-1.5">
                  RARITY
                </span>
                <div className="flex flex-wrap gap-2">
                  {FORGE_RARITIES.map((tier) => {
                    const selected = completeCard.rarity === tier;
                    return (
                      <span
                        key={tier}
                        className={`px-3.5 py-1.5 rounded-md text-xs font-display font-bold tracking-wider inline-flex items-center gap-1.5 ${
                          selected
                            ? 'btn-bronze-gold text-amber-100 ring-2 ring-amber-300'
                            : 'btn-bronze-stone text-[#6e6252] opacity-60'
                        }`}
                      >
                        {tier}
                        {selected && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="block text-[11px] font-display font-bold tracking-wider text-[#b5a58d] mb-1.5">
                  CARD EFFECT
                </span>
                <div className="fantasy-inset rounded-lg px-3.5 py-2.5 flex items-start justify-between gap-2">
                  <span className="text-xs text-[#f3ead8] leading-relaxed">{completeCard.effectText}</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                </div>
              </div>

              <div>
                <span className="block text-[11px] font-display font-bold tracking-wider text-[#b5a58d] mb-1.5">
                  AI ARTWORK PROMPT
                </span>
                <div className="fantasy-inset rounded-lg px-3.5 py-2.5 flex items-start justify-between gap-2">
                  <span className="text-xs text-[#cfc2ab] leading-relaxed truncate">
                    {artPrompt.trim() || 'Bundled preset artwork'}
                  </span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                </div>
              </div>


              <div className="space-y-1.5 text-xs pt-1">
                <div className="flex items-center gap-2 text-[#cfc2ab]">
                  {saved ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                  ) : (
                    <span className="w-4 h-4 shrink-0 rounded-full border border-amber-400/70" />
                  )}
                  <span>{saved ? 'Saved to Cards Library & Deck Pool' : 'Not saved yet'}</span>
                </div>
                <div className="flex items-center gap-2 text-[#cfc2ab]">
                  {addedToDeck ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                  ) : (
                    <span className="w-4 h-4 shrink-0 rounded-full border border-[#6e528c]" />
                  )}
                  <span>
                    {addedToDeck
                      ? `In equipped battle deck (${equippedBattleDeckName ?? 'equipped deck'})`
                      : 'Not in your battle deck yet'}
                  </span>
                </div>
              </div>
            </div>

            {/* Right: finished card + AI analysis panel (mockup screen 3) */}
            <div className="lg:col-span-5 space-y-5">
              <div className="fantasy-panel rounded-xl p-6 flex flex-col items-center">
                <GameCard card={completeCard} cachedArtMap={cachedArtMap} socketLayout="none" effectOpen />
              </div>

              <div className="fantasy-panel rounded-xl p-4 sm:p-5 space-y-4">
              <h3 className="font-display text-sm font-bold tracking-widest text-purple-200 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-purple-300" />
                AI ANALYSIS · GEMINI
              </h3>

              {analyzing ? (
                <div className="flex items-center gap-3 text-sm text-[#cfc2ab] py-6">
                  <Loader2 className="w-5 h-5 animate-spin text-purple-300" />
                  Gemini is analyzing synergy, balance and alternate artwork…
                </div>
              ) : analysis ? (
                <div className="space-y-4">
                  {analysis.summary && <p className="text-sm text-[#f3ead8] leading-relaxed">{analysis.summary}</p>}

                  {analysis.synergyTags.length > 0 && (
                    <div>
                      <div className="text-[11px] font-display font-bold tracking-widest text-amber-200 mb-2">
                        SYNERGY TAGS
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {analysis.synergyTags.map((tag) => (
                          <span
                            key={tag}
                            className="px-2.5 py-1 rounded-md bg-purple-950/70 border border-purple-400/60 text-purple-100 text-[10px] font-display font-bold tracking-wider"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {analysis.balanceNote && (
                    <div className="fantasy-inset rounded-lg p-3.5">
                      <div className="text-[11px] font-display font-bold tracking-widest text-amber-200 mb-1">
                        BALANCE NOTE
                      </div>
                      <p className="text-xs text-[#cfc2ab] leading-relaxed">{analysis.balanceNote}</p>
                    </div>
                  )}

                  {analysis.alternateArtPrompts.length > 0 && (
                    <div>
                      <div className="text-[11px] font-display font-bold tracking-widest text-amber-200 mb-2">
                        ALTERNATE ARTWORK SUGGESTIONS
                      </div>
                      <div className="space-y-2.5">
                        {analysis.alternateArtPrompts.map((prompt, idx) => (
                          <div
                            key={idx}
                            className="fantasy-inset rounded-lg p-3 flex flex-col sm:flex-row sm:items-center gap-2.5"
                          >
                            <p className="flex-1 text-xs text-[#cfc2ab] leading-relaxed">{prompt}</p>
                            <button
                              type="button"
                              disabled={busyAny}
                              onClick={() => void handlePaintAlternateArt(prompt, idx)}
                              className="btn-bronze-purple px-3.5 py-2 rounded-lg flex items-center justify-center gap-2 text-[11px] font-display font-bold tracking-wider cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                            >
                              {busy === `alt-${idx}` ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300" />
                              ) : (
                                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                              )}
                              {busy === `alt-${idx}` ? 'Painting…' : 'Paint This Art'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-[#b4a68f]">No analysis available for this card.</p>
              )}

              <div className="pt-2 flex flex-col gap-2.5 [&>button]:w-full">
                {!saved ? (
                  <>
                    <button
                      type="button"
                      disabled={busyAny}
                      onClick={handleForgeAndSave}
                      className="btn-bronze-orange px-6 py-3 rounded-lg flex items-center justify-center gap-2 font-display text-sm sm:text-base font-bold tracking-wider text-white cursor-pointer disabled:opacity-50"
                    >
                      <PlusCircle className="w-5 h-5" />
                      Forge &amp; Save to Collection
                    </button>
                    <button
                      type="button"
                      disabled={busyAny || addedToDeck}
                      onClick={handleForgeAndAddToDeck}
                      className="btn-bronze-purple px-5 py-3 rounded-lg flex items-center justify-center gap-2 font-display text-sm font-bold tracking-wider cursor-pointer disabled:opacity-50"
                    >
                      <Swords className="w-4 h-4 text-amber-300" />
                      Save &amp; Add to Battle Deck
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onGoToLibrary();
                      }}
                      className="btn-bronze-gold px-5 py-3 rounded-lg flex items-center gap-2 font-display text-sm font-bold tracking-wider cursor-pointer"
                    >
                      <Layers className="w-4 h-4" />
                      View Cards Library
                    </button>
                    {!addedToDeck && (
                      <button
                        type="button"
                        disabled={busyAny}
                        onClick={handleForgeAndAddToDeck}
                        className="btn-bronze-purple px-5 py-3 rounded-lg flex items-center justify-center gap-2 font-display text-sm font-bold tracking-wider cursor-pointer disabled:opacity-50"
                      >
                        <Swords className="w-4 h-4 text-amber-300" />
                        Add to Battle Deck
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={handleForgeAnother}
                  className="btn-bronze-stone px-5 py-3 rounded-lg flex items-center justify-center gap-2 font-display text-sm font-bold tracking-wider cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4 text-amber-300" />
                  Forge Another Card
                </button>
                <button
                  type="button"
                  onClick={handleBackToForge}
                  className="btn-bronze-stone px-5 py-3 rounded-lg flex items-center justify-center gap-2 font-display text-sm font-bold tracking-wider cursor-pointer"
                >
                  Back to Forge
                </button>
              </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
