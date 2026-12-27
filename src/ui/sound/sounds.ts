/** The sound files. All are rendered by design/sounds/render.mjs; their levels are part of the files. */
import call from '../../assets/sounds/call.mp3';
import discard from '../../assets/sounds/discard.mp3';
import discardOther from '../../assets/sounds/discardOther.mp3';
import draw from '../../assets/sounds/draw.mp3';
import end from '../../assets/sounds/end.mp3';
import expose from '../../assets/sounds/expose.mp3';
import mahjong from '../../assets/sounds/mahjong.mp3';
import pass from '../../assets/sounds/pass.mp3';
import refused from '../../assets/sounds/refused.mp3';
import swap from '../../assets/sounds/swap.mp3';
import tick from '../../assets/sounds/tick.mp3';
import yourTurn from '../../assets/sounds/yourTurn.mp3';

export const SOUND_FILES = {
  /** You (or anybody holding this phone) set a tile down on the felt. */
  discard,
  /** Another player sets one down: the same, further away. */
  discardOther,
  /** Another player takes a tile from the wall. */
  draw,
  /** A group pushed to the edge of the rack. */
  expose,
  /** Three tiles slid across the table. */
  pass,
  /** Joker or blank swapped. */
  swap,
  /** A tile lands that you may call. */
  call,
  /** You drew a tile: your move. */
  yourTurn,
  /** That move is not possible. */
  refused,
  mahjong,
  /** Wall game, dead hand. */
  end,
  /** Each of the last three seconds to answer. */
  tick,
} as const;

export type SoundName = keyof typeof SOUND_FILES;
export const SOUND_NAMES = Object.keys(SOUND_FILES) as SoundName[];
