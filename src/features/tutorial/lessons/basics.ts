/** Lessons 1-3: the tiles, the card, choosing a target. No game is running: they use the plain board. */
import { T1, T2, T5 } from '../card';
import type { Lesson } from './types';

const FAMILY = '1B 5B 3C 7D N E RD GD WD F J';
const family = { type: 'tiles', tiles: FAMILY } as const;

export const tiles: Lesson = {
  id: 'tiles',
  title: 'Meet the tiles',
  goal: 'Recognise every tile, and know how many there are.',
  minutes: 2,
  steps: [
    { text: 'Welcome! Four players race to complete a hand of 14 tiles. On your turn you draw one tile and discard one. First, let’s meet the **152 tiles**.', show: [family] },
    {
      text: 'Three suits run from 1 to 9: **Bams**, **Craks** and **Dots**. There are four of each numbered tile.',
      show: [family],
      glow: { tiles: '1B 5B 3C 7D' },
    },
    {
      text: 'The bird is special: it’s the **1 Bam**. Tap it.',
      show: [family],
      glow: { tiles: '1B' },
      gate: { type: 'tile', tiles: '1B', where: 'board' },
    },
    {
      text: '**Winds** are North, East, West and South. Tap the **North**.',
      show: [family],
      glow: { tiles: 'N E' },
      gate: { type: 'tile', tiles: 'N', where: 'board', wrong: (k) => (k === 'E' ? 'That’s East. North has an N in the corner.' : null) },
    },
    {
      text: '**Dragons** come in Red, Green and White. White is nicknamed **Soap**. Tap the Soap.',
      show: [family],
      glow: { tiles: 'RD GD WD' },
      gate: {
        type: 'tile', tiles: 'WD', where: 'board',
        wrong: (k) => (k === 'RD' ? 'That’s the Red Dragon. Soap is the white one, with a frame like a bar of soap.' : k === 'GD' ? 'That’s the Green Dragon. Soap is the white one, with a frame like a bar of soap.' : null),
      },
    },
    {
      text: 'Each dragon has a partner suit: Green with Bams, Red with Craks, Soap with Dots. Tap the dragon that goes with **Craks**.',
      show: [family],
      glow: { tiles: 'RD GD WD' },
      gate: {
        type: 'tile', tiles: 'RD', where: 'board',
        wrong: (k) => (k === 'GD' ? 'Green goes with the Bams. Think of green bamboo.' : k === 'WD' ? 'Soap goes with the Dots.' : null),
      },
    },
    { text: 'There are 8 **Flowers**. They’re ordinary tiles here: no bonus, no extra draw.', show: [family], glow: { tiles: 'F' } },
    {
      text: 'And 8 **Jokers**, your wildcards. Tap one. We’ll master them soon.',
      show: [family],
      glow: { tiles: 'J' },
      gate: { type: 'tile', tiles: 'J', where: 'board' },
    },
  ],
  check: [
    { ask: 'How many of each numbered tile are there?', options: ['2', '4', '8'], answer: 1, why: 'Four of every numbered tile, wind and dragon. Only Flowers and Jokers have eight.' },
    { ask: 'Which dragon partners with Dots?', options: ['Red', 'Green', 'Soap'], answer: 2, why: 'Soap goes with Dots, Green with Bams and Red with Craks.' },
    { ask: 'When you draw a Flower, you…', options: ['draw a replacement', 'keep it like any other tile'], answer: 1, why: 'In American Mahjong a Flower is a normal tile that many hands use.' },
  ],
};

const threeHands = { type: 'card', hands: [T1, T2, T5] } as const;

export const card: Lesson = {
  id: 'card',
  title: 'Reading the card',
  goal: 'Turn a line on the card into the tiles you need.',
  minutes: 3,
  steps: [
    { text: 'The **card** lists every winning hand. Each line is a recipe of exactly 14 tiles.', show: [threeHands] },
    {
      text: 'Tap **Even Stairs** to see its tiles.',
      show: [threeHands],
      glow: { hands: [T1] },
      gate: { type: 'hand', hand: T1, wrong: () => 'Not that one. Look for the line called Even Stairs.' },
    },
    {
      text: '`FFF` means three Flowers. `22` is a pair of 2s, and `8888` is four 8s.',
      show: [{ type: 'card', hands: [T1] }, { type: 'groups', groups: 'F F F | 2B 2B | 4B 4B 4B | 6B 6B | 8B 8B 8B 8B' }],
    },
    {
      text: '**Colours mean suits, but not which suit.** One colour is one suit, and you choose: all Bams, all Craks or all Dots.',
      show: [
        { type: 'card', hands: [T1] },
        { type: 'groups', groups: 'F F F | 2B 2B | 4B 4B 4B | 6B 6B | 8B 8B 8B 8B', caption: 'All Bams' },
        { type: 'groups', groups: 'F F F | 2D 2D | 4D 4D 4D | 6D 6D | 8D 8D 8D 8D', caption: 'or all Dots' },
      ],
    },
    {
      text: 'Tap **Triple Fives**. Three colours means three **different** suits.',
      show: [threeHands],
      glow: { hands: [T2] },
      gate: { type: 'hand', hand: T2, wrong: () => 'Not that one. Look for the line with three colours.' },
    },
    {
      text: 'Here the 5s come in Bams, Craks and Dots.',
      show: [{ type: 'groups', groups: 'F F F F | 5B 5B 5B | 5C 5C 5C | 5D 5D 5D 5D' }],
    },
    {
      text: 'On the card, **D** is a Dragon: printed in a suit’s colour, it must be that suit’s own Dragon. **N\u00a0E\u00a0W\u00a0S** are winds, and **0** means Soap.',
      show: [{ type: 'legend' }],
    },
    {
      text: 'The letter says how you may collect. **X**: you may also pick up tiles others discard. **C** (concealed): you collect it all yourself, and may pick up only the very last tile you need.',
      show: [threeHands],
      glow: { hands: [T1, T2, T5] },
    },
    {
      text: 'Tap the hand you must keep **concealed**.',
      show: [threeHands],
      gate: { type: 'hand', hand: T5, wrong: () => 'That one is marked X. Look for the C.' },
    },
    { text: 'The number is what the hand is worth. Harder hands pay more.', show: [threeHands], glow: { hands: [T5] } },
  ],
  check: [
    { ask: '`22 444` printed in one colour means…', options: ['any mix of suits', 'both groups in the same suit', 'Dots only'], answer: 1, why: 'One colour is one suit, and you pick which.' },
    { ask: 'A **C** hand…', options: ['can’t use Flowers', 'takes no discards until the winning tile'], answer: 1, why: 'Concealed means no calling, except for the tile that wins.' },
    { ask: 'In `8888`, how many tiles?', options: ['2', '3', '4'], answer: 2, why: 'Count the symbols: each one is a tile.' },
  ],
};

export const GOAL_RACK = 'F F 2B 2B 4B 4B 8B 8B 8B 5D N 7C J';
const goalRack = { type: 'tiles', tiles: GOAL_RACK } as const;
const goalHand = { type: 'groups', groups: 'F F J | 2B 2B | 4B 4B 4B? | 6B? 6B? | 8B 8B 8B 8B?', caption: 'Even Stairs in Bams' } as const;

export const goal: Lesson = {
  id: 'goal',
  title: 'Pick a target',
  goal: 'Choose the hand your tiles are closest to.',
  minutes: 2,
  steps: [
    { text: 'You win by matching **one** line on the card with 14 tiles. First, see what you’ve got.', show: [goalRack] },
    {
      text: 'Lots of even Bams here! Which hand fits best? Tap it on the card.',
      show: [goalRack, { type: 'card' }],
      gate: { type: 'hand', hand: T1, wrong: (h) => (h === T5 ? 'Close! But Quiet Pairs is all pairs, so your third 8 and your Joker are no use there. Look for a line with bigger groups.' : 'Count again, and look at those even Bams.') },
    },
    { text: 'Yes! Flowers, 2s, 4s and 8s are already on the way.', show: [goalRack, { type: 'groups', groups: 'F F | 2B 2B | 4B 4B | 8B 8B 8B', caption: 'What you have' }], glow: { tiles: 'F 2B 4B 8B' } },
    { text: 'Your Joker can help a group of 3 or more, so it completes `FFF`.', show: [goalRack, { type: 'groups', groups: 'F F J' }], glow: { tiles: 'J' } },
    { text: 'You’re **4 tiles away**: one 4, one more 8 and two 6s.', show: [goalRack, goalHand] },
    { text: 'The 5 Dot, North and 7 Crak don’t help. Those are tiles to get rid of.', show: [goalRack, goalHand], glow: { tiles: '5D N 7C' } },
  ],
  check: [
    { ask: '“4 tiles away” means…', options: ['you need 4 more useful tiles', 'you have 4 turns left'], answer: 0, why: 'It counts the tiles still missing. There is no turn limit.' },
    { ask: 'Can your Joker fill the pair `66`?', options: ['Yes', 'No, Jokers need a group of 3 or more'], answer: 1, why: 'Jokers never stand in for a single tile or a pair.' },
    { ask: 'You are building Even Stairs, `FFF 22 444 66 8888`, in Bams. Which tile is least useful?', options: ['4 Bam', 'North', 'Joker'], answer: 1, why: 'Even Stairs uses no winds. The 4 Bam is part of it, and Jokers are gold.' },
  ],
};
