/** Lessons and in-game coach.  Owner: Tutorial team. */
import { lessonById } from './lessons';
import { LessonList } from './LessonList';
import { LessonScreen } from './LessonScreen';
import './tutorial.css';

export { Coach } from './coach/Coach';
export type { CoachProps } from './coach/Coach';
/** `advise(view, card, nameOf)`: the coach without its panel, for tests and bots-as-helpers. */
export { advise } from './coach/advice';

export function TutorialScreen({ lessonId }: { lessonId?: string }) {
  const lesson = lessonById(lessonId);
  return lesson ? <LessonScreen key={lesson.id} lesson={lesson} /> : <LessonList />;
}
