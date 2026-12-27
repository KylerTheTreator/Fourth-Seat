import { useEffect, useMemo, useState } from 'react';
import type { GameReplay, PlayerIndex } from '../../session';
import { Button, ScreenHeader, SegmentedControl } from '../../ui';
import { analyse } from './analyse';
import { findReplay, noteScore } from './records';
import { runInSlices } from './slices';
import { Steps } from './Steps';
import { Summary } from './Summary';
import type { Review } from './types';
import './review.css';

/** Reviews made since the app was opened, so that coming back to one does not take time again. */
const made = new Map<string, Review>();

type Work = { state: 'working'; progress: number } | { state: 'done'; review: Review } | { state: 'failed' };

function useReview(replay: GameReplay | null, player: PlayerIndex): Work {
  const [work, setWork] = useState<Work>({ state: 'working', progress: 0 });
  useEffect(() => {
    if (!replay) return;
    const key = `${replay.id}/${player}`;
    const known = made.get(key);
    if (known) return setWork({ state: 'done', review: known });
    setWork({ state: 'working', progress: 0 });
    return runInSlices(
      analyse(replay, player),
      (progress) => setWork({ state: 'working', progress }),
      (review) => {
        made.set(key, review);
        noteScore(replay.id, player, review.accuracy);
        setWork({ state: 'done', review });
      },
      (error) => {
        console.warn(error);
        setWork({ state: 'failed' });
      },
    );
  }, [replay, player]);
  return work;
}

export function ReviewScreen({ id, onBack }: { id: string; onBack: () => void }) {
  const replay = useMemo(() => findReplay(id), [id]);
  const people = useMemo(() => (replay?.players ?? []).flatMap((p, i) => (p.kind === 'human' ? [{ value: i as PlayerIndex, label: p.name }] : [])), [replay]);
  const [player, setPlayer] = useState<PlayerIndex>(people[0]?.value ?? 0);
  const work = useReview(replay, player);
  /** The move on screen; null = the summary. */
  const [at, setAt] = useState<number | null>(null);

  if (!replay || work.state === 'failed') {
    return (
      <div className="rev ui-felt">
        <ScreenHeader title="Review" onBack={onBack} />
        <main className="rev-empty">
          <h2>This game cannot be reviewed</h2>
          <p>{replay ? 'It was played with another version of the app, and the rules have changed since.' : 'Only the last ten finished games on this device are kept.'}</p>
          <Button variant="primary" onClick={onBack}>
            Go back
          </Button>
        </main>
      </div>
    );
  }
  if (work.state === 'working') {
    return (
      <div className="rev ui-felt">
        <ScreenHeader title="Review" onBack={onBack} />
        <main className="rev-empty">
          <h2>Going over your game</h2>
          <div className="rev-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(work.progress * 100)} aria-label="Going over your game">
            <i style={{ width: `${Math.max(4, work.progress * 100)}%` }} />
          </div>
          <p>Comparing each of your moves with what a strong player would have done.</p>
        </main>
      </div>
    );
  }
  const { review } = work;
  if (at !== null && review.moves[at]) {
    return <Steps review={review} at={at} onMove={setAt} onSummary={() => setAt(null)} />;
  }
  return (
    <Summary
      review={review}
      onBack={onBack}
      onStep={setAt}
      players={
        people.length > 1 && (
          <SegmentedControl
            label="Whose game"
            options={people}
            value={player}
            onChange={(next) => setPlayer(next)}
          />
        )
      }
    />
  );
}
