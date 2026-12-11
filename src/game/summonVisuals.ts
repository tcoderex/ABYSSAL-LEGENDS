import type { CardData, SummonArtId } from '../types/game';
import { getElementBeamColors } from './battleGridLogic';

/**
 * One summoning art: the colours of the portal ring, the rising beams and the sparks
 * that play when a card is summoned onto the battlefield.
 */
export interface SummonArtOption {
  id: SummonArtId;
  label: string;
  /** Beam colour. */
  color: string;
  /** Inner ring and spark colour. */
  secondary: string;
  /** Thumbnail gradient drawn on the swatch. */
  gradient: string;
}

/** Every summoning art of the game, collected from the battlefield summon portals. */
export const SUMMON_ART_OPTIONS: SummonArtOption[] = [
  {
    id: 'element',
    label: 'ELEMENTAL (CARD)',
    color: '#a855f7',
    secondary: '#f3e8ff',
    gradient:
      'conic-gradient(from 200deg, #f97316, #eab308, #38bdf8, #22c55e, #a855f7, #f97316)',
  },
  {
    id: 'soul-rift',
    label: 'SOUL RIFT',
    color: '#a855f7',
    secondary: '#f3e8ff',
    gradient:
      'radial-gradient(circle at 50% 50%, #f3e8ff 0%, #a855f7 40%, #3b0764 78%, #12061f 100%)',
  },
  {
    id: 'azure-ascent',
    label: 'AZURE ASCENT',
    color: '#38bdf8',
    secondary: '#ffffff',
    gradient:
      'radial-gradient(circle at 50% 52%, #ffffff 0%, #38bdf8 42%, #075985 80%, #051c2c 100%)',
  },
  {
    id: 'emerald-veil',
    label: 'EMERALD VEIL',
    color: '#22c55e',
    secondary: '#67e8f9',
    gradient:
      'radial-gradient(circle at 50% 50%, #ecfeff 0%, #22c55e 42%, #14532d 80%, #06180f 100%)',
  },
  {
    id: 'crimson-forge',
    label: 'CRIMSON FORGE',
    color: '#f97316',
    secondary: '#fde047',
    gradient:
      'radial-gradient(circle at 50% 50%, #fff7ed 0%, #f97316 40%, #7c2d12 80%, #1a0a05 100%)',
  },
  {
    id: 'golden-halo',
    label: 'GOLDEN HALO',
    color: '#eab308',
    secondary: '#fef9c3',
    gradient:
      'radial-gradient(circle at 50% 50%, #fefce8 0%, #eab308 40%, #854d0e 80%, #1c1405 100%)',
  },
  {
    id: 'frost-gate',
    label: 'FROST GATE',
    color: '#7dd3fc',
    secondary: '#ffffff',
    gradient:
      'radial-gradient(circle at 50% 50%, #ffffff 0%, #7dd3fc 44%, #0e7490 80%, #062733 100%)',
  },
  {
    id: 'void-storm',
    label: 'VOID STORM',
    color: '#8b5cf6',
    secondary: '#e9d5ff',
    gradient:
      'radial-gradient(circle at 50% 50%, #f5f3ff 0%, #8b5cf6 38%, #1e1b4b 76%, #07060f 100%)',
  },
];

/**
 * Colours the summon effect uses: the card's own element unless the forge saved
 * a named summoning art on the card.
 */
export function summonArtColors(
  artId: CardData['summonArt'],
  element: CardData['element']
): { color: string; secondary: string } {
  if (!artId || artId === 'element') return getElementBeamColors(element);
  const art = SUMMON_ART_OPTIONS.find((option) => option.id === artId);
  return art
    ? { color: art.color, secondary: art.secondary }
    : getElementBeamColors(element);
}

/** Colours shown on a gallery swatch: ELEMENTAL follows the selected card's element. */
export function summonArtSwatchColors(
  artId: SummonArtId,
  element: CardData['element']
): { color: string; secondary: string } {
  return summonArtColors(artId, element);
}
