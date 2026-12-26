/** The drawings beside a step's text: tiles, groups, the practice card, payments. */
import { analyzeCard } from '../../card';
import type { TileKind } from '../../core';
import { STORAGE_KEYS, loadJson, saveJson, updateSettings, useSettings } from '../../shared';
import { Button, CardView, Icon, Tile, Toggle } from '../../ui';
import { TUTORIAL_CARD } from './card';
import type { Glow, Visual } from './lessons';
import { kinds } from './rig';

export interface VisualHandlers {
  glow?: Glow;
  onTile?: (kind: TileKind) => void;
  onHand?: (handId: string) => void;
}

/** 'F F J | 6B? 6B?': groups with a gap between them; '?' tiles are faded. */
function Groups({ groups }: { groups: string }) {
  return (
    <div className="tut-groups">
      {groups.split('|').map((group, i) => (
        <span key={i} className="tut-group">
          {group.trim().split(/\s+/).map((word, j) => {
            const missing = word.endsWith('?');
            const [kind] = kinds(missing ? word.slice(0, -1) : word);
            return (
              <span key={j} className={missing ? 'tut-missing' : undefined}>
                <Tile kind={kind} size="xs" hint={missing ? 'needed' : undefined} />
              </span>
            );
          })}
        </span>
      ))}
    </div>
  );
}

/** The new-game screen remembers its own last choice, so change that one too. */
function setCoach(coach: boolean): void {
  updateSettings({ coach });
  const stored = loadJson(STORAGE_KEYS.newGame);
  if (stored && typeof stored === 'object') saveJson(STORAGE_KEYS.newGame, { ...stored, coach });
}

function CoachSwitch() {
  const { coach } = useSettings();
  return (
    <div className="tut-slip">
      <Toggle label="Coach hints" hint="Tips while you play. Change it any time in Settings" checked={coach} onChange={setCoach} />
    </div>
  );
}

function CardPart({ visual, glow, onHand }: VisualHandlers & { visual: Extract<Visual, { type: 'card' }> }) {
  const hands = visual.hands ? TUTORIAL_CARD.hands.filter((h) => visual.hands!.includes(h.id)) : TUTORIAL_CARD.hands;
  const card = { ...TUTORIAL_CARD, hands };
  return (
    <div className="tut-card">
      <CardView
        card={card}
        expandable={false}
        highlight={glow?.hands}
        analysis={visual.rack ? analyzeCard(card, kinds(visual.rack), []) : undefined}
        onSelectHand={onHand && ((hand) => onHand(hand.id))}
      />
      {visual.none && onHand && (
        <Button block onClick={() => onHand('none')}>
          {visual.none}
        </Button>
      )}
    </div>
  );
}

function One({ visual, glow, onTile, onHand }: VisualHandlers & { visual: Visual }) {
  switch (visual.type) {
    case 'tiles': {
      const lit = kinds(glow?.tiles ?? '');
      return (
        <div className="tut-tiles">
          {kinds(visual.tiles).map((kind, i) => (
            <Tile key={i} kind={kind} size="md" highlighted={!!onTile && lit.includes(kind)} dimmed={lit.length > 0 && !lit.includes(kind)} onClick={onTile && (() => onTile(kind))} />
          ))}
        </div>
      );
    }
    case 'groups':
      return (
        <figure className="tut-figure">
          <Groups groups={visual.groups} />
          {visual.caption && <figcaption>{visual.caption}</figcaption>}
        </figure>
      );
    case 'card':
      return <CardPart visual={visual} glow={glow} onHand={onHand} />;
    case 'legend':
      return (
        <dl className="tut-legend tut-slip">
          {[['F', 'Flower'], ['D', 'Dragon. In a suit’s colour: the one that matches that suit. In black: see the note'], ['N E W S', 'the winds'], ['0', 'Soap'], ['X', 'you may also collect discards'], ['C', 'concealed: a discard only to win']].map(([sign, means]) => (
            <div key={sign}>
              <dt>{sign}</dt>
              <dd>{means}</dd>
            </div>
          ))}
        </dl>
      );
    case 'examples':
      return (
        <ul className="tut-examples tut-slip">
          {visual.rows.map((row) => (
            <li key={row.groups} className={row.ok ? 'tut-ok' : 'tut-bad'}>
              <span className="tut-mark" role="img" aria-label={row.ok ? 'Yes' : 'No'}>
                <Icon name={row.ok ? 'check' : 'close'} />
              </span>
              <Groups groups={row.groups} />
              <span>{row.text}</span>
            </li>
          ))}
        </ul>
      );
    case 'pay':
      return (
        <figure className="tut-figure tut-pay tut-slip">
          {visual.caption && <figcaption>{visual.caption}</figcaption>}
          <ul>
            {visual.rows.map((row) => (
              <li key={row.who}>
                <span>{row.who}</span>
                {row.note && <small>{row.note}</small>}
                <b className={row.amount.startsWith('+') ? 'tut-plus' : undefined}>{row.amount}</b>
              </li>
            ))}
          </ul>
        </figure>
      );
    case 'coach':
      return <CoachSwitch />;
  }
}

export function Visuals({ show, ...handlers }: VisualHandlers & { show: readonly Visual[] }) {
  return show.map((visual, i) => <One key={`${visual.type}${i}`} visual={visual} {...handlers} />);
}
