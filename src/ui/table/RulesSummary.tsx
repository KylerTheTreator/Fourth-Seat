import { Tile } from '../Tile';

/** The rules people look up in the middle of a game. The tutorial teaches the rest. */
export function RulesSummary() {
  return (
    <div className="tbl-rules">
      <h3>The goal</h3>
      <p>Make one hand from the card with 14 tiles. An X hand may use exposed groups. A C hand stays hidden until you win.</p>
      <h3>Your turn</h3>
      <p>Draw a tile, then discard one. Before you discard you may swap for jokers, or declare Mahjong.</p>
      <h3>Calling a discard</h3>
      <p>
        You may take the latest discard to complete a group of three or more: the discard plus at least two tiles from your rack.
        The group is then exposed and cannot change size. For a single or a pair you may only take it if it gives you Mahjong.
      </p>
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
      <p>
        Three tiles right, three across, three left. If all four agree, once more: left, across, right. On the last pass of each
        round you may send on incoming tiles without looking. Then you may trade up to three tiles with the player across.
      </p>
      <h3>Dead hands</h3>
      <p>If your exposed groups no longer fit any hand on the card, your hand is dead: you stop playing but still pay.</p>
      <h3>Paying</h3>
      <p>
        Everyone pays the winner the value on the card. Whoever discarded the winning tile pays double; if the winner drew it, everyone
        pays double. A win without any joker doubles it all again, except for singles and pairs hands.
      </p>
    </div>
  );
}
