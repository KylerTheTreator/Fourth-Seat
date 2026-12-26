/** All lessons, with ticks, "continue" and "I know this". */
import { href } from '../../shared';
import { Icon } from '../../ui';
import { LESSONS } from './lessons';
import { markDone, saveStep, useProgress } from './progress';

export function LessonList() {
  const { done, resume } = useProgress();
  const upNext = LESSONS.find((l) => l.id === resume?.lesson) ?? LESSONS.find((l) => !done.includes(l.id));
  return (
    <div className="tut-screen">
      <div className="tut-felt ui-felt" />
      <main className="tut-list">
        <h1>Learn to play</h1>
        <p className="tut-lead">
          {done.length === 0
            ? 'New to American Mahjong? Ten short lessons, and you play from the fourth one on.'
            : done.length < LESSONS.length
              ? `${done.length} of ${LESSONS.length} lessons done.`
              : 'All lessons done. Replay any of them whenever you like.'}
        </p>
        <ol className="tut-lessons">
          {LESSONS.map((lesson, i) => {
            const ticked = done.includes(lesson.id);
            return (
              <li key={lesson.id} className={ticked ? 'tut-ticked' : undefined}>
                <a className="tut-item" href={href({ name: 'tutorial', lessonId: lesson.id })}>
                  <span className="tut-num" role="img" aria-label={ticked ? 'Done' : `Lesson ${i + 1}`}>
                    {ticked ? <Icon name="check" /> : i + 1}
                  </span>
                  <span className="tut-name">{lesson.title}</span>
                  <span className="tut-goal">{lesson.goal}</span>
                </a>
                <span className="tut-side">
                  {resume?.lesson === lesson.id && (
                    <button type="button" className="tut-skip" onClick={() => saveStep(lesson.id, 0)} aria-label={`Restart ${lesson.title}`}>
                      Restart
                    </button>
                  )}
                  {!ticked && (
                    <button type="button" className="tut-skip" onClick={() => markDone(lesson.id)} aria-label={`Skip ${lesson.title}`}>
                      Skip
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      </main>
      {upNext && (
        <footer className="app-dock">
          <div>
            <a className="ui-btn is-primary is-block" href={href({ name: 'tutorial', lessonId: upNext.id })}>
              {resume?.lesson === upNext.id ? 'Continue' : done.length ? 'Next' : 'Start'}: {upNext.title}
            </a>
          </div>
        </footer>
      )}
    </div>
  );
}
