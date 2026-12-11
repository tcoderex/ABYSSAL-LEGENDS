import test from 'node:test';
import assert from 'node:assert/strict';
import {
  beginNextPlayerTurn,
  CENTER_SLOT_INDEX,
  checkBattleGridVictory,
  createInitialBattleGridState,
  GRID_SLOT_COUNT,
  moveOrSwapBoardUnit,
  pickEnemyAttackPair,
  pickEnemySummonSlot,
  resolveBoardUnitAttack,
  resolveBoardUnitSupportAction,
  summonCardToSlot,
} from './battleGridLogic';
import { SEED_CARDS } from '../data/seedCards';

test('createInitialBattleGridState places initial hero and enemy commander in Center Slot 5 (index 4)', () => {
  const state = createInitialBattleGridState(SEED_CARDS, ['card-shadow-fiend', 'card-solar-valkyrie']);
  assert.equal(state.playerBoard.length, GRID_SLOT_COUNT);
  assert.equal(state.enemyBoard.length, GRID_SLOT_COUNT);
  assert.equal(state.playerBoard[CENTER_SLOT_INDEX]?.card.id, 'card-shadow-fiend');
  assert.equal(state.playerBoard[CENTER_SLOT_INDEX]?.isCommander, true);
  assert.equal(state.enemyBoard[CENTER_SLOT_INDEX]?.card.id, 'card-abyssal-titan');
  assert.equal(state.enemyBoard[CENTER_SLOT_INDEX]?.isCommander, true);
  assert.equal(state.playerHand.length, 5);
  assert.equal(state.playerDeck.length, 20);
  assert.equal(state.enemyHand.length, 5);
  assert.equal(state.enemyDeck.length, 24);
});

test('summonCardToSlot summons hand card to open slot and triggers on-summon Dark surge', () => {
  const state = createInitialBattleGridState(SEED_CARDS, ['card-shadow-fiend']);
  // Ensure hand[0] is a DARK card to test adjacent Dark surge on enemy center slot 4
  const darkHandState = {
    ...state,
    playerHand: [SEED_CARDS[0], ...state.playerHand.slice(1)],
  };

  const res = summonCardToSlot(darkHandState, 'player', 0, 3, 'p-unit-1');
  assert.equal(res.summoned, true);
  assert.equal(res.nextState.playerBoard[3]?.card.id, 'card-shadow-fiend');
  assert.equal(res.nextState.playerHand.length, 4);
  assert.equal(res.nextState.summonsRemaining, 1);
  // Shadow Fiend summoned to slot 3 (index 3) hits adjacent enemy in slot 4 (index 4) for 150 Dark DMG
  assert.equal(res.nextState.enemyBoard[4]?.currentHealth, 920 - 150);
  assert.equal(res.events[0]?.damage, 150);
});

test('resolveBoardUnitAttack deals damage, marks attacker spent, moves KO card to Graveyard, and detects Victory', () => {
  const state = createInitialBattleGridState(SEED_CARDS, ['card-shadow-fiend']);
  // Drop enemy commander HP low so one Shadow Fiend strike finishes it
  state.enemyBoard[CENTER_SLOT_INDEX] = {
    ...state.enemyBoard[CENTER_SLOT_INDEX]!,
    currentHealth: 180,
  };

  const atk = resolveBoardUnitAttack(state, 'player', CENTER_SLOT_INDEX, CENTER_SLOT_INDEX);
  assert.ok(atk.event);
  assert.equal(atk.event?.ko, true);
  assert.equal(atk.nextState.enemyBoard[CENTER_SLOT_INDEX], null);
  assert.equal(atk.nextState.enemyGraveyard.length, 1);
  assert.equal(atk.nextState.playerBoard[CENTER_SLOT_INDEX]?.hasAttacked, true);

  const outcome = checkBattleGridVictory(atk.nextState);
  assert.equal(outcome.finished, true);
  assert.equal(outcome.victory, true);
});

test('AI picks strategic summon slot, targets player units, and beginNextPlayerTurn draws and refreshes', () => {
  let state = createInitialBattleGridState(SEED_CARDS, ['card-shadow-fiend']);
  // Summon player unit in slot 2
  state = summonCardToSlot(state, 'player', 0, 2, 'p-1').nextState;

  const summonSlot = pickEnemySummonSlot(state);
  assert.equal(summonSlot, 2); // Mirrors player slot 2

  const atkPair = pickEnemyAttackPair(state);
  assert.deepEqual(atkPair, { attackerSlot: 4, targetSlot: 4 });

  const spent = resolveBoardUnitAttack(state, 'player', 4, 4).nextState;
  assert.equal(spent.playerBoard[4]?.hasAttacked, true);

  const nextTurn = beginNextPlayerTurn(spent);
  assert.equal(nextTurn.turnNumber, 2);
  assert.equal(nextTurn.playerBoard[4]?.hasAttacked, false);
  assert.equal(nextTurn.playerHand.length, 5); // drew 1 back up from 4 -> 5
  assert.equal(nextTurn.playerDeck.length, 19);
});

test('moveOrSwapBoardUnit moves units to empty slots and swaps occupied slots across all 9 fields', () => {
  let state = createInitialBattleGridState(SEED_CARDS, ['card-shadow-fiend']);
  // Summon a monster to slot 2 (index 2)
  state = summonCardToSlot(state, 'player', 0, 2, 'p-unit-a').nextState;
  const summonedCardId = state.playerBoard[2]!.card.id;

  // Move monster from slot 2 -> empty slot 7
  const movedRes = moveOrSwapBoardUnit(state, 'player', 2, 7);
  assert.equal(movedRes.moved, true);
  assert.equal(movedRes.action, 'move');
  assert.equal(movedRes.nextState.playerBoard[2], null);
  assert.equal(movedRes.nextState.playerBoard[7]?.card.id, summonedCardId);

  // Swap monster in slot 7 with commander in slot 4
  const swapRes = moveOrSwapBoardUnit(movedRes.nextState, 'player', 7, 4);
  assert.equal(swapRes.moved, true);
  assert.equal(swapRes.action, 'swap');
  assert.equal(swapRes.nextState.playerBoard[4]?.card.id, summonedCardId);
  assert.equal(swapRes.nextState.playerBoard[7]?.card.id, 'card-shadow-fiend');
  assert.equal(swapRes.nextState.playerBoard[7]?.isCommander, true);

  // Reject no-op or out-of-range
  const invalidRes = moveOrSwapBoardUnit(swapRes.nextState, 'player', 0, 4);
  assert.equal(invalidRes.moved, false);
  assert.equal(invalidRes.action, 'none');
});

test('resolveBoardUnitAttack applies distinct wheel mode effects (heal, curse, lightning) and colors', () => {
  const baseState = createInitialBattleGridState(SEED_CARDS, ['card-shadow-fiend']);
  // Injure player commander slightly so heal mode can restore HP
  baseState.playerBoard[CENTER_SLOT_INDEX] = {
    ...baseState.playerBoard[CENTER_SLOT_INDEX]!,
    currentHealth: 500,
  };

  const healAtk = resolveBoardUnitAttack(baseState, 'player', CENTER_SLOT_INDEX, CENTER_SLOT_INDEX, 'heal');
  assert.equal(healAtk.event?.mode, 'heal');
  assert.equal(healAtk.event?.color, '#38bdf8');
  assert.ok((healAtk.event?.selfHeal ?? 0) > 0);
  assert.ok((healAtk.nextState.playerBoard[CENTER_SLOT_INDEX]?.currentHealth ?? 0) > 500);

  const curseAtk = resolveBoardUnitAttack(baseState, 'player', CENTER_SLOT_INDEX, CENTER_SLOT_INDEX, 'curse');
  assert.equal(curseAtk.event?.mode, 'curse');
  assert.equal(curseAtk.event?.color, '#c084fc');
  assert.ok(
    (curseAtk.nextState.enemyBoard[CENTER_SLOT_INDEX]?.attack ?? 9999) <
      (baseState.enemyBoard[CENTER_SLOT_INDEX]?.attack ?? 0)
  );

  const lightningAtk = resolveBoardUnitAttack(baseState, 'player', CENTER_SLOT_INDEX, CENTER_SLOT_INDEX, 'lightning');
  assert.equal(lightningAtk.event?.mode, 'lightning');
  assert.ok((lightningAtk.event?.damage ?? 0) > (healAtk.event?.damage ?? 0));
});

test('resolveBoardUnitSupportAction heals or shields injured friendly allies on the field', () => {
  let state = createInitialBattleGridState(SEED_CARDS, ['card-shadow-fiend']);
  state = summonCardToSlot(state, 'player', 0, 2, 'p-ally-1').nextState;
  state.playerBoard[2] = {
    ...state.playerBoard[2]!,
    currentHealth: 200,
  };

  const healed = resolveBoardUnitSupportAction(state, 'player', CENTER_SLOT_INDEX, 2, 'heal');
  assert.ok(healed.event);
  assert.equal(healed.event?.mode, 'heal');
  assert.ok((healed.event?.heal ?? 0) > 0);
  assert.ok((healed.nextState.playerBoard[2]?.currentHealth ?? 0) > 200);
  assert.equal(healed.nextState.playerBoard[CENTER_SLOT_INDEX]?.hasAttacked, true);
});
