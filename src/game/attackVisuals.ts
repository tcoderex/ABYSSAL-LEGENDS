import type { AttackArtId, CardData, EffectModeId, SkillVfxType } from '../types/game';
import { POWER_SOCKETS } from '../data/powerSockets';
import { clampNumber, getElementalMultiplier } from './cardLogic';

export interface AttackArtOption {
  id: AttackArtId;
  label: string;
  subtitle: string;
  category: 'elemental' | 'skill';
  beamColor: string;
  beamSecondary: string;
  vfxType: SkillVfxType;
  spawnSkulls?: boolean;
  isCrit?: boolean;
  /** Background gradient for swatch card */
  gradient: string;
}

export interface ResolvedAttackVisual {
  id: AttackArtId;
  label: string;
  beamColor: string;
  beamSecondary: string;
  vfxType: SkillVfxType;
  spawnSkulls: boolean;
  isCrit: boolean;
}

export function getElementDefaultAttackStyle(element: CardData['element']): {
  beamColor: string;
  beamSecondary: string;
  vfxType: SkillVfxType;
  spawnSkulls: boolean;
} {
  switch (element) {
    case 'FIRE':
      return { beamColor: '#f97316', beamSecondary: '#fde047', vfxType: 'flame', spawnSkulls: false };
    case 'LIGHT':
      return { beamColor: '#eab308', beamSecondary: '#fef9c3', vfxType: 'shield', spawnSkulls: false };
    case 'LIGHTNING':
      return { beamColor: '#38bdf8', beamSecondary: '#e0f2fe', vfxType: 'lightning', spawnSkulls: false };
    case 'POISON / DARK':
      return { beamColor: '#22c55e', beamSecondary: '#c084fc', vfxType: 'poison', spawnSkulls: true };
    case 'FROST':
      return { beamColor: '#7dd3fc', beamSecondary: '#ffffff', vfxType: 'dark', spawnSkulls: false };
    case 'EARTH':
      return { beamColor: '#d97706', beamSecondary: '#fde68a', vfxType: 'shield', spawnSkulls: false };
    case 'DARK':
    default:
      return { beamColor: '#a855f7', beamSecondary: '#f3e8ff', vfxType: 'dark', spawnSkulls: true };
  }
}

/**
 * Every attack beam, lightning bolt, slash, and curse VFX art in the game,
 * collected from elemental battle strikes and power-socket abilities.
 */
export const ATTACK_ART_OPTIONS: AttackArtOption[] = [
  {
    id: 'element',
    label: 'CARD ELEMENT',
    subtitle: "Follows the attacking card's own element",
    category: 'elemental',
    beamColor: '#a855f7',
    beamSecondary: '#f3e8ff',
    vfxType: 'dark',
    gradient:
      'conic-gradient(from 210deg, #7dd3fc, #a855f7, #f97316, #eab308, #22c55e, #7dd3fc)',
  },
  {
    id: 'frost-beam',
    label: 'FROST ARC BEAM',
    subtitle: 'Glacial cyan arc & frost particles',
    category: 'elemental',
    beamColor: '#7dd3fc',
    beamSecondary: '#ffffff',
    vfxType: 'dark',
    gradient: 'linear-gradient(145deg, #071b2e 0%, #0e4a6f 55%, #061320 100%)',
  },
  {
    id: 'shadow-beam',
    label: 'SHADOW VOID BEAM',
    subtitle: 'Violet dark-energy arc & rising skulls',
    category: 'elemental',
    beamColor: '#a855f7',
    beamSecondary: '#f3e8ff',
    vfxType: 'dark',
    spawnSkulls: true,
    gradient: 'linear-gradient(145deg, #160928 0%, #4c1d95 55%, #0c0615 100%)',
  },
  {
    id: 'flame-beam',
    label: 'FLAME SURGE BEAM',
    subtitle: 'Molten fire orb & ember trail',
    category: 'elemental',
    beamColor: '#f97316',
    beamSecondary: '#fde047',
    vfxType: 'flame',
    gradient: 'linear-gradient(145deg, #270b06 0%, #9a3412 55%, #120604 100%)',
  },
  {
    id: 'storm-lightning',
    label: 'STORM LIGHTNING',
    subtitle: 'Jagged azure electric bolt & fork',
    category: 'elemental',
    beamColor: '#38bdf8',
    beamSecondary: '#e0f2fe',
    vfxType: 'lightning',
    gradient: 'linear-gradient(145deg, #061829 0%, #0369a1 55%, #040d18 100%)',
  },
  {
    id: 'solar-beam',
    label: 'SOLAR RADIANCE',
    subtitle: 'Golden beam & radiant ward ring',
    category: 'elemental',
    beamColor: '#eab308',
    beamSecondary: '#fef9c3',
    vfxType: 'shield',
    gradient: 'linear-gradient(145deg, #241905 0%, #854d0e 55%, #120c03 100%)',
  },
  {
    id: 'venom-beam',
    label: 'VENOM TOXIN BEAM',
    subtitle: 'Emerald-violet acid arc & wisps',
    category: 'elemental',
    beamColor: '#22c55e',
    beamSecondary: '#c084fc',
    vfxType: 'poison',
    spawnSkulls: true,
    gradient: 'linear-gradient(145deg, #072112 0%, #166534 55%, #0c120d 100%)',
  },
  {
    id: 'earth-beam',
    label: 'EARTH BASTION',
    subtitle: 'Amber stone beam & impact pulse',
    category: 'elemental',
    beamColor: '#d97706',
    beamSecondary: '#fde68a',
    vfxType: 'shield',
    gradient: 'linear-gradient(145deg, #241406 0%, #92400e 55%, #120a04 100%)',
  },
  {
    id: 'void-rift',
    label: POWER_SOCKETS.drain.name.toUpperCase(),
    subtitle: 'Swirling 4-arm necro portal & void arc',
    category: 'skill',
    beamColor: POWER_SOCKETS.drain.beamColor,
    beamSecondary: POWER_SOCKETS.drain.beamSecondary,
    vfxType: POWER_SOCKETS.drain.vfxType,
    gradient: 'linear-gradient(145deg, #1b0830 0%, #6b21a8 55%, #090412 100%)',
  },
  {
    id: 'crimson-slash',
    label: "EXECUTIONER'S REND",
    subtitle: 'Crimson arc & dual crescent slashes',
    category: 'skill',
    beamColor: POWER_SOCKETS.crit.beamColor,
    beamSecondary: POWER_SOCKETS.crit.beamSecondary,
    vfxType: POWER_SOCKETS.crit.vfxType,
    isCrit: true,
    gradient: 'linear-gradient(145deg, #2b0709 0%, #991b1b 55%, #120405 100%)',
  },
  {
    id: 'skull-curse',
    label: POWER_SOCKETS.curse.name.toUpperCase(),
    subtitle: 'Violet hex arc & 3 rising skulls',
    category: 'skill',
    beamColor: POWER_SOCKETS.curse.beamColor,
    beamSecondary: POWER_SOCKETS.curse.beamSecondary,
    vfxType: POWER_SOCKETS.curse.vfxType,
    spawnSkulls: true,
    gradient: 'linear-gradient(145deg, #1f0a30 0%, #7e22ce 55%, #0d0514 100%)',
  },
  {
    id: 'blood-pact',
    label: POWER_SOCKETS.blood.name.toUpperCase(),
    subtitle: 'Crimson leech arc & dual slash burst',
    category: 'skill',
    beamColor: POWER_SOCKETS.blood.beamColor,
    beamSecondary: POWER_SOCKETS.blood.beamSecondary,
    vfxType: POWER_SOCKETS.blood.vfxType,
    gradient: 'linear-gradient(145deg, #2a060a 0%, #b91c1c 55%, #130305 100%)',
  },
  {
    id: 'storm-surge',
    label: POWER_SOCKETS.haste.name.toUpperCase(),
    subtitle: 'Gold-white jagged thunderbolt & fork',
    category: 'skill',
    beamColor: POWER_SOCKETS.haste.beamColor,
    beamSecondary: POWER_SOCKETS.haste.beamSecondary,
    vfxType: POWER_SOCKETS.haste.vfxType,
    gradient: 'linear-gradient(145deg, #251d05 0%, #a16207 55%, #120e03 100%)',
  },
  {
    id: 'flame-slash',
    label: POWER_SOCKETS.burn.name.toUpperCase(),
    subtitle: 'Blazing magma orb & ember shower',
    category: 'skill',
    beamColor: POWER_SOCKETS.burn.beamColor,
    beamSecondary: POWER_SOCKETS.burn.beamSecondary,
    vfxType: POWER_SOCKETS.burn.vfxType,
    gradient: 'linear-gradient(145deg, #2b0f04 0%, #c2410c 55%, #120602 100%)',
  },
  {
    id: 'aegis-ward',
    label: POWER_SOCKETS.armor.name.toUpperCase(),
    subtitle: 'Sapphire shield ring & radiant arc',
    category: 'skill',
    beamColor: POWER_SOCKETS.armor.beamColor,
    beamSecondary: POWER_SOCKETS.armor.beamSecondary,
    vfxType: POWER_SOCKETS.armor.vfxType,
    gradient: 'linear-gradient(145deg, #0b1b2d 0%, #1d4ed8 55%, #06101c 100%)',
  },
  {
    id: 'venom-fang',
    label: POWER_SOCKETS.poison.name.toUpperCase(),
    subtitle: 'Toxic emerald beam & spore sparks',
    category: 'skill',
    beamColor: POWER_SOCKETS.poison.beamColor,
    beamSecondary: POWER_SOCKETS.poison.beamSecondary,
    vfxType: POWER_SOCKETS.poison.vfxType,
    gradient: 'linear-gradient(145deg, #072112 0%, #15803d 55%, #05110a 100%)',
  },
  {
    id: 'titan-roar',
    label: POWER_SOCKETS.fury.name.toUpperCase(),
    subtitle: 'Fiery amber shock arc & slash',
    category: 'skill',
    beamColor: POWER_SOCKETS.fury.beamColor,
    beamSecondary: POWER_SOCKETS.fury.beamSecondary,
    vfxType: POWER_SOCKETS.fury.vfxType,
    gradient: 'linear-gradient(145deg, #291205 0%, #c2410c 55%, #130803 100%)',
  },
  {
    id: 'spike-carapace',
    label: POWER_SOCKETS.thorns.name.toUpperCase(),
    subtitle: 'Golden ward ring & piercing arc',
    category: 'skill',
    beamColor: POWER_SOCKETS.thorns.beamColor,
    beamSecondary: POWER_SOCKETS.thorns.beamSecondary,
    vfxType: POWER_SOCKETS.thorns.vfxType,
    gradient: 'linear-gradient(145deg, #241704 0%, #b45309 55%, #110a02 100%)',
  },
];

export function attackArtSpec(
  artId: AttackArtId | undefined,
  element: CardData['element']
): ResolvedAttackVisual {
  if (!artId || artId === 'element') {
    const def = getElementDefaultAttackStyle(element);
    return {
      id: 'element',
      label: `${element} ELEMENT`,
      beamColor: def.beamColor,
      beamSecondary: def.beamSecondary,
      vfxType: def.vfxType,
      spawnSkulls: def.spawnSkulls,
      isCrit: false,
    };
  }
  const found = ATTACK_ART_OPTIONS.find((opt) => opt.id === artId);
  if (!found) {
    const def = getElementDefaultAttackStyle(element);
    return {
      id: 'element',
      label: `${element} ELEMENT`,
      beamColor: def.beamColor,
      beamSecondary: def.beamSecondary,
      vfxType: def.vfxType,
      spawnSkulls: def.spawnSkulls,
      isCrit: false,
    };
  }
  return {
    id: found.id,
    label: found.label,
    beamColor: found.beamColor,
    beamSecondary: found.beamSecondary,
    vfxType: found.vfxType,
    spawnSkulls: Boolean(found.spawnSkulls),
    isCrit: Boolean(found.isCrit),
  };
}

export function cardAttackVisualSpec(
  card: Pick<CardData, 'element' | 'attackArt' | 'attackArtByMode' | 'attackMode'>,
  modeOverride?: EffectModeId | null
): ResolvedAttackVisual {
  const mode = modeOverride ?? card.attackMode;
  const artId = (mode && card.attackArtByMode?.[mode]) || card.attackArt || 'element';
  return attackArtSpec(artId, card.element);
}

/**
 * Resolves the combat beam/VFX visual when a field unit attacks or casts using a specific wheel mode.
 * Always prefers an explicit Attack Art saved for that mode; otherwise gives each effect mode
 * its own distinct visual (and aligns with the card's Effect Trigger art when configured).
 */
export function resolveBattleModeActionVisual(
  card: Pick<
    CardData,
    'element' | 'attackArt' | 'attackArtByMode' | 'attackMode' | 'effectArtByMode' | 'effectTrigger'
  >,
  modeOverride?: EffectModeId | null
): ResolvedAttackVisual {
  const mode = modeOverride ?? card.attackMode ?? card.effectTrigger?.mode ?? 'strike';
  const explicitForMode = card.attackArtByMode?.[mode];
  if (explicitForMode && explicitForMode !== 'element') {
    return attackArtSpec(explicitForMode, card.element);
  }

  const effectArt =
    card.effectArtByMode?.[mode] ??
    (card.effectTrigger?.mode === mode ? card.effectTrigger.visualArt : undefined);

  switch (mode) {
    case 'heal':
      return {
        id: 'element',
        label: effectArt === 'life-fountain' ? 'LIFE FOUNTAIN' : 'HEALING MODE',
        beamColor: '#38bdf8',
        beamSecondary: '#86efac',
        vfxType: 'shield',
        spawnSkulls: false,
        isCrit: false,
      };
    case 'shield':
      return {
        id: 'aegis-ward',
        label: effectArt === 'aegis-dome' ? 'AEGIS DOME' : 'SHIELD MODE',
        beamColor: '#60a5fa',
        beamSecondary: '#fef9c3',
        vfxType: 'shield',
        spawnSkulls: false,
        isCrit: false,
      };
    case 'lightning':
      return {
        id: 'storm-lightning',
        label: effectArt === 'storm-bolt' ? 'STORM BOLT' : 'CHAIN LIGHTNING',
        beamColor: '#facc15',
        beamSecondary: '#e0f2fe',
        vfxType: 'lightning',
        spawnSkulls: false,
        isCrit: true,
      };
    case 'curse':
      return {
        id: 'skull-curse',
        label: effectArt === 'hex-bloom' ? 'HEX BLOOM' : 'CURSE MODE',
        beamColor: '#c084fc',
        beamSecondary: '#f3e8ff',
        vfxType: 'skull',
        spawnSkulls: true,
        isCrit: false,
      };
    case 'strike':
    default: {
      if (!card.attackArt || card.attackArt === 'element') {
        if (effectArt === 'ember-strike') {
          return attackArtSpec('flame-slash', card.element);
        }
      }
      return cardAttackVisualSpec(card, 'strike');
    }
  }
}

export function computePreviewHitDamage(
  attacker: Pick<CardData, 'attack' | 'element'>,
  defender: Pick<CardData, 'element'>,
  isCrit = false
): number {
  const elemMult = getElementalMultiplier(attacker.element, defender.element);
  const base = clampNumber(Math.round(attacker.attack * 0.42 * elemMult), 45, 520);
  return isCrit ? clampNumber(Math.round(base * 1.45), 65, 680) : base;
}
