/** Lessons 9-10: payments and dead hands, then strategy. */
import { kindName } from '../../../core';
import { T2, T3, T4 } from '../card';
import { EAST, NORTH, SOUTH, WEST } from '../rig';
import { callWith, closeWindow, draw, toss } from '../scriptedTable';
import { discard } from './gates';
import type { Lesson } from './types';

export const scoring: Lesson = {
  id: 'scoring',
  title: 'Scoring and dead hands',
  goal: 'Know the bonuses, and the mistakes that end your chances.',
  minutes: 3,
  steps: [
    {
      text: 'Win on a discard: the discarder pays double, the others pay the card value. Draw it yourself (a **self-pick**): everyone pays double.',
      show: [
        { type: 'pay', caption: '25-point hand, on a discard', rows: [{ who: 'Discarder', amount: '50' }, { who: 'Others', amount: '25 each' }] },
        { type: 'pay', caption: '25-point hand, self-picked', rows: [{ who: 'Everyone', amount: '50 each' }] },
      ],
    },
    {
      text: 'Win with **no Jokers** and every payment doubles again. Hands made only of single tiles and pairs don’t get this, since they can never use Jokers.',
      show: [{ type: 'pay', caption: '25 points, self-picked, no Jokers', rows: [{ who: 'Everyone', amount: '100 each', note: '×2 ×2' }] }],
    },
    {
      text: 'Scores add up across the games you play at one table.',
      show: [{ type: 'pay', caption: 'After three games', rows: [{ who: 'You', amount: '+75', note: '100 − 25 + 0' }, { who: 'East', amount: '−100' }, { who: 'West', amount: '+75' }, { who: 'North', amount: '−50' }] }],
    },
    {
      text: 'Now watch **West**. Three 5 Dots…',
      scene: {
        start: { turn: EAST, after: 'deal' },
        racks: { [EAST]: '5D', [SOUTH]: '1B 1C 3B 4C 6C 7B 8D 9B 9C E W RD GD', [WEST]: '5D J 2C J 7C', [NORTH]: '8C' },
        wall: '9D 2C',
      },
      enter: [toss(EAST, '5D'), callWith(WEST, '5D J'), closeWindow, toss(WEST, '7C'), closeWindow],
      glow: { anchors: ['exposures-2'] },
    },
    {
      text: '…and a turn later, three 2 Craks.',
      enter: [draw(NORTH), toss(NORTH, '9D'), closeWindow, draw(EAST), toss(EAST, '2C'), callWith(WEST, '2C J'), closeWindow],
      glow: { anchors: ['exposures-2'] },
    },
    {
      text: 'Which hand on our card uses **both** groups? Tap your answer.',
      show: [{ type: 'card', none: 'None of them' }],
      gate: {
        type: 'hand', hand: 'none',
        wrong: (h) =>
          h === T2 ? 'Triple Fives has the 5s, but no 2s.'
          : h === T3 ? 'Little Ladder has three 5s, but only a pair of 2s, and all in one suit.'
          : 'That one has no group of three 5s. Look again.',
      },
    },
    { text: 'Right! West’s hand is **dead**: no more drawing, calling or winning. West still pays the winner.', glow: { anchors: ['seat-2'] } },
    { text: 'Once you have shown groups, your hand also dies if the tiles needed to finish are all gone. Before you call, check you can still finish.' },
    {
      text: 'The Joker in West’s earlier, proper group (the 5s) can still be swapped for. The one in the bad group (the 2s) can’t.',
      glow: { exposed: { seat: WEST, tiles: '5D J 2C' }, anchors: ['exposures-2'] },
    },
    { text: 'In the standard game the Mahjong button only appears when you truly have it: on your turn, or after you tap Call. With the **Strict Mahjong** house rule, a false call kills your hand!' },
  ],
  check: [
    { ask: 'A 30-point hand, self-picked, no Jokers. Each opponent pays…', options: ['60', '120', '30'], answer: 1, why: '30, doubled for the self-pick, doubled again for no Jokers.' },
    { ask: 'A player with a dead hand…', options: ['still pays the winner', 'sits out payment'], answer: 0, why: 'A dead hand can’t win any more, but it pays like everyone else.' },
    { ask: 'Can a player with no exposed groups be declared dead for an impossible plan?', options: ['Yes', 'No'], answer: 1, why: 'Nobody can see their plan, so nobody can say it’s impossible.' },
  ],
};

const EARLY_RACK = 'F F 5B 5C 5C 1D 1D 3D 3D 5D 5D J 8C N';

export const strategy: Lesson = {
  id: 'strategy',
  title: 'Play it smart',
  goal: 'Stay flexible, commit late, and discard safely.',
  minutes: 4,
  steps: [
    {
      text: 'Early on, stay **flexible**: keep tiles that could serve two hands.',
      scene: { start: { turn: SOUTH, after: 'draw' }, racks: { [SOUTH]: EARLY_RACK } },
      glow: { anchors: ['rack'] },
    },
    {
      text: 'You’re 6 away from **Triple Fives** and 7 from **Little Ladder**. Both are alive!',
      show: [{ type: 'card', hands: [T2, T3], rack: EARLY_RACK }],
    },
    {
      text: 'Discard a tile that helps **neither**.',
      glow: { tiles: '8C N' },
      gate: discard('8C N', () => 'That one helps a plan. Try another.'),
    },
    {
      text: 'Switch plans when another hand gets closer, or when the tiles you need are all in the discards.',
      enter: [closeWindow],
      show: [{ type: 'examples', rows: [{ groups: '4D 4D 4D 4D', ok: false, text: 'all four discarded: Little Ladder in Dots is over' }] }],
    },
    { text: '**Exposing commits you.** Call late, and only when it truly helps.' },
    {
      text: 'Now defense, late in another game. The player North showed three North winds and four Red Dragons: probably **Breezes**.',
      scene: {
        start: { turn: SOUTH, after: 'draw' },
        racks: { [SOUTH]: '4D S E W F F 2B 2B 6C 6C 9B 9B 1C 3D' },
        exposures: { [NORTH]: ['N N N', 'RD RD RD RD'] },
        wallCount: 18,
        notDiscarded: 'E S W',
      },
      glow: { anchors: ['exposures-3'] },
      show: [{ type: 'card', hands: [T4] }],
    },
    {
      text: 'Which of the glowing tiles is **safest** to discard?',
      glow: { tiles: '4D S E W' },
      gate: discard('4D', (k) =>
        k === 'S' || k === 'E' || k === 'W' ? `North may well need that ${kindName(k)}!` : 'Choose one of the four glowing tiles.'),
    },
    { text: 'Right. Breezes uses no numbers, so a 4 Dot can’t help North.', enter: [closeWindow], show: [{ type: 'card', hands: [T4] }] },
    { text: 'If you can’t win, make sure nobody else does. A wall game costs you nothing!' },
    {
      text: 'You’re ready. In a real game the **Coach** can give you tips: tap the light bulb, or turn on **Hints** before you deal.',
      board: true,
      show: [{ type: 'coach' }],
      gate: { type: 'next', label: 'Finish' },
    },
  ],
  check: [
    { ask: 'Best time to expose a group?', options: ['Straight away, always', 'When you’re sure of your hand'], answer: 1, why: 'Every exposed group shows your plan and closes off other hands.' },
    { ask: 'A tile with three copies already discarded is usually…', options: ['safer to discard', 'very dangerous'], answer: 0, why: 'With only one copy left, hardly anyone can be collecting it.' },
    { ask: 'Your plan needs a pair whose tiles are all discarded. You should…', options: ['switch plans', 'wait'], answer: 0, why: 'Jokers can’t fill a pair, so that hand can’t be finished.' },
  ],
};

