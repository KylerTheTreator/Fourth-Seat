/** Plain-language summary of docs/RULES.md. Keep the two in step. */
import type { ReactNode } from 'react';
import type { TileKind } from '../../core';
import { href } from '../../shared';
import { Icon, Tile } from '../../ui';
import { LinkRow } from '../components/parts';
import { Screen } from '../components/Screen';
import './Rules.css';

function Topic({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="app-panel app-fold" open={open}>
      <summary>
        <span className="ui-row-text">
          <b>{title}</b>
        </span>
        <Icon name="chevron" className="ui-row-go" />
      </summary>
      <div className="app-prose">{children}</div>
    </details>
  );
}

/** Examples beside the words that name them. */
function Tiles({ kinds }: { kinds: TileKind[] }) {
  return (
    <span className="app-tiles" aria-hidden="true">
      {kinds.map((kind) => (
        <Tile key={kind} kind={kind} size="sm" />
      ))}
    </span>
  );
}

export function Rules() {
  return (
    <Screen title="Rules">
      <div className="app-panel">
        <LinkRow
          icon="play"
          title="New to the game?"
          hint="The tutorial teaches it by playing"
          href={href({ name: 'tutorial' })}
        />
      </div>

      <Topic title="The goal" open>
        <p>
          Be first to build a 14-tile hand that matches one line on the card. Calling a win is a <strong>Mahjong</strong>.
          There are no runs to improvise: only the hands on the card count.
        </p>
      </Topic>

      <Topic title="The tiles">
        <p>152 tiles in the set:</p>
        <ul className="app-tileset">
          <li>
            <Tiles kinds={['1B', '5B', '3C', '7C', '2D', '8D']} />
            <strong>Bams, Craks, Dots</strong>: numbers 1–9, four of each.
          </li>
          <li>
            <Tiles kinds={['N', 'E', 'W', 'S']} />
            <strong>Winds</strong> (North, East, West, South): four of each.
          </li>
          <li>
            <Tiles kinds={['GD', 'RD', 'WD']} />
            <strong>Dragons</strong>: Green, Red and White (“Soap”), four of each. Green goes with Bams, Red with Craks,
            Soap with Dots. Soap is also the <strong>zero</strong> in year hands.
          </li>
          <li>
            <Tiles kinds={['F']} />
            <strong>8 Flowers</strong>, all alike.
          </li>
          <li>
            <Tiles kinds={['J']} />
            <strong>8 Jokers</strong>.
          </li>
        </ul>
      </Topic>

      <Topic title="Reading the card">
        <ul>
          <li>Each line is one hand of 14 tiles, with its value.</li>
          <li>Colors mean “different suits”, not particular suits.</li>
          <li>
            <strong>X</strong> hands may call discards. <strong>C</strong> (concealed) hands may only call the final,
            winning tile.
          </li>
          <li>
            Groups are a single, pair, pung (3), kong (4), quint (5) or sextet (6). <strong>F</strong> is a Flower,{' '}
            <strong>D</strong> a Dragon.
          </li>
          <li>
            A colored <strong>D</strong> is the Dragon that matches that suit (Green for Bams, Red for Craks, Soap for
            Dots). A black <strong>D</strong> follows the note beside the hand.
          </li>
        </ul>
      </Topic>

      <Topic title="Deal and turns">
        <p>
          One player is <strong>East</strong> and gets 14 tiles; the others get 13. East moves on to the next player after
          every game.
        </p>
        <p>
          After the Charleston, East starts by discarding. Play goes to the right. On your turn: <strong>draw</strong>,
          swap jokers if you like, then <strong>discard</strong> one tile (or declare Mahjong).
        </p>
      </Topic>

      <Topic title="The Charleston">
        <p>Before play, everyone trades unwanted tiles: three at a time, all at once.</p>
        <div className="app-compass" role="img" aria-label="Seats around the table: Right, Across and Left of you">
          <span className="app-compass-across">Across</span>
          <span className="app-compass-left">Left</span>
          <span className="app-compass-arrows" aria-hidden="true">
            ↺
          </span>
          <span className="app-compass-right">Right</span>
          <span className="app-compass-you">You</span>
        </div>
        <ol className="app-passes">
          <li>
            <strong>First Charleston</strong> (required)
            <span className="app-chips">
              <span>Right →</span>
              <span>Across ↑</span>
              <span>Left ←*</span>
            </span>
          </li>
          <li>
            <strong>Carry on?</strong> Any one player can stop here.
          </li>
          <li>
            <strong>Second Charleston</strong>
            <span className="app-chips">
              <span>Left ←</span>
              <span>Across ↑</span>
              <span>Right →*</span>
            </span>
          </li>
          <li>
            <strong>Courtesy pass</strong>: swap 0–3 tiles with the player across. You both swap the lower of the two
            numbers.
            <span className="app-chips">
              <span>Across ↕</span>
            </span>
          </li>
        </ol>
        <p>
          * <strong>Blind pass</strong>: on these passes you may send on some of the tiles coming to you without looking,
          in place of your own.
        </p>
        <p>
          <strong>Jokers can never be passed.</strong>
        </p>
      </Topic>

      <Topic title="Calling a discard">
        <p>
          Only the latest discard can be called, before the next player’s turn. Each one waits as long as your{' '}
          <strong>Time to call</strong> says. The game never tells you that you could use it: watch for it yourself.
        </p>
        <ul>
          <li>
            <strong>Call</strong> stops the clock and shows what you can make. Until you show your tiles you may still say{' '}
            <strong>Never mind</strong>, and the tile goes back.
          </li>
          <li>
            <strong>Pass</strong> ends the wait. So does the end of the countdown.
          </li>
        </ul>
        <ul>
          <li>
            <strong>To show a group</strong> (pung, kong, quint, sextet): you need at least two matching tiles or jokers
            in your rack. The group stays face up, then you discard.
          </li>
          <li>Never call for a single or a pair, unless that tile completes your Mahjong.</li>
          <li>
            <strong>For Mahjong</strong>: any discard, except a joker, that finishes your hand.
          </li>
          <li>Mahjong beats a group call. Between equal calls, the player next in turn wins.</li>
          <li>A discarded joker cannot be called.</li>
        </ul>
      </Topic>

      <Topic title="Jokers">
        <ul>
          <li>A joker can stand in only in a group of three or more: never in a single or a pair.</li>
          <li>
            <strong>Exchange</strong>: on your turn, if a face-up group (anyone’s, even yours) holds a joker and you have
            the real tile, swap them and take the joker.
          </li>
        </ul>
      </Topic>

      <Topic title="Winning and scoring">
        <p>Only the winner is paid. With a hand worth V:</p>
        <table className="app-table">
          <thead>
            <tr>
              <th scope="col">How you won</th>
              <th scope="col">Discarder pays</th>
              <th scope="col">Others pay</th>
              <th scope="col">You get</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>On a discard</td>
              <td>2V</td>
              <td>V</td>
              <td>4V</td>
            </tr>
            <tr>
              <td>Discard, no jokers</td>
              <td>4V</td>
              <td>2V</td>
              <td>8V</td>
            </tr>
            <tr>
              <td>Drew it yourself (self-picked)</td>
              <td>—</td>
              <td>2V each</td>
              <td>6V</td>
            </tr>
            <tr>
              <td>Drew it, no jokers</td>
              <td>—</td>
              <td>4V each</td>
              <td>12V</td>
            </tr>
          </tbody>
        </table>
        <p>
          The no-joker bonus does not apply to <strong>Singles &amp; Pairs</strong> hands. Winning with an exchanged joker
          counts as drawing it yourself.
        </p>
      </Topic>

      <Topic title="Dead hands and wall games">
        <p>
          A hand is <strong>dead</strong> if the groups it has shown no longer fit any hand on the card, or the hands they
          fit can no longer be finished. A dead player stops playing that game but still pays the winner. Jokers in their
          earlier good groups can still be exchanged.
        </p>
        <p>
          If the wall runs out with no Mahjong, it is a <strong>wall game</strong>: nobody pays.
        </p>
      </Topic>

      <Topic title="House rules">
        <p>Choose these when setting up a game. All are off in the standard game.</p>
        <ul>
          <li>
            <strong>No second Charleston</strong>, no blind pass or no courtesy pass.
          </li>
          <li>
            <strong>Hot wall</strong>: with 20 or fewer tiles left, discarding a winning tile not seen before means
            paying for everyone.
          </li>
          <li>
            <strong>Blanks</strong>: swap a blank for any discarded tile except a joker.
          </li>
          <li>
            <strong>Seven pairs</strong>: any seven pairs, no jokers, also wins (value 50).
          </li>
          <li>
            <strong>Strict Mahjong</strong>: a wrong call kills your hand.
          </li>
          <li>
            <strong>Call dead hands yourself</strong>: dead hands are not marked; open a player’s groups to challenge
            them.
          </li>
          <li>
            <strong>No dead-hand jokers</strong>: jokers in a dead hand cannot be exchanged.
          </li>
          <li>
            <strong>East stays</strong>: after a wall game the same player is East again.
          </li>
        </ul>
      </Topic>
    </Screen>
  );
}
