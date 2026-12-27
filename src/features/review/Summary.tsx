import type { ReactNode } from 'react';
import { Button, HandNotationLine, Icon, ScreenHeader } from '../../ui';
import { RATING_NAMES, RATING_PLURALS, RatingMark } from './ratings';
import { Timeline } from './Timeline';
import { RATINGS } from './types';
import type { Part, Review } from './types';

const PARTS: readonly [Part, string][] = [['charleston', 'Charleston'], ['discards', 'Your turns'], ['calls', 'Calls']];

function verdictOn(accuracy: number): string {
  if (accuracy >= 95) return 'You played like an expert.';
  if (accuracy >= 88) return 'A strong game with few slips.';
  if (accuracy >= 78) return 'A solid game with some moves to improve.';
  if (accuracy >= 65) return 'Good moves and costly ones in turn.';
  if (accuracy >= 45) return 'Plenty to learn from here.';
  return 'Many of these moves worked against your hand.';
}

export function Summary({ review, players, onBack, onStep }: { review: Review; players: ReactNode; onBack: () => void; onStep: (move: number) => void }) {
  const { accuracy, counts, moves, key, tips, parts, closest, won } = review;
  const shown = RATINGS.filter((r) => counts[r] > 0 || (r !== 'missedCall' && r !== 'missedWin'));
  return (
    <div className="rev ui-felt">
      <ScreenHeader title="Review" onBack={onBack} />
      <main className="rev-main">
        {players}
        <section className="rev-paper rev-score">
          <div className="rev-accuracy">
            <b className="ui-num">{accuracy}</b>
            <span>out of 100</span>
          </div>
          <div>
            <h2>{review.headline}</h2>
            <p>{verdictOn(accuracy)}</p>
          </div>
          <dl className="rev-parts">
            {PARTS.map(([part, name]) => (
              <div key={part}>
                <dt>{name}</dt>
                <dd className="ui-num">{parts[part] ?? '–'}</dd>
                <i aria-hidden="true">
                  <i style={{ width: `${parts[part] ?? 0}%` }} />
                </i>
              </div>
            ))}
          </dl>
        </section>

        <section className="rev-paper">
          <h2>Your {moves.length} decisions</h2>
          <Timeline moves={moves} at={null} onPick={onStep} />
          <ul className="rev-counts">
            {shown.map((rating) => (
              <li key={rating} className={counts[rating] === 0 ? 'is-none' : undefined}>
                <RatingMark rating={rating} />
                {RATING_PLURALS[rating]}
                <b className="ui-num">{counts[rating]}</b>
              </li>
            ))}
          </ul>
        </section>

        {key.length > 0 && (
          <section className="rev-paper">
            <h2>Key moments</h2>
            <ul className="rev-key">
              {key.map(({ move, bad }) => (
                <li key={move}>
                  <button type="button" onClick={() => onStep(move)}>
                    <RatingMark rating={moves[move].rating} />
                    <span>
                      <b>{moves[move].did}</b>
                      <small>
                        {moves[move].moment}. {bad ? `${RATING_NAMES[moves[move].rating]}: ${lower(moves[move].better)}` : 'Well found'}
                      </small>
                    </span>
                    <Icon name="right" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="rev-paper">
          <h2>{won ? 'The hand you made' : 'The hand you were closest to'}</h2>
          {closest ? (
            <div className="rev-hand">
              <HandNotationLine hand={closest.plan} />
              <span>{won ? `${closest.value} points` : closest.away === 1 ? 'One tile away at the end' : `${closest.away} tiles away at the end`}</span>
              {!won && <small>Still missing: {closest.needs}</small>}
            </div>
          ) : (
            <p className="rev-hand">No hand on the card could still be made at the end.</p>
          )}
        </section>

        <section className="rev-paper">
          <h2>What to take from this game</h2>
          <ul className="rev-tips">
            {tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </section>
        <p className="rev-note">Moves are rated by what you could see at the time, not by how the tiles fell. “Fine” means that other choices were about as good. The score sets what your moves gave away against what moves at random would have. The advice comes from the Expert player’s way of weighing a hand.</p>
      </main>
      <footer className="rev-dock">
        <Button variant="primary" block onClick={() => onStep(0)}>
          Step through the game
        </Button>
      </footer>
    </div>
  );
}

const lower = (text: string | null): string => (text ? text[0].toLowerCase() + text.slice(1) : '');
