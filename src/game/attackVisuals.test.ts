import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ATTACK_ART_OPTIONS,
  attackArtSpec,
  cardAttackVisualSpec,
  computePreviewHitDamage,
  resolveBattleModeActionVisual,
} from './attackVisuals';
import { SEED_CARDS } from '../data/seedCards';

test('ATTACK_ART_OPTIONS collects both elemental beams and socket skill attack arts', () => {
  const ids = new Set(ATTACK_ART_OPTIONS.map((o) => o.id));
  assert.ok(ATTACK_ART_OPTIONS.length >= 16);
  assert.ok(ids.has('element'));
  assert.ok(ids.has('frost-beam'));
  assert.ok(ids.has('shadow-beam'));
  assert.ok(ids.has('storm-lightning'));
  assert.ok(ids.has('void-rift'));
  assert.ok(ids.has('crimson-slash'));
  assert.ok(ids.has('skull-curse'));
  assert.ok(ids.has('blood-pact'));
});

test('attackArtSpec follows card element when artId is element or omitted', () => {
  const frostSpec = attackArtSpec('element', 'FROST');
  assert.equal(frostSpec.beamColor, '#7dd3fc');
  assert.equal(frostSpec.beamSecondary, '#ffffff');
  assert.equal(frostSpec.vfxType, 'dark');

  const lightningSpec = attackArtSpec(undefined, 'LIGHTNING');
  assert.equal(lightningSpec.beamColor, '#38bdf8');
  assert.equal(lightningSpec.vfxType, 'lightning');
});

test('cardAttackVisualSpec prefers per-mode art, then card attackArt, then element', () => {
  const frostWraith = SEED_CARDS.find((c) => c.id === 'card-frost-wraith')!;
  const customCard = {
    ...frostWraith,
    attackMode: 'curse' as const,
    attackArt: 'crimson-slash' as const,
    attackArtByMode: {
      curse: 'void-rift' as const,
    },
  };

  const curseSpec = cardAttackVisualSpec(customCard);
  assert.equal(curseSpec.id, 'void-rift');
  assert.equal(curseSpec.vfxType, 'void');

  const strikeSpec = cardAttackVisualSpec(customCard, 'strike');
  assert.equal(strikeSpec.id, 'crimson-slash');
  assert.equal(strikeSpec.vfxType, 'slash');
  assert.equal(strikeSpec.isCrit, true);
});

test('resolveBattleModeActionVisual produces distinct visuals per wheel mode and aligns with Effect Triggers', () => {
  const shadowFiend = {
    ...SEED_CARDS[0],
    effectArtByMode: {
      strike: 'ember-strike' as const,
      heal: 'life-fountain' as const,
      shield: 'aegis-dome' as const,
      lightning: 'storm-bolt' as const,
      curse: 'hex-bloom' as const,
    },
  };

  const strikeSpec = resolveBattleModeActionVisual(shadowFiend, 'strike');
  const healSpec = resolveBattleModeActionVisual(shadowFiend, 'heal');
  const shieldSpec = resolveBattleModeActionVisual(shadowFiend, 'shield');
  const lightningSpec = resolveBattleModeActionVisual(shadowFiend, 'lightning');
  const curseSpec = resolveBattleModeActionVisual(shadowFiend, 'curse');

  assert.equal(strikeSpec.id, 'flame-slash');
  assert.equal(healSpec.label, 'LIFE FOUNTAIN');
  assert.equal(healSpec.beamColor, '#38bdf8');
  assert.equal(shieldSpec.label, 'AEGIS DOME');
  assert.equal(shieldSpec.beamColor, '#60a5fa');
  assert.equal(lightningSpec.label, 'STORM BOLT');
  assert.equal(lightningSpec.isCrit, true);
  assert.equal(curseSpec.label, 'HEX BLOOM');
  assert.equal(curseSpec.spawnSkulls, true);
  assert.notEqual(strikeSpec.beamColor, healSpec.beamColor);
  assert.notEqual(healSpec.beamColor, curseSpec.beamColor);
});

test('computePreviewHitDamage calculates bounded tactical preview damage', () => {
  const shadowFiend = SEED_CARDS[0];
  const abyssalTitan = SEED_CARDS[1];
  const normal = computePreviewHitDamage(shadowFiend, abyssalTitan, false);
  const crit = computePreviewHitDamage(shadowFiend, abyssalTitan, true);
  assert.ok(normal >= 45 && normal <= 520);
  assert.ok(crit > normal);
});
