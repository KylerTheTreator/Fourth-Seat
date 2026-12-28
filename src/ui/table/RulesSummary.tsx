import type { HouseRules } from '../../engine/types';
import { Tile } from '../Tile';

/** House rules that are on in this game and that the standard text does not cover. */
function extras(rules: HouseRules): string[] {
  const lines: string[] = [];
  if (rules.blanks > 0) lines.push('Blanks: on your turn, give a blank and take any tile from the discards except a joker.');
  if (rules.hotWall) lines.push('Hot wall: when 20 tiles or fewer are left, whoever discards the winning tile may have to pay for everyone.');
  if (rules.atomic) lines.push('Any seven pairs without jokers also win.');
  if (rules.mahjongMode === 'strict') lines.push('Strict Mahjong: a wrong call of Mahjong makes your hand dead.');
  if (rules.deadHandMode === 'manual') lines.push('Dead hands are not marked for you. Tap a player to call their hand dead.');
  if (!rules.deadHandJokersExchangeable) lines.push('Jokers in a dead hand cannot be swapped.');
  if (rules.dealerStaysOnWallGame) lines.push('After a wall game, East deals again.');
  return lines;
}

function charleston(rules: HouseRules): string {
  return [
    'Three tiles right, three across, three left.',
    rules.secondCharleston && 'If all four agree, once more: left, across, right.',
    rules.blindPass && `On the last pass${rules.secondCharleston ? ' of each round' : ''} you may send on incoming tiles without looking.`,
    rules.courtesyPass && 'Then you may trade up to three tiles with the player across.',
  ]
    .filter(Boolean)
    .join(' ');
}

/** The rules people look up in the middle of a game, as this table plays them. The tutorial teaches the rest. */
export function RulesSummary({ rules }: { rules: HouseRules }) {
  const more = extras(rules);
  return (
    <div className="tbl-rules">
      {more.length > 0 && (
        <>
          <h3>House rules in this game</h3>
          <ul>
            {more.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </>
      )}
      <h3>The goal</h3>
      <p>Make one hand from the card with 14 tiles. An X hand may use exposed groups. A C hand stays hidden until you win.</p>
      <h3>Your turn</h3>
      <p>Draw a tile, then discard one. Before you discard you may swap for jokers, or declare Mahjong.</p>
      <h3>Calling a discard</h3>
      <p>
        You may take the latest discard to complete a group of three or more: the discard plus at least two tiles from your rack.
        The group is then exposed and cannot change size. For a single or a pair you may only take it if it gives you Mahjong.
      </p>
      <p>Tap Call before the time is up, choose your group, or say Never mind. Tap Pass to move on at once.</p>
      <p>If several players want it, Mahjong comes first, then whoever is next in turn.</p>
      <h3>
        Jokers <Tile kind="J" size="xs" />
      </h3>
      <p>
        A joker stands for any tile in a group of three or more, never in a single or a pair. You cannot pass it in the
        Charleston, and a discarded joker is gone for good.
      </p>
      <p>On your turn you may give the real tile for a joker in anyone’s exposed group.</p>
      <h3>The Charleston</h3>
      <p>{charleston(rules)}</p>
      <h3>Dead hands</h3>
      <p>
        If your exposed groups no longer fit any hand on the card{rules.blanks > 0 ? '' : ', or the tiles those hands need are gone'},
        your hand is dead: you stop playing but still pay.
      </p>
      <h3>Paying</h3>
      <p>
        Everyone pays the winner the value on the card. Whoever discarded the winning tile pays double; if the winner drew it, everyone
        pays double. A win without any joker doubles it all again, except for singles and pairs hands.
      </p>
    </div>
  );
}
