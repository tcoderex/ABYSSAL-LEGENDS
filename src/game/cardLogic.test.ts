import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  applyTurnStartStatusTicks,
  chooseEnemyAction,
  clampNumber,
  createCombatant,
  getExplainBannerText,
  resolveBasicStrike,
  resolveSocketAbility,
  sanitizeSettings,
  stepScrollWheelIndex,
  tickSocketCooldowns,
  toggleHeroInDeck,
  validateAndBuildCustomCard,
} from './cardLogic';
import { effectAuraForMode, effectDurationForMode } from './effectVisuals';
import { SUMMON_ART_OPTIONS, summonArtColors } from './summonVisuals';
import { SEED_CARDS } from '../data/seedCards';

test('clampNumber clamps out-of-range stats cleanly', () => {
  assert.equal(clampNumber(150, 0, 100), 100);
  assert.equal(clampNumber(-20, 0, 100), 0);
  assert.equal(clampNumber(842.6, 0, 1000), 843);
});

test('validateAndBuildCustomCard rejects invalid inputs and accepts valid custom cards', () => {
  const invalid = validateAndBuildCustomCard({
    name: 'A',
    element: 'DARK',
    power: 50,
    attack: 500,
    health: 500,
    rarity: 'RARE',
    effectText: 'Short',
    artKey: 'shadow-fiend',
    sockets: [],
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.length >= 2);

  const valid = validateAndBuildCustomCard({
    name: 'Obsidian Wyrm',
    element: 'FIRE',
    power: 120,
    attack: 950,
    health: 880,
    rarity: 'LEGENDARY',
    effectText: 'Unleashes magma surges that burn every armored foe.',
    artKey: 'ember-drake',
    sockets: ['burn', 'fury', 'crit', 'armor', 'haste'],
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.sanitized?.name, 'OBSIDIAN WYRM');
  assert.equal(valid.sanitized?.power, 100);
  assert.equal(valid.sanitized?.sockets.length, 5);
});

test('Flame Slash deals 150 + 25% ATK damage and applies 45 Burn for 2 turns', () => {
  const hero = createCombatant(SEED_CARDS[0]); // Shadow Fiend: ATK 720, sockets[0] = burn
  const enemy = createCombatant(SEED_CARDS[1]); // Abyssal Titan

  const res = resolveSocketAbility(hero, enemy, 0);
  assert.equal(res.abilityName, 'FLAME SLASH!');
  assert.equal(res.finalDamage, 330); // 150 + 0.25 * 720 = 330
  assert.equal(res.updatedDefender.statuses.burn, 45);
  assert.equal(res.updatedDefender.statuses.burnTurns, 2);
  assert.equal(res.updatedAttacker.socketCooldowns[0], 2);

  // Two turns of burn ticks (45 each) then expires
  const tick1 = applyTurnStartStatusTicks(res.updatedDefender);
  assert.equal(tick1.tickDamage, 45);
  assert.equal(tick1.updated.statuses.burnTurns, 1);
  const tick2 = applyTurnStartStatusTicks(tick1.updated);
  assert.equal(tick2.tickDamage, 45);
  assert.equal(tick2.updated.statuses.burnTurns, 0);
  assert.equal(tick2.updated.statuses.burn, 0);
});

test('Aegis Bastion grants 180 shield and reflects 30% of incoming damage', () => {
  const hero = createCombatant(SEED_CARDS[0]); // sockets[1] = armor
  const enemy = createCombatant(SEED_CARDS[1]);

  const bastion = resolveSocketAbility(hero, enemy, 1);
  assert.equal(bastion.updatedAttacker.statuses.armor, 180);
  assert.equal(bastion.updatedAttacker.statuses.reflectRatio, 0.3);

  const counter = resolveBasicStrike(bastion.updatedDefender, bastion.updatedAttacker);
  assert.ok(counter.reflectedDamage > 0);
  assert.ok(counter.updatedDefender.statuses.armor < 180);
  assert.ok(counter.updatedAttacker.currentHealth < bastion.updatedDefender.currentHealth);
});

test('Skull Curse reduces enemy ATK by 25% and steals 60 HP when cursed foe casts', () => {
  const hero = createCombatant(SEED_CARDS[0]);
  hero.currentHealth = 500;
  const enemy = createCombatant(SEED_CARDS[1]); // Abyssal Titan: sockets[3] = curse

  // Enemy casts Skull Curse on hero -> hero is cursed
  const hex = resolveSocketAbility(enemy, hero, 3);
  assert.equal(hex.updatedDefender.statuses.curse, 2);

  // Now cursed hero casts Flame Slash: deals 75% damage AND enemy steals 60 HP
  const enemyBefore = hex.updatedAttacker.currentHealth;
  const cursedCast = resolveSocketAbility(hex.updatedDefender, hex.updatedAttacker, 0);
  assert.equal(cursedCast.soulHexLeech, 60);
  assert.equal(cursedCast.finalDamage, Math.round(330 * 0.75));
  assert.equal(
    cursedCast.updatedDefender.currentHealth,
    Math.min(enemy.maxHealth, enemyBefore - cursedCast.finalDamage + 60)
  );
});

test('Storm Surge Overcharges when enemy Power is lower, refreshing cooldowns + bonus strike', () => {
  const hero = createCombatant(SEED_CARDS[0]); // Power 85, sockets[2] = haste
  hero.socketCooldowns = { 0: 2 };
  const weakerEnemy = createCombatant(SEED_CARDS[9]); // Blood Knight: Power 58

  const res = resolveSocketAbility(hero, weakerEnemy, 2);
  assert.equal(res.overcharged, true);
  assert.ok(res.bonusStrikeDamage > 0);
  assert.equal(res.updatedAttacker.socketCooldowns[0], undefined); // Refreshed!
  assert.equal(res.updatedAttacker.socketCooldowns[2], 2); // Storm Surge itself goes on CD
});

test('Graveyard Echo scales with fallen/waiting roster allies and Executioner Rend 2x crits afflicted foes', () => {
  const hero = createCombatant(SEED_CARDS[0]); // sockets[3] = drain, sockets[4] = crit
  const enemy = createCombatant(SEED_CARDS[1]);

  const echo = resolveSocketAbility(hero, enemy, 3, { allyEchoCount: 2 });
  assert.equal(echo.abilityName, 'GRAVEYARD ECHO!');
  assert.equal(echo.finalDamage, 180); // 90 * 2
  assert.equal(echo.healAmount, 50);

  // Apply Burn so Executioner's Rend triggers 2x Critical Execution
  const burned = resolveSocketAbility(hero, enemy, 0);
  const exec = resolveSocketAbility(burned.updatedAttacker, burned.updatedDefender, 4);
  assert.equal(exec.isCrit, true);
  assert.equal(exec.abilityName, "EXECUTIONER'S REND!");
  assert.ok(exec.finalDamage >= 400);
});

test('tickSocketCooldowns decrements cooldowns and chooseEnemyAction respects ready sockets', () => {
  const enemy = createCombatant(SEED_CARDS[1]);
  const hero = createCombatant(SEED_CARDS[0]);

  enemy.socketCooldowns = { 0: 2, 1: 1, 2: 2, 3: 2, 4: 2 };
  const fallback = chooseEnemyAction(enemy, hero);
  assert.equal(fallback.type, 'strike');

  const ticked = tickSocketCooldowns(enemy);
  assert.equal(ticked.socketCooldowns[1], undefined);
  assert.equal(ticked.socketCooldowns[0], 1);

  const readyAction = chooseEnemyAction(ticked, hero);
  assert.deepEqual(readyAction, { type: 'socket', socketIndex: 1 });
});

test('toggleHeroInDeck enforces up to 3 chosen heroes', () => {
  let deck = ['card-1', 'card-2'];
  deck = toggleHeroInDeck(deck, 'card-3');
  assert.deepEqual(deck, ['card-1', 'card-2', 'card-3']);

  deck = toggleHeroInDeck(deck, 'card-4');
  assert.deepEqual(deck, ['card-1', 'card-2', 'card-4']);

  deck = toggleHeroInDeck(deck, 'card-2');
  assert.deepEqual(deck, ['card-1', 'card-4']);
});

test('scrollWheelDurationMs and explain text settings default and sanitize cleanly', () => {
  assert.equal(DEFAULT_SETTINGS.scrollWheelDurationMs, 2000);
  assert.equal(DEFAULT_SETTINGS.explainTextStyle, 'hover-nameplate');
  assert.equal(DEFAULT_SETTINGS.explainTextFont, 'display');
  assert.equal(DEFAULT_SETTINGS.explainTextHoverEnabled, true);

  const sanitized = sanitizeSettings({});
  assert.equal(sanitized.scrollWheelDurationMs, 2000);
  assert.equal(sanitized.explainTextStyle, 'hover-nameplate');
  assert.equal(sanitized.explainTextFont, 'display');
  assert.equal(sanitized.explainTextHoverEnabled, true);
  assert.equal(sanitized.showCardHoverNameplates, false);

  const clamped = sanitizeSettings({
    scrollWheelDurationMs: 40,
    explainTextStyle: 'invalid-style',
    explainTextFont: 'unknown-font',
    explainTextHoverEnabled: false,
    showCardHoverNameplates: true,
  });
  assert.equal(clamped.scrollWheelDurationMs, 500);
  assert.equal(clamped.explainTextStyle, 'hover-nameplate');
  assert.equal(clamped.explainTextFont, 'display');
  assert.equal(clamped.explainTextHoverEnabled, false);
  assert.equal(clamped.showCardHoverNameplates, true);

  const custom = sanitizeSettings({
    scrollWheelDurationMs: 3500,
    explainTextStyle: 'classic-bronze',
    explainTextFont: 'serif',
    showCardHoverNameplates: false,
  });
  assert.equal(custom.scrollWheelDurationMs, 3500);
  assert.equal(custom.explainTextStyle, 'classic-bronze');
  assert.equal(custom.explainTextFont, 'serif');
  assert.equal(custom.showCardHoverNameplates, false);
});

test('stepScrollWheelIndex cycles forward and backward with wrap-around', () => {
  assert.equal(stepScrollWheelIndex(0, 1, 5), 1);
  assert.equal(stepScrollWheelIndex(4, 1, 5), 0);
  assert.equal(stepScrollWheelIndex(0, -1, 5), 4);
  assert.equal(stepScrollWheelIndex(3, -1, 5), 2);
});

test('getExplainBannerText prioritizes wheel mode, then card hover, then turn number', () => {
  // 1. Wheel active mode takes top priority
  assert.equal(
    getExplainBannerText({
      turnNumber: 1,
      activeModeTitle: 'CURSE MODE',
      hoverCardText: 'SHADOW FIEND',
      hoverEnabled: true,
    }),
    'CURSE MODE'
  );

  // 2. Card hover takes second priority (showing clean card name without tutorial)
  assert.equal(
    getExplainBannerText({
      turnNumber: 1,
      activeModeTitle: null,
      hoverCardText: 'SHADOW FIEND',
      hoverEnabled: true,
    }),
    'SHADOW FIEND'
  );

  // 3. Card hover ignored if hoverEnabled is false
  assert.equal(
    getExplainBannerText({
      turnNumber: 2,
      activeModeTitle: null,
      hoverCardText: 'SHADOW FIEND',
      hoverEnabled: false,
    }),
    'TURN 2 - BATTLE MODE'
  );

  // 4. Default turn text
  assert.equal(
    getExplainBannerText({
      turnNumber: 3,
      activeModeTitle: null,
      hoverCardText: null,
      hoverEnabled: true,
    }),
    'TURN 3 - BATTLE MODE'
  );
});

test('field effect art prefers Effect Triggers art over a legacy none entry', () => {
  const aura = effectAuraForMode(
    {
      effectArtByMode: { heal: 'none' },
      effectTrigger: { mode: 'heal', visualArt: 'life-fountain', durationMs: null },
    },
    'heal'
  );

  assert.ok(aura);
  assert.match(aura.art, /#7dd3fc/);
  assert.match(aura.glow, /56,189,248/);
});

test('field effect duration honors per-mode infinity and recipe duration', () => {
  assert.equal(
    effectDurationForMode(
      {
        effectDurationByMode: { heal: null },
        effectTrigger: { mode: 'heal', visualArt: 'life-fountain', durationMs: 3000 },
      },
      'heal'
    ),
    null
  );
  assert.equal(
    effectDurationForMode(
      { effectTrigger: { mode: 'heal', visualArt: 'life-fountain', durationMs: 3000 } },
      'heal'
    ),
    3000
  );
});

test('battle summon art uses the Summoning Arts selection and collects all game summon arts', () => {
  const colors = summonArtColors('crimson-forge', 'FROST');
  assert.equal(colors.color, '#f97316');
  assert.equal(colors.secondary, '#fde047');

  const ids = new Set(SUMMON_ART_OPTIONS.map((o) => o.id));
  assert.equal(SUMMON_ART_OPTIONS.length, 11);
  assert.ok(ids.has('soul-rift'));
  assert.ok(ids.has('earth-monolith'));
  assert.ok(ids.has('hero-smoke'));
  assert.ok(ids.has('blood-ritual'));

  for (const option of SUMMON_ART_OPTIONS) {
    const resolved = summonArtColors(option.id, 'DARK');
    assert.ok(resolved.color.startsWith('#'));
    assert.ok(resolved.secondary.startsWith('#'));
  }
});
