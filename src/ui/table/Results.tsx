import { useContext } from 'react';
import type { ReactNode } from 'react';
import { SEATS, kindOf, sortTiles, tileName } from '../../core';
import { describeHand, handNotation, handNote } from '../../card';
import type { CardHand } from '../../card/types';
import { ATOMIC_HAND_ID } from '../../engine';
import type { GameResult } from '../../engine/types';
import { Button } from '../kit';
import { Tile } from '../Tile';
import { AssistedContext } from './assisted';
import { useSettled, useTable } from './context';
import { possessive } from './describe';
import { MenuButton } from './Hud';
import { layOutWin, scoreRows, signed } from './outcome';
import type { Win } from './outcome';
import './results.css';

/** The hand as printed on the card, in the card's own colours. */
function Notation({ hand }: { hand: CardHand }) {
  // Joined tokens (2468) stay on one line.
  const words: ReturnType<typeof handNotation>[] = [];
  for (const token of handNotation(hand)) {
    if (token.joined && words.length) words[words.length - 1].push(token);
    else words.push([token]);
  }
  return (
    <p className="tbl-notation">
      {words.map((word, w) => (
        <span key={w}>
          {word.map((token, i) => (
            <span key={i} className={`is-${token.color}`}>
              {token.text}
            </span>
          ))}
        </span>
      ))}
    </p>
  );
}

function WinningHand({ win }: { win: Win }) {
  const { snapshot } = useTable();
  const { exposures } = snapshot.table.seats[win.winner];
  const tiles = [...exposures.flatMap((e) => e.tiles), ...win.racks[win.winner]];
  const groups = layOutWin(win.match, tiles, win.winningTile);
  return (
    <div className="tbl-won" data-anchor="winning-hand" role="group" aria-label="The winning hand">
      {groups.map((group, g) => (
        <span key={g} className="tbl-meld">
          {group.map((tile, i) => (
            <Tile key={i} kind={tile.kind} id={tile.id} className={tile.winning ? 'is-latest' : undefined} hint={tile.winning ? 'the winning tile' : undefined} />
          ))}
        </span>
      ))}
    </div>
  );
}

function howItWasWon(win: Win, names: readonly string[]): string {
  const you = names[win.winner] === 'You';
  if (win.selfDrawn) {
    if (win.winningTile === null) return you ? 'You completed the hand yourself' : `${names[win.winner]} completed the hand alone`;
    return `${names[win.winner]} drew the ${tileName(win.winningTile)}`;
  }
  const from = win.discarder === null ? 'the' : names[win.discarder] === 'You' ? 'your' : possessive(names[win.discarder]);
  return `${names[win.winner]} called ${from}${win.winningTile === null ? ' discard' : ` ${tileName(win.winningTile)}`}`;
}

/** Winning hand, payments, totals and everyone's racks; or the wall game. */
export function Results({ result, onSeeTable, onReview, onExit }: { result: GameResult; onSeeTable: () => void; onReview?: () => void; onExit: () => void }) {
  const { client, snapshot, names, me, passAndPlay } = useTable();
  // 'Next game' can appear under a finger that has just declared Mahjong.
  const settled = useSettled(snapshot.gameNumber);
  const win = result.type === 'mahjong' ? result : null;
  const hand = win && snapshot.card.hands.find((h) => h.id === win.match.handId);
  const section = win && snapshot.card.sections.find((s) => s.id === win.match.section);
  const rows = scoreRows(snapshot, result);
  const assisted = useContext(AssistedContext);

  let heading: ReactNode;
  let detail: string;
  if (win) {
    heading = names[win.winner] === 'You' ? 'Mahjong!' : `${names[win.winner]} wins`;
    detail = howItWasWon(win, names);
  } else {
    heading = 'Wall game';
    detail = result.type === 'wall' && result.reason === 'all-dead' ? 'Every hand is dead, so nobody pays' : 'The wall ran out. Nobody pays';
  }

  return (
    <main className={`tbl tbl-results ui-felt${win ? ' is-win' : ''}`}>
      <div className="tbl-results-scroll">
        <header className="tbl-win">
          <MenuButton />
          <h1>{heading}</h1>
          <p>{detail}</p>
        </header>
        {win && <WinningHand win={win} />}
        <section className="tbl-score" data-anchor="payments">
          {win && (
            <div className="tbl-score-hand">
              <div>
                {hand ? <Notation hand={hand} /> : <p className="tbl-notation">{win.match.handId === ATOMIC_HAND_ID ? 'Seven pairs' : 'Winning hand'}</p>}
                <small>
                  {section ? `${section.name}: ` : ''}
                  {hand ? handNote(hand) || describeHand(hand) : 'house rule'}
                </small>
              </div>
              <b className="ui-num">
                {win.score.base}
                <i>{win.match.concealed ? 'C' : 'X'}</i>
              </b>
            </div>
          )}
          {win?.score.jokerless && <p className="tbl-bonus">No jokers: every payment is doubled</p>}
          <table className="ui-num">
            <thead>
              <tr>
                <th scope="col">Player</th>
                <td>This game</td>
                <td>Total</td>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.seat} className={row.seat === me && !passAndPlay ? 'is-me' : undefined}>
                  <th scope="row">
                    {names[row.seat]}
                    {row.note && <small>{row.note}</small>}
                    {assisted.includes(snapshot.playerAtSeat[row.seat]) && <small>with hints</small>}
                  </th>
                  <td className={row.delta > 0 ? 'is-plus' : undefined}>{signed(row.delta)}</td>
                  <td>{signed(row.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        {onReview && (
          <Button className="tbl-review" icon="bulb" block onClick={() => settled() && onReview()}>
            Review my game
          </Button>
        )}
        <section className="tbl-reveal" aria-label="Everyone’s tiles">
          {SEATS.filter((seat) => seat !== win?.winner).map((seat) => (
            <div key={seat}>
              <h2>{possessive(names[seat])} tiles</h2>
              <span className="tbl-reveal-tiles">
                {snapshot.table.seats[seat].exposures.map((e) => (
                  <span key={e.id} className="tbl-meld">
                    {e.tiles.map((id) => (
                      <Tile key={id} kind={kindOf(id)} id={id} size="xs" flat />
                    ))}
                  </span>
                ))}
                <span className="tbl-meld">
                  {sortTiles(result.racks[seat]).map((id) => (
                    <Tile key={id} kind={kindOf(id)} id={id} size="xs" flat />
                  ))}
                </span>
              </span>
            </div>
          ))}
        </section>
      </div>
      <footer className={`tbl-res-acts${snapshot.canStartNextGame ? '' : ' is-waiting'}`}>
        {!snapshot.canStartNextGame && (
          <p role="status">
            <b>Waiting for the host to deal again</b>
            <span className="tbl-waiting-dots" aria-hidden="true" />
          </p>
        )}
        <Button variant="quiet" onClick={onSeeTable}>
          See the table
        </Button>
        {snapshot.canStartNextGame ? (
          <Button variant="primary" onClick={() => settled() && client.nextGame()}>
            Next game
          </Button>
        ) : (
          <Button variant="quiet" onClick={onExit}>
            Leave the table
          </Button>
        )}
      </footer>
    </main>
  );
}
