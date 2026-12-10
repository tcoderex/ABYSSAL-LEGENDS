import React from 'react';
import type { ArtPresetKey } from '../types/game';
import { BUNDLED_CARD_ART } from '../data/artRegistry';

interface FantasyArtProps {
  artKey: ArtPresetKey;
  customArtUrl?: string;
  cachedArtMap?: Record<string, string>;
  alt: string;
  className?: string;
}

export const ART_PRESET_OPTIONS: { key: ArtPresetKey; label: string }[] = [
  { key: 'shadow-fiend', label: 'Shadow Fiend (Crystal Dragon)' },
  { key: 'abyssal-titan', label: 'Abyssal Titan (Horned Demon)' },
  { key: 'ember-drake', label: 'Inferno Drake (Magma Wyrm)' },
  { key: 'solar-valkyrie', label: 'Crystal Guardian (Valkyrie)' },
  { key: 'venom-hydra', label: 'Venom Hydra (AI Portrait)' },
  { key: 'storm-archon', label: 'Storm Archon (AI Portrait)' },
  { key: 'void-reaper', label: 'Void Reaper (AI Portrait)' },
  { key: 'iron-colossus', label: 'Iron Colossus (AI Portrait)' },
  { key: 'frost-wraith', label: 'Frost Wraith (AI Portrait)' },
  { key: 'blood-knight', label: 'Blood Knight (AI Portrait)' },
  { key: 'oracle-wyrm', label: 'Oracle Wyrm (AI Portrait)' },
  { key: 'abyssal-oracle', label: 'Abyssal Oracle (AI Portrait)' },
];

const FALLBACK_PAINTED_VARIANT: Record<
  ArtPresetKey,
  { src: string; filter?: string }
> = {
  'shadow-fiend': { src: BUNDLED_CARD_ART['shadow-fiend']! },
  'abyssal-titan': { src: BUNDLED_CARD_ART['abyssal-titan']! },
  'ember-drake': { src: BUNDLED_CARD_ART['ember-drake']! },
  'solar-valkyrie': { src: BUNDLED_CARD_ART['solar-valkyrie']! },
  'venom-hydra': {
    src: BUNDLED_CARD_ART['ember-drake']!,
    filter: 'hue-rotate(105deg) saturate(1.25) contrast(1.06)',
  },
  'storm-archon': {
    src: BUNDLED_CARD_ART['solar-valkyrie']!,
    filter: 'hue-rotate(175deg) saturate(1.18) contrast(1.08)',
  },
  'void-reaper': {
    src: BUNDLED_CARD_ART['abyssal-titan']!,
    filter: 'hue-rotate(95deg) saturate(1.3) brightness(0.92)',
  },
  'iron-colossus': {
    src: BUNDLED_CARD_ART['abyssal-titan']!,
    filter: 'sepia(0.45) contrast(1.12) brightness(0.95)',
  },
  'frost-wraith': {
    src: BUNDLED_CARD_ART['shadow-fiend']!,
    filter: 'hue-rotate(18deg) saturate(1.25) brightness(1.05)',
  },
  'blood-knight': {
    src: BUNDLED_CARD_ART['solar-valkyrie']!,
    filter: 'hue-rotate(-45deg) saturate(1.35) contrast(1.1) brightness(0.9)',
  },
  'oracle-wyrm': {
    src: BUNDLED_CARD_ART['ember-drake']!,
    filter: 'hue-rotate(155deg) saturate(1.2) brightness(1.02)',
  },
  'abyssal-oracle': {
    src: BUNDLED_CARD_ART['solar-valkyrie']!,
    filter: 'hue-rotate(118deg) saturate(1.15) brightness(0.95) contrast(1.08)',
  },
};

export const FantasyArt: React.FC<FantasyArtProps> = ({
  artKey,
  customArtUrl,
  cachedArtMap,
  alt,
  className = '',
}) => {
  const cachedOrCustom = customArtUrl || cachedArtMap?.[artKey];
  if (cachedOrCustom) {
    return (
      <img
        src={cachedOrCustom}
        alt={alt}
        referrerPolicy="no-referrer"
        className={`w-full h-full object-cover select-none ${className}`}
      />
    );
  }

  const variant = FALLBACK_PAINTED_VARIANT[artKey] || FALLBACK_PAINTED_VARIANT['shadow-fiend'];
  return (
    <img
      src={variant.src}
      alt={alt}
      referrerPolicy="no-referrer"
      style={variant.filter ? { filter: variant.filter } : undefined}
      className={`w-full h-full object-cover select-none ${className}`}
    />
  );
};
