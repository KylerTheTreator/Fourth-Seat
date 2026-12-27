import { Button, Sheet } from '../../ui/kit';

export type GameGoingChoice = 'continue' | 'new' | 'cancel';

/** Asked before a new deal would replace a game that is not over. `line` says which game that is. */
export function GameGoing({ line, onChoose }: { line: string; onChoose: (choice: GameGoingChoice) => void }) {
  return (
    <Sheet
      open
      variant="dialog"
      className="app-choices"
      title="You have a game going"
      onClose={() => onChoose('cancel')}
      footer={
        <>
          <Button variant="primary" onClick={() => onChoose('continue')}>
            Continue that game
          </Button>
          <Button variant="mahjong" onClick={() => onChoose('new')}>
            Start a new one
          </Button>
          <Button onClick={() => onChoose('cancel')}>Cancel</Button>
        </>
      }
    >
      <p>{line}</p>
      <p>Starting a new one throws it away.</p>
    </Sheet>
  );
}
