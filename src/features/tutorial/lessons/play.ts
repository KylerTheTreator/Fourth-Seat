/** Lessons 5-8: turns, calling, jokers and winning. One hand, carried on from the Charleston lesson. */
import { kindName } from '../../../core';
import { EAST, LEARNER, NORTH, SOUTH, WEST } from '../rig';
import { closeWindow, draw, toss } from '../scriptedTable';
import { act, call, discard, exchange } from './gates';
import type { Lesson } from './types';

export const turns: Lesson = {
  id: 'turns',
  title: 'Draw and discard',
  goal: 'Learn what happens in a turn.',
  minutes: 2,
  steps: [
    {
      text: 'East starts with 14 tiles, so East simply **discards** one.',
      scene: {
        start: { turn: EAST, after: 'deal' },
        racks: { [SOUTH]: 'F F F 2B 2B 4B 4B 6B 8B 8B 8B 7D J', [EAST]: 'E', [WEST]: '1C' },
        wall: 'S 9C',
      },
      enter: [toss(EAST, 'E')],
      glow: { anchors: ['last-discard'] },
    },
    {
      text: 'Your turn: you **draw** a tile. It’s a South wind.',
      enter: [closeWindow, draw(LEARNER)],
      glow: { tiles: 'S' },
    },
    {
      text: 'Now you have 14, so you must **discard** one. Tap the `7 Dot`, then tap it again.',
      glow: { tiles: '7D' },
      gate: discard('7D', (k) => (k === 'S' ? 'That works in a real game too, but throw the 7 Dot this time.' : k === 'J' ? 'Never throw a Joker if you can help it! Try the 7 Dot.' : `Even Stairs needs that ${kindName(k)}. Throw the 7 Dot.`)),
    },
    { text: 'Draw one, throw one. Play goes around to the **right**, so West is next.', enter: [closeWindow], glow: { anchors: ['seat-2'] } },
    {
      text: 'Every discard stays face up. Watch them: they show what’s gone for good.',
      enter: [draw(WEST), toss(WEST, '9C'), closeWindow],
      glow: { anchors: ['discards'] },
    },
    {
      text: 'Tap rack tiles to move them, or use **Sort**. Tap Sort now.',
      glow: { anchors: ['sort'] },
      gate: { type: 'anchor', anchor: 'sort' },
    },
  ],
  check: [
    { ask: 'After your turn ends you hold…', options: ['12 tiles', '13 tiles', '14 tiles'], answer: 1, why: 'Thirteen between turns, fourteen while it is your turn.' },
    { ask: 'You draw a tile you don’t want. You may…', options: ['discard it straight away', 'only discard it next turn'], answer: 0, why: 'Any tile in your hand can go, even the one you just drew.' },
    { ask: 'When the wall runs out with no winner…', options: ['it’s a wall game: nobody pays', 'East wins'], answer: 0, why: 'A wall game is a draw. Shuffle and deal again.' },
  ],
};

export const calling: Lesson = {
  id: 'calling',
  title: 'Calling a discard',
  goal: 'Claim a discard and show a group.',
  minutes: 3,
  steps: [
    {
      text: 'You can sometimes grab another player’s discard, even **out of turn**.',
      scene: {
        start: { draw: WEST },
        racks: { [SOUTH]: 'F F F 2B 2B 4B 4B 6B 8B 8B 8B J S' },
        wall: '8B',
      },
      glow: { anchors: ['rack'] },
      leave: [draw(WEST), toss(WEST, '8B')],
    },
    {
      text: 'West threw an **8 Bam**, and you hold three. Tap **Call**!',
      glow: { tiles: '8B', anchors: ['call', 'last-discard'] },
      gate: { type: 'anchor', anchor: 'call' },
    },
    {
      text: 'Choose the **kong** (a group of four) with three real 8s. That keeps your Joker free.',
      glow: { tiles: '8B' },
      gate: call('8B 8B 8B', 'Even Stairs needs four 8s. And save that Joker!'),
    },
    { text: 'The group is now **exposed** for everyone to see, and it’s locked in.', glow: { anchors: ['exposures-1'] } },
    {
      text: 'After calling you don’t draw; you just discard. Throw the **South**.',
      glow: { tiles: 'S' },
      gate: discard('S', (k) => (k === 'J' ? 'Keep the Joker! Throw the South.' : `You need that ${kindName(k)}. Throw the South.`)),
    },
    { text: 'Play continues from you, so North and East lost that turn.', enter: [closeWindow], glow: { anchors: ['seat-2'] } },
    {
      text: 'You’re **one away**: you need another 6 Bam. A pair can only be claimed if it wins the game.',
      show: [{ type: 'groups', groups: 'F F F | 2B 2B | 4B 4B J | 6B 6B?' }],
    },
    { text: 'Calls need 3 or more matching tiles, or Mahjong. If two players want a tile, Mahjong wins; otherwise the next in turn gets it.' },
  ],
  check: [
    { ask: 'West discards a tile that would make you a pair, but you wouldn’t win yet. Can you call it?', options: ['Yes', 'No'], answer: 1, why: 'You can call for a group of 3 or more, or for Mahjong. Never just for a pair.' },
    { ask: 'You’re playing a **C** hand. Can you call to make a pung (a group of three)?', options: ['Yes', 'No, only for Mahjong'], answer: 1, why: 'A concealed hand takes no discards until the winning one.' },
    { ask: 'Can a discarded Joker be called?', options: ['Yes', 'Never'], answer: 1, why: 'Once thrown, a Joker is out of the game.' },
  ],
};

export const jokers: Lesson = {
  id: 'jokers',
  title: 'Jokers',
  goal: 'Use Jokers well, and swap for one on the table.',
  minutes: 3,
  steps: [
    {
      text: 'A Joker stands in for any tile in a group of **3 or more**. Never in a single or a pair.',
      scene: {
        start: { draw: SOUTH },
        racks: { [SOUTH]: 'F F 2B 2B 4B 4B 6B 6B 5C' },
        exposures: { [SOUTH]: ['8B 8B 8B 8B'], [NORTH]: ['5C 5C J'] },
        wall: 'W F',
      },
      show: [
        {
          type: 'examples',
          rows: [
            { groups: '4B 4B J', ok: true, text: 'a group of three' },
            { groups: '6B J', ok: false, text: 'a pair' },
          ],
        },
      ],
    },
    {
      text: 'North used a **Joker** in a group of 5 Craks.',
      glow: { exposed: { seat: NORTH, tiles: 'J' }, anchors: ['exposures-3'] },
    },
    { text: 'Your turn. You drew a West wind.', enter: [draw(LEARNER)], glow: { tiles: 'W' } },
    {
      text: 'You hold a real **5 Crak**. Tap North’s group and **swap** it for the Joker.',
      glow: { tiles: '5C', exposed: { seat: NORTH, tiles: 'J' }, anchors: ['exposures-3'] },
      gate: exchange('5C', NORTH),
    },
    { text: 'The Joker is yours! The swap works on anyone’s exposed group, including your own.', glow: { tiles: 'J' } },
    { text: 'Swap on your own turn, after drawing or calling, as often as you can.' },
    {
      text: 'Now throw the **West**.',
      glow: { tiles: 'W' },
      gate: discard('W', (k) => (k === 'J' ? 'You only just got that Joker! Throw the West.' : `You need that ${kindName(k)}. Throw the West.`)),
    },
    {
      text: 'Your Joker can finish `FFF` or the 4s. So a **Flower or a 4 Bam** now wins!',
      enter: [closeWindow],
      show: [{ type: 'groups', groups: 'F F F? | 2B 2B | 4B 4B J | 6B 6B' }],
    },
    { text: 'A Joker you throw away is gone: nobody can claim it. They’re too precious to toss anyway!', glow: { anchors: ['discards'] } },
  ],
  check: [
    { ask: 'Which group may hold a Joker?', options: ['A pair of 2s', 'Four 8s', '`NEWS` singles'], answer: 1, why: 'Jokers need a group of 3 or more identical tiles.' },
    { ask: 'When can you swap for a Joker?', options: ['Any time', 'On your turn, after drawing or calling'], answer: 1, why: 'Wait for your turn, take your tile, then swap before you discard.' },
    { ask: 'You hold a 5 Dot, and an exposure shows 5 Crak, 5 Crak, Joker. Can you swap?', options: ['Yes', 'No, it must be the same tile'], answer: 1, why: 'That Joker stands for a 5 Crak, so only a real 5 Crak can replace it.' },
  ],
};

export const mahjong: Lesson = {
  id: 'mahjong',
  title: 'Mahjong!',
  goal: 'Claim the winning tile and see what it pays.',
  minutes: 2,
  steps: [
    {
      text: 'You’re waiting for a **Flower** or a **4 Bam**. Keep your eyes on the discards…',
      scene: {
        start: { draw: EAST },
        racks: { [SOUTH]: 'F F 2B 2B 4B 4B 6B 6B J' },
        exposures: { [SOUTH]: ['8B 8B 8B 8B'], [NORTH]: ['5C 5C 5C'] },
        wall: 'F',
      },
      show: [{ type: 'groups', groups: 'F F F? | 2B 2B | 4B 4B J | 6B 6B' }],
      leave: [draw(EAST), toss(EAST, 'F')],
    },
    {
      text: 'That’s your tile! Tap **Mahjong**.',
      glow: { anchors: ['mahjong', 'last-discard'] },
      gate: act(['mahjong'], { type: 'claim', seat: LEARNER, claim: { type: 'mahjong' } }, (a) =>
        a.type === 'claim' ? a.claim.type === 'mahjong' || 'Look again: this Flower wins the game!' : null),
    },
    { text: 'Mahjong beats every other call, and any tile can be claimed to win, even for a pair.' },
    {
      text: 'Your hand: `FFF 22 444 66 8888`. The Joker is one of your 4s. Beautiful!',
      show: [{ type: 'groups', groups: 'F F F | 2B 2B | 4B 4B J | 6B 6B | 8B 8B 8B 8B' }],
    },
    { text: 'Even Stairs is worth 25. East threw the tile, so East pays double: **50**.', show: [{ type: 'pay', rows: [{ who: 'East', amount: '−50', note: 'threw it' }] }] },
    {
      text: 'West and North pay 25 each. You win **100** points!',
      show: [{ type: 'pay', rows: [{ who: 'You', amount: '+100' }, { who: 'East', amount: '−50' }, { who: 'West', amount: '−25' }, { who: 'North', amount: '−25' }] }],
    },
    { text: 'If you had drawn the winning tile yourself, all three would pay double.' },
  ],
  check: [
    { ask: 'Who pays double when you win on a discard?', options: ['Everyone', 'The player who threw it', 'Nobody'], answer: 1, why: 'The discarder pays double, the other two pay the card value.' },
    { ask: 'You draw your own winning tile. A 25-point hand with Jokers earns…', options: ['75', '100', '150'], answer: 2, why: 'Everyone pays double: 3 × 50 = 150.' },
    { ask: 'Someone wants three of a kind with the tile that completes your hand. Who gets it?', options: ['They do', 'You do'], answer: 1, why: 'Mahjong always beats a call for a group.' },
  ],
};
