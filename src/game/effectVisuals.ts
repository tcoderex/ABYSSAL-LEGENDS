import type { CardData, EffectArtByMode, EffectModeId, VisualArtId } from '../types/game';

/** Aura painted over a card that wears one of the visual artworks. */
export interface VisualArtAura {
  /** The exact artwork gradient selected in Cards Libraries → Effect Triggers. */
  art: string;
  /** Colour of the outer ring around the card. */
  ring: string;
  /** Outer glow, as a box-shadow shorthand. */
  glow: string;
  /** Screen-blended wash painted inside the card frame. */
  wash: string;
}

/** One swatch in Effect Triggers step 3: its thumbnail gradient plus the aura it paints. */
export interface VisualArtOption {
  id: VisualArtId;
  label: string;
  /** Thumbnail gradient drawn on the swatch button. */
  gradient: string;
  /**
   * Aura painted over the card preview — absent for the bare "none" swatch.
   * `art` is filled from this option's own gradient when the aura is read.
   */
  aura?: Omit<VisualArtAura, 'art'>;
}

/** The five effect modes, in scroll-wheel order. */
export const EFFECT_MODE_IDS: EffectModeId[] = ['strike', 'heal', 'shield', 'lightning', 'curse'];

export const NO_VISUAL_ART: VisualArtOption = {
  id: 'none',
  label: 'NO VISUAL ARTWORK',
  gradient: 'linear-gradient(160deg, #17130f 0%, #0d0b09 100%)',
};

/** Step 3 — every effect mode brings its own artwork set to the forge. */
export const VISUAL_ART_OPTIONS_BY_MODE: Record<EffectModeId, VisualArtOption[]> = {
  strike: [
    NO_VISUAL_ART,
    {
      id: 'ember-strike',
      label: 'EMBER SLASH',
      gradient:
        'radial-gradient(circle at 50% 76%, rgba(255,244,214,0.95) 0%, rgba(255,244,214,0) 36%),' +
        ' linear-gradient(152deg, #ffd8a8 0%, #f0663a 36%, #8a1c12 70%, #2b0d0a 100%)',
      aura: {
        ring: 'rgba(251,113,133,0.9)',
        glow: '0 0 26px rgba(251,113,133,0.95), 0 0 66px rgba(244,63,94,0.55)',
        wash:
          'radial-gradient(ellipse at 50% 116%, rgba(251,113,133,0.62) 0%, rgba(244,63,94,0.24) 46%, rgba(244,63,94,0) 74%)',
      },
    },
  ],
  heal: [
    NO_VISUAL_ART,
    {
      id: 'life-fountain',
      label: 'LIFE FOUNTAIN',
      gradient:
        'radial-gradient(circle at 50% 78%, rgba(224,247,255,0.92) 0%, rgba(224,247,255,0) 36%),' +
        ' radial-gradient(ellipse at 50% 16%, #e0f7ff 0%, #7dd3fc 20%, #0ea5e9 50%, #075985 76%, #0c1e33 100%)',
      aura: {
        ring: 'rgba(125,211,252,0.85)',
        glow: '0 0 26px rgba(56,189,248,0.95), 0 0 66px rgba(14,165,233,0.55)',
        wash:
          'radial-gradient(ellipse at 50% 116%, rgba(34,211,238,0.62) 0%, rgba(56,189,248,0.24) 46%, rgba(56,189,248,0) 74%)',
      },
    },
  ],
  shield: [
    NO_VISUAL_ART,
    {
      id: 'aegis-dome',
      label: 'AEGIS DOME',
      gradient:
        'radial-gradient(ellipse at 50% 106%, rgba(255,255,255,0.95) 0%, rgba(186,230,253,0.8) 32%, rgba(56,189,248,0.32) 62%, rgba(12,30,51,0) 86%),' +
        ' linear-gradient(180deg, #0b1b2b 0%, #0e7490 62%, #e0f2fe 100%)',
      aura: {
        ring: 'rgba(186,230,253,0.9)',
        glow: '0 0 26px rgba(125,211,252,0.95), 0 0 66px rgba(56,189,248,0.5)',
        wash:
          'radial-gradient(ellipse at 50% 118%, rgba(224,242,254,0.7) 0%, rgba(125,211,252,0.3) 44%, rgba(125,211,252,0) 78%)',
      },
    },
  ],
  lightning: [
    NO_VISUAL_ART,
    {
      id: 'storm-bolt',
      label: 'STORM BOLT',
      gradient:
        'radial-gradient(circle at 50% 22%, #fffbe6 0%, #fde047 26%, #a855f7 64%, #2e1065 100%)',
      aura: {
        ring: 'rgba(253,224,71,0.9)',
        glow: '0 0 26px rgba(253,224,71,0.95), 0 0 66px rgba(168,85,247,0.55)',
        wash:
          'radial-gradient(ellipse at 50% 112%, rgba(253,224,71,0.6) 0%, rgba(168,85,247,0.28) 48%, rgba(168,85,247,0) 76%)',
      },
    },
  ],
  curse: [
    NO_VISUAL_ART,
    {
      id: 'hex-bloom',
      label: 'HEX BLOOM',
      gradient:
        'radial-gradient(circle at 50% 80%, rgba(187,247,208,0.9) 0%, rgba(187,247,208,0) 36%),' +
        ' radial-gradient(ellipse at 50% 16%, #d8b4fe 0%, #a855f7 34%, #581c87 70%, #1b0b28 100%)',
      aura: {
        ring: 'rgba(192,132,252,0.9)',
        glow: '0 0 26px rgba(168,85,247,0.95), 0 0 66px rgba(134,239,172,0.45)',
        wash:
          'radial-gradient(ellipse at 50% 116%, rgba(168,85,247,0.6) 0%, rgba(134,239,172,0.26) 46%, rgba(134,239,172,0) 76%)',
      },
    },
  ],
};

/** Swatches offered in step 3 — the set depends on the mode picked in step 2. */
export function visualArtOptionsFor(mode: EffectModeId | null): VisualArtOption[] {
  return mode ? VISUAL_ART_OPTIONS_BY_MODE[mode] : [];
}

/** A stored or freshly picked artwork only counts if the current mode owns it. */
export function isVisualArtForMode(mode: EffectModeId | null, art: VisualArtId): boolean {
  if (art === 'none') return true;
  return visualArtOptionsFor(mode).some((option) => option.id === art);
}

/** Keep only artwork entries whose own mode really owns them (old or hand-edited saves). */
export function sanitizeArtByMode(raw: EffectArtByMode | undefined): EffectArtByMode {
  const clean: EffectArtByMode = {};
  if (!raw) return clean;
  for (const mode of EFFECT_MODE_IDS) {
    const art = raw[mode];
    if (art && isVisualArtForMode(mode, art)) clean[mode] = art;
  }
  return clean;
}

/**
 * Aura the card should wear for one effect mode.
 * The card only shows art the player saved with APPLY EFFECT TO CARD, so a bare
 * card stays bare until the forge writes a recipe or a per-mode artwork onto it.
 */
export function effectAuraForMode(
  card: Pick<CardData, 'effectArtByMode' | 'effectTrigger'> | null | undefined,
  mode: EffectModeId | null
): VisualArtAura | null {
  if (!card || !mode) return null;
  // A legacy/attack-mode save may explicitly contain `none` for this mode.
  // Do not let that erase a real artwork configured in Effect Triggers.
  const saved = card.effectArtByMode?.[mode];
  const applied = card.effectTrigger?.mode === mode ? card.effectTrigger.visualArt : undefined;
  const art = saved && saved !== 'none' ? saved : applied ?? saved;
  if (!art || art === 'none') return null;
  if (!isVisualArtForMode(mode, art)) return null;
  const option = visualArtOptionsFor(mode).find((candidate) => candidate.id === art);
  if (!option?.aura) return null;
  return { ...option.aura, art: option.gradient };
}

/** Duration for an effect mode; `null` means its field visual never expires. */
export function effectDurationForMode(
  card: Pick<CardData, 'effectDurationByMode' | 'effectTrigger'> | null | undefined,
  mode: EffectModeId | null
): number | null {
  if (!card || !mode) return null;
  const savedDuration = card.effectDurationByMode?.[mode];
  if (savedDuration !== undefined) return savedDuration;
  return card.effectTrigger?.mode === mode ? card.effectTrigger.durationMs : null;
}
