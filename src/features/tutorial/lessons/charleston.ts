/** Lesson 4: the Charleston, on the real table. */
import { T1 } from '../card';
import { EAST, LEARNER, NORTH, SOUTH, WEST } from '../rig';
import type { Rig } from '../rig';
import { courtesy, passTiles, vote } from '../scriptedTable';
import { act, pass } from './gates';
import type { Lesson } from './types';

/**
 * You receive from East (right pass), North (across) and West (left). The order of West's last packet decides which
 * tile the seeded blind pass sends on: it must be the 9 Crak, so that the Flower and the 7 Dot stay.
 */
const deal: Rig = {
  start: 'charleston',
  racks: {
    [SOUTH]: 'F 2B 2B 4B 8B 8B 5D N 7C 1C 9D E J',
    [EAST]: 'F 4B 8B 9C 1D 3D RD S S 5C 5C 5C 6D 6D',
    [WEST]: '7B 9B 2C 3B 1C 4C F 7D 9C WD WD GD W',
    [NORTH]: 'E W 9D 6B 3C 1D 2D 4D GD 8C 8C 8C 3B',
  },
};

export const charleston: Lesson = {
  id: 'charleston',
  title: 'The Charleston',
  goal: 'Swap tiles you don’t want before play begins.',
  minutes: 4,
  steps: [
    {
      text: 'Time for a real table. You sit **South**. The others are named after their seats too: **West** on your right, **North** across, **East** on your left.',
      scene: deal,
      glow: { anchors: ['seat-0', 'seat-2', 'seat-3'] },
    },
    {
      text: 'Before play comes the **Charleston**: a tile swap. We’re aiming for **Even Stairs**.',
      show: [{ type: 'card', hands: [T1] }],
    },
    {
      text: 'Pass 3 tiles **right**. Choose `1 Crak`, `9 Dot` and the `East wind`, then tap **Pass 3 tiles**.',
      enter: [passTiles(EAST, 'F 4B 8B'), passTiles(WEST, '7B 9B 2C'), passTiles(NORTH, 'E W 9D')],
      glow: { tiles: '1C 9D E', anchors: ['pass'] },
      gate: pass('1C 9D E'),
    },
    { text: 'A Flower, a 4 and an 8 arrived. Nice!', glow: { received: true } },
    {
      text: 'Try to pass your **Joker**. Go on, tap it.',
      glow: { tiles: 'J' },
      gate: { type: 'tile', tiles: 'J', where: 'rack' },
    },
    { text: 'Jokers can **never** be passed. Keep every one!', glow: { tiles: 'J' } },
    {
      text: 'Now **across**. Send `5 Dot`, the `North wind` and `7 Crak`.',
      enter: [passTiles(EAST, '9C 1D 3D'), passTiles(WEST, '3B 1C 4C'), passTiles(NORTH, '6B 3C 1D')],
      glow: { tiles: '5D N 7C', anchors: ['pass'] },
      gate: pass('5D N 7C'),
    },
    { text: 'Your first 6 Bam! Next is the third pass, to the **left**.', glow: { tiles: '6B' } },
    {
      text: 'Only `3 Crak` and `1 Dot` are junk. Select those two.',
      enter: [passTiles(EAST, 'RD S S'), passTiles(WEST, '7D 9C F'), passTiles(NORTH, '2D 4D GD')],
      glow: { tiles: '3C 1D' },
      gate: { type: 'select', tiles: '3C 1D', hint: 'Choose just the 3 Crak and the 1 Dot.' },
    },
    {
      text: 'On this pass you may go **blind**: send one incoming tile onward without looking. Choose **1** under your two tiles.',
      glow: { tiles: '3C 1D', anchors: ['blind'] },
      gate: { type: 'select', tiles: '3C 1D', blind: 1, buttons: ['blind'], hint: 'You need the 3 Crak, the 1 Dot and 1 blind tile. If a tile jumped back to your rack, tap it again.' },
    },
    { text: 'Two of yours plus one mystery tile makes three. **Pass!**', glow: { anchors: ['pass'] }, gate: pass('3C 1D', 1) },
    { text: 'A Flower and a 7 Dot came to you. You never see the tile you sent blind.', glow: { received: true } },
    {
      text: 'A second Charleston is optional, and **anyone** can stop it. Your hand is looking good, so tap **Stop here**.',
      enter: [vote(EAST, false), vote(WEST, false), vote(NORTH, false)],
      glow: { anchors: ['vote-stop'] },
      gate: act(['vote-stop'], { type: 'charlestonVote', seat: LEARNER, stop: true }, (a) =>
        a.type === 'charlestonVote' ? a.stop || 'You could, but your hand is already strong. Tap Stop here this time.' : null),
    },
    {
      text: 'Last is the **courtesy pass** with the player across: 0 to 3 tiles, and you both swap the lower of the two numbers. Keep everything: tap **Offer nothing**.',
      enter: [courtesy(EAST, ''), courtesy(WEST, ''), courtesy(NORTH, '3B 7C')],
      glow: { anchors: ['courtesy'] },
      gate: act(['courtesy'], { type: 'courtesy', seat: LEARNER, tiles: [] }, (a) =>
        a.type === 'courtesy' ? a.tiles.length === 0 || 'You want to keep almost everything. Offer nothing this time.' : null),
    },
    {
      text: 'You’re just **2 tiles away**. That’s a great Charleston!',
      show: [{ type: 'groups', groups: 'F F F | 2B 2B | 4B 4B J | 6B 6B? | 8B 8B 8B 8B?' }],
    },
  ],
  check: [
    { ask: 'Which can you never pass?', options: ['Flowers', 'Dragons', 'Jokers'], answer: 2, why: 'Everything else may be passed, even pairs. Jokers always stay with you.' },
    { ask: 'You offer 3 in the courtesy pass, the player across offers 1. You swap…', options: ['3', '2', '1'], answer: 2, why: 'You both swap the lower of the two numbers.' },
    { ask: 'When may you pass blind?', options: ['On any pass', 'On the first left pass and the last right pass'], answer: 1, why: 'Only on the third pass of each Charleston.' },
  ],
};
