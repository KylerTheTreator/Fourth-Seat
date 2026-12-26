import type { HouseRules } from './types';

/** Standard American rules. Hosts override individual fields. */
export const DEFAULT_RULES: Readonly<HouseRules> = {
  secondCharleston: true,
  blindPass: true,
  courtesyPass: true,
  deadHandMode: 'auto',
  deadHandJokersExchangeable: true,
  mahjongMode: 'guarded',
  dealerStaysOnWallGame: false,
  hotWall: false,
  blanks: 0,
  atomic: false,
};
