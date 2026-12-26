import { card, goal, tiles } from './basics';
import { charleston } from './charleston';
import { calling, jokers, mahjong, turns } from './play';
import type { Lesson } from './types';
import { scoring, strategy } from './wisdom';

export type * from './types';

/** In teaching order. */
export const LESSONS: readonly Lesson[] = [tiles, card, goal, charleston, turns, calling, jokers, mahjong, scoring, strategy];
export const lessonById = (id: string | undefined): Lesson | undefined => LESSONS.find((l) => l.id === id);
