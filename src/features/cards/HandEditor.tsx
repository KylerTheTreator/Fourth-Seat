/** One hand: what it looks like, the tile keys or a text line to enter it, and its points. */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { handNotation, handNote } from '../../card';
import type { Card, CardHand, DragonVar, GroupSize, HandGroup, SuitRef, TilePattern, WindVar } from '../../card';
import type { TileNumber } from '../../core';
import { Button, Icon, IconButton, ListRow, SegmentedControl, Sheet, Toggle } from '../../ui';
import { HandTiles } from '../../ui/cardview/CardView';
import { Hint, Page } from './parts';
import {
  fromDraft, insertGroup, isNumberTile, nextSuit, removeGroup, replaceGroup, suitOf, toDraft, withSuit,
} from './handDraft';
import type { HandDraft } from './handDraft';
import { parseHandLine } from './cardText';
import { MAX_GROUPS, formatHandText } from './quickEntry';
import { LIMITS } from './shape';
import { SyntaxHelp } from './SyntaxHelp';
import { handProblems, tileCount } from './validation';

const SIZES: readonly [GroupSize, string][] = [
  [1, 'Single'], [2, 'Pair'], [3, 'Pung'], [4, 'Kong'], [5, 'Quint'], [6, 'Sextet'],
];
const COLORS: readonly [SuitRef, string, string][] = [
  ['a', 'Suit 1', 'First suit'],
  ['b', 'Suit 2', 'Second suit'],
  ['c', 'Suit 3', 'Third suit'],
  ['bam', 'Bam', 'Bams only'],
  ['crak', 'Crak', 'Craks only'],
  ['dot', 'Dot', 'Dots only'],
];
const STARTS: readonly [string, TileNumber[] | null][] = [
  ['Any', null],
  ['Odd', [1, 3, 5, 7, 9]],
  ['Even', [2, 4, 6, 8]],
];
const ALL_NUMBERS: readonly TileNumber[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const VALUE_STEP = 5;

interface Key {
  label: string;
  /** For screen readers, when the label is not enough. */
  name?: string;
  tile: TilePattern | 'anyWind' | 'anyDragon' | 'suitDragon' | TileNumber;
}
const wind = (w: 'N' | 'E' | 'W' | 'S', name: string): Key => ({ label: w, name, tile: { t: 'wind', wind: w } });
const digit = (n: TileNumber): Key => ({ label: String(n), tile: n });
const KEYS: readonly (Key | 'news' | 'delete')[] = [
  digit(1), digit(2), digit(3), digit(4), digit(5), digit(6),
  digit(7), digit(8), digit(9),
  { label: '0', name: 'Zero, a soap', tile: { t: 'zero' } },
  { label: 'F', name: 'Flower', tile: { t: 'flower' } },
  { label: 'D', name: 'Dragon of this suit', tile: 'suitDragon' },
  wind('N', 'North'), wind('E', 'East'), wind('W', 'West'), wind('S', 'South'),
  'news',
  { label: 'Any W', name: 'Any wind', tile: 'anyWind' },
  { label: 'Red', name: 'Red dragon', tile: { t: 'dragon', dragon: 'red' } },
  { label: 'Grn', name: 'Green dragon', tile: { t: 'dragon', dragon: 'green' } },
  { label: 'Soap', name: 'White dragon', tile: { t: 'dragon', dragon: 'white' } },
  { label: 'Any D', name: 'Any dragon', tile: 'anyDragon' },
  'delete',
];
const NEWS = ['N', 'E', 'W', 'S'] as const;

const isAnyWind = (tile: TilePattern) => tile.t === 'wind' && tile.wind.length > 1;
const isAnyDragon = (tile: TilePattern) => tile.t === 'dragon' && 'dragon' in tile && tile.dragon.startsWith('any');

/** The "any" wind or dragon a key press means: another one than those in the hand, or the next one for `current`. */
function anyTile(kind: 'wind' | 'dragon', groups: readonly HandGroup[], current: HandGroup | undefined): TilePattern {
  const is = kind === 'wind' ? isAnyWind : isAnyDragon;
  const most = kind === 'wind' ? 4 : 3;
  const numberOf = (tile: TilePattern) => Number((tile.t === 'wind' ? tile.wind : (tile as { dragon: string }).dragon).slice(3));
  let n: number;
  if (current && is(current.tile)) n = (numberOf(current.tile) % most) + 1;
  else {
    const used = groups.filter((g) => g !== current && is(g.tile)).map((g) => numberOf(g.tile));
    n = Array.from({ length: most }, (_, i) => i + 1).find((i) => !used.includes(i)) ?? most;
  }
  return kind === 'wind' ? { t: 'wind', wind: `any${n}` as WindVar } : { t: 'dragon', dragon: `any${n}` as DragonVar };
}

/** A group in the strip, with its suit in words; `only`: a real suit, which has to look different from "first suit". */
function groupLook(group: HandGroup): { text: string; color: string; suit?: string; only?: string } {
  const [ref, label, name] = COLORS.find(([value]) => value === suitOf(group.tile)) ?? [];
  return { ...chip(group), suit: name, only: ref && ref.length > 1 ? label : undefined };
}

/** How a group looks in the strip: the digits as typed, coloured by suit choice. */
function chip(group: HandGroup): { text: string; color: string } {
  const { tile, size } = group;
  const suit = suitOf(tile);
  const color = suit === 'a' || suit === 'bam' ? 'cv-suit1' : suit === 'b' || suit === 'crak' ? 'cv-suit2' : suit ? 'cv-suit3' : 'cv-neutral';
  const times = (name: string) => (size === 1 ? name : `${name} ×${size}`);
  if (isNumberTile(tile) && typeof tile.n !== 'number') {
    const { v, plus = 0 } = tile.n;
    return { text: times(plus ? `${v}${plus > 0 ? '+' : '−'}${Math.abs(plus)}` : v), color };
  }
  if (tile.t === 'dragon' && 'dragon' in tile) {
    const names = { red: 'Red', green: 'Green', white: 'Soap', any1: 'Any D', any2: '2nd any D', any3: '3rd any D' } as const;
    return { text: times(names[tile.dragon]), color };
  }
  if (isAnyWind(tile)) {
    const n = (tile as { wind: string }).wind.slice(3);
    return { text: times(n === '1' ? 'Any W' : `${n === '2' ? '2nd' : n === '3' ? '3rd' : '4th'} any W`), color };
  }
  const token = handNotation({ id: 'chip', section: '', value: 1, concealed: false, groups: [{ size, tile }] })[0];
  return { text: token.text, color };
}

export interface HandEditorProps {
  card: Card;
  hand: CardHand;
  position: { index: number; count: number };
  /** The hand above this one in its section. */
  before?: CardHand;
  /** Start a blank hand with "any numbers" on. */
  anyNumbers?: boolean;
  /** A card-wide remark about this hand, such as "written twice". */
  warning?: string;
  /** Text entry rather than the tile keys; kept by the parent so it lasts from hand to hand. */
  typing: boolean;
  onTyping: (typing: boolean) => void;
  undoButton: ReactNode;
  notice: ReactNode;
  /** `tag` groups keystrokes into one undo step. */
  onChange: (hand: CardHand, tag?: string) => void;
  onList: () => void;
  onPrevious?: () => void;
  /** Next hand in the section, or a new one after the last. */
  onNext: () => void;
  /** New hand right after this one. */
  onInsert: () => void;
  nextSection?: { name: string; open: () => void };
  onDuplicate: () => void;
  onMove: (step: -1 | 1) => void;
  onSection: (id: string) => void;
  onDelete: () => void;
}

export function HandEditor(props: HandEditorProps) {
  const { card, hand, position, before, typing, onChange, onTyping: setTyping } = props;
  const [draft, setDraft] = useState<HandDraft>(() => {
    const start = toDraft(hand);
    return hand.groups.length === 0 && props.anyNumbers ? { ...start, anyNumbers: true } : start;
  });
  const [selected, setSelected] = useState<number | null>(null);
  const [size, setSize] = useState<GroupSize>(3);
  const [color, setColor] = useState<SuitRef>('a');
  /** The text box while the player is in it; null = show the hand as text. */
  const [text, setText] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'menu' | 'help' | null>(null);

  // A new hand starts at the top, wherever the last one was scrolled to.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const { groups } = draft;
  const current = selected !== null ? groups[selected] : undefined;
  const count = tileCount(draft);
  const problem = handProblems(hand)[0]?.message ?? props.warning;
  const parsed = text === null ? null : parseHandLine(text);
  const section = card.sections.find((s) => s.id === hand.section);
  const last = position.index === position.count - 1;
  // The number first: long section names get cut off.
  const title = `Hand ${position.index + 1} · ${section?.name || 'Unnamed section'}`;

  const update = (next: Partial<HandDraft>, tag?: string) => {
    const merged = { ...draft, ...next };
    setDraft(merged);
    onChange(fromDraft(hand, merged), tag);
  };
  const setGroups = (next: HandGroup[]) => {
    setText(null);
    update({ groups: next });
  };

  const type = (value: string) => {
    setText(value);
    setSelected(null);
    const line = parseHandLine(value);
    if (!line.ok) return;
    const { groups: tiles, numberIn, ...rest } = line.hand;
    const own = toDraft({ ...hand, groups: tiles, numberIn });
    const placeholders = tiles.some((g) => isNumberTile(g.tile) && typeof g.tile.n !== 'number');
    // Plain digits follow the "any numbers" switch; [any], ~ and ^ in the text decide for themselves.
    const next: HandDraft = placeholders ? own : { ...draft, groups: tiles };
    setDraft(next);
    onChange({ ...fromDraft({ ...hand, numberIn: numberIn ?? hand.numberIn }, next), ...rest }, 'text');
  };

  const press = (key: Key) => {
    let tile: TilePattern;
    if (typeof key.tile === 'number') tile = { t: 'number', suit: color, n: key.tile };
    else if (key.tile === 'suitDragon') tile = { t: 'dragon', suit: color };
    else if (key.tile === 'anyWind') tile = anyTile('wind', groups, current);
    else if (key.tile === 'anyDragon') tile = anyTile('dragon', groups, current);
    else tile = key.tile;
    if (current) setGroups(replaceGroup(groups, selected!, { ...current, tile }));
    else if (groups.length < MAX_GROUPS) setGroups(insertGroup(groups, { size, tile }).groups);
  };
  const pressNews = () => {
    let next = groups;
    let after = selected;
    for (const w of NEWS) {
      const added = insertGroup(next, { size: 1, tile: { t: 'wind', wind: w } }, after);
      next = added.groups;
      after = added.index;
    }
    setSelected(null);
    setGroups(next);
  };
  const pressSize = (value: GroupSize) => {
    setSize(value);
    if (current) setGroups(replaceGroup(groups, selected!, { ...current, size: value }));
  };
  const pressColor = (value: SuitRef) => {
    setColor(value);
    if (current && suitOf(current.tile)) {
      setGroups(replaceGroup(groups, selected!, { ...current, tile: withSuit(current.tile, value) }));
    }
  };
  const select = (index: number) => {
    const group = groups[index];
    const suit = suitOf(group.tile);
    if (selected !== index) {
      setSelected(index);
      setSize(group.size);
      if (suit) setColor(suit);
    } else if (suit) pressColor(nextSuit(suit));
    else setSelected(null);
  };
  const erase = () => {
    if (!groups.length) return;
    const index = selected ?? groups.length - 1;
    setSelected(null);
    setGroups(removeGroup(groups, index));
  };
  const copyBefore = () => {
    if (!before) return;
    const { groups: tiles, numberIn, value, concealed, note } = before;
    const copy: CardHand = { ...hand, groups: tiles, value, concealed };
    if (numberIn) copy.numberIn = numberIn;
    if (note) copy.note = note;
    setDraft(toDraft(copy));
    onChange(copy);
  };

  const patchHand = (patch: Partial<CardHand>, tag?: string) => onChange({ ...hand, ...patch }, tag);
  const colorOf = (key: Key) =>
    typeof key.tile === 'number' || key.tile === 'suitDragon' ? chip({ size: 1, tile: { t: 'number', suit: color, n: 1 } }).color : '';
  const full = !current && groups.length >= MAX_GROUPS;

  return (
    <Page
      title={title}
      onBack={props.onList}
      className="cards-hand-screen cv-suits"
      actions={
        <>
          {props.undoButton}
          <IconButton icon="menu" label="More for this hand" onClick={() => setSheet('menu')} />
        </>
      }
      footer={
        <>
          <IconButton icon="left" label="Previous hand" disabled={!props.onPrevious} onClick={props.onPrevious} />
          <button
            type="button"
            className="cards-xc"
            aria-label={hand.concealed ? 'Concealed. Tap for may call' : 'May call for groups. Tap for concealed'}
            onClick={() => patchHand({ concealed: !hand.concealed })}
          >
            {hand.concealed ? 'C' : 'X'}
            <small>{hand.concealed ? 'concealed' : 'may call'}</small>
          </button>
          <Points value={hand.value} onChange={(value, tag) => patchHand({ value }, tag)} />
          <Button variant="primary" onClick={props.onNext}>
            {last ? 'New hand' : 'Next'}
          </Button>
        </>
      }
    >
      {props.notice}
      <div className="cards-entry">
        <div className="cards-sample cv-paper">
          {groups.length ? (
            <>
              <div className="cards-strip" role="group" aria-label="Groups in this hand">
                {groups.map((group, i) => {
                  const look = groupLook(group);
                  return (
                    <button
                      key={i}
                      type="button"
                      className={group.joined ? 'cards-group is-joined' : 'cards-group'}
                      aria-label={`Group ${i + 1}: ${[look.text, look.suit].filter(Boolean).join(', ')}`}
                      aria-pressed={selected === i}
                      onClick={() => select(i)}
                    >
                      <span className={look.color}>{look.text}</span>
                      {look.only && <small>{look.only}</small>}
                    </button>
                  );
                })}
              </div>
              <HandTiles hand={hand} />
            </>
          ) : (
            <div className="cards-start">
              <p>{typing ? 'Type the hand below.' : 'Pick a size, then tap tiles, group by group.'}</p>
              <div>
                {before && (
                  <button type="button" className="cards-chip" onClick={copyBefore}>
                    Copy the hand above
                  </button>
                )}
                {props.nextSection && (
                  <button type="button" className="cards-chip" onClick={props.nextSection.open}>
                    Go to {props.nextSection.name || 'the next section'} <Icon name="right" />
                  </button>
                )}
              </div>
            </div>
          )}
          {groups.length > 0 && (
            <div className="cards-check" role="status">
              <strong className={count === 14 && !problem ? 'is-ok' : undefined}>
                {count === 14 && !problem && <Icon name="check" />}
                {count}/14
              </strong>
              {problem && count >= 14 ? <span className="cards-problem">{problem}</span> : <span>{handNote(hand)}</span>}
            </div>
          )}
        </div>

        <div className="cards-side">
          {current && (
            <div className="cards-selected">
              <span>Group {selected! + 1}</span>
              {selected! > 0 && (current.size === 1 || current.joined) && (
                <button
                  type="button"
                  className="cards-chip"
                  aria-pressed={!!current.joined}
                  onClick={() => setGroups(replaceGroup(groups, selected!, { ...current, joined: !current.joined }))}
                >
                  No gap
                </button>
              )}
              {isNumberTile(current.tile) && !draft.anyNumbers && (
                <NumberControls
                  tile={current.tile}
                  onChange={(tile) => setGroups(replaceGroup(groups, selected!, { ...current, tile }))}
                />
              )}
              <button type="button" className="cards-chip" onClick={() => setSelected(null)}>
                Done
              </button>
            </div>
          )}

          {(!typing || (current && suitOf(current.tile))) && (
            <div className="cards-keys is-suits" role="group" aria-label="Suit">
              {COLORS.map(([value, label, name], i) => (
                <button
                  key={value}
                  type="button"
                  className={`cards-key is-suit cv-suit${(i % 3) + 1}`}
                  aria-label={name}
                  aria-pressed={color === value}
                  onClick={() => pressColor(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {typing ? (
            <form
              className="cards-typing"
              onSubmit={(e) => {
                e.preventDefault();
                if (parsed === null || parsed.ok) props.onNext();
              }}
            >
              <input
                className="cards-input cards-notation"
                aria-label="Hand as text"
                placeholder="FF 2222 44 6666 88 X 25"
                autoFocus
                autoCapitalize="characters"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="next"
                value={text ?? formatHandText(groups)}
                onChange={(e) => type(e.target.value)}
                onBlur={() => {
                  if (parsed?.ok) setText(null);
                }}
              />
              {parsed && !parsed.ok ? (
                <p className="cards-problem" role="alert">
                  {parsed.error}
                </p>
              ) : (
                <Hint>
                  F flower, D dragon, b and c for the second and third suit. Enter starts the next hand.{' '}
                  <button type="button" className="cards-link" onClick={() => setSheet('help')}>
                    All codes
                  </button>
                </Hint>
              )}
            </form>
          ) : (
            <>
              <div className="cards-keys is-sizes" role="group" aria-label="Group size">
                {SIZES.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className="cards-key is-size"
                    aria-pressed={size === value}
                    onClick={() => pressSize(value)}
                  >
                    {value}
                    <small>{label}</small>
                  </button>
                ))}
              </div>
              <div className="cards-keys is-tiles" role="group" aria-label="Tiles">
                {KEYS.map((key) => {
                  if (key === 'news') {
                    return (
                      <button
                        key={key}
                        type="button"
                        className="cards-key is-word"
                        aria-label="North East West South, one of each"
                        disabled={groups.length + NEWS.length > MAX_GROUPS}
                        onClick={pressNews}
                      >
                        NEWS
                      </button>
                    );
                  }
                  if (key === 'delete') {
                    return (
                      <button
                        key={key}
                        type="button"
                        className="cards-key is-wide is-word"
                        disabled={!groups.length}
                        onClick={erase}
                      >
                        <Icon name="back" /> {current ? 'Remove' : 'Erase'}
                      </button>
                    );
                  }
                  return (
                    <button
                      key={key.label}
                      type="button"
                      className={`cards-key ${key.label.length > 1 ? 'is-word' : ''} ${colorOf(key)}`}
                      aria-label={key.name}
                      disabled={full}
                      onClick={() => press(key)}
                    >
                      {key.label}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <div className="cards-panel">
            <Toggle
              label="Any numbers"
              hint="For runs and like numbers"
              checked={draft.anyNumbers}
              onChange={(anyNumbers) => update({ anyNumbers })}
            />
            {draft.anyNumbers && (
              <div className="cards-starts" role="group" aria-label="Lowest number">
                <span>Lowest number</span>
                <SegmentedControl
                  label="Lowest number"
                  options={STARTS.map(([label]) => ({ value: label, label }))}
                  value={STARTS.find(([, list]) => JSON.stringify(list) === JSON.stringify(draft.starts))?.[0] ?? ''}
                  onChange={(label) => update({ starts: STARTS.find(([l]) => l === label)![1] })}
                />
                <div>
                  {ALL_NUMBERS.map((n) => {
                    const on = draft.starts?.includes(n) ?? false;
                    return (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={on}
                        aria-label={`Lowest number may be ${n}`}
                        onClick={() => {
                          const list = draft.starts ?? [];
                          const next = on ? list.filter((m) => m !== n) : [...list, n].sort((a, b) => a - b);
                          update({ starts: next.length ? next : null });
                        }}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <Button variant="quiet" icon={typing ? 'card' : 'edit'} block onClick={() => setTyping(!typing)}>
            {typing ? 'Use the tile keys' : 'Type it instead'}
          </Button>
        </div>
      </div>

      {sheet === 'menu' && (
        <Sheet open onClose={() => setSheet(null)} title={title}>
          <div className="cards-form">
            <label className="cards-label">
              Note, if the card prints one
              <input
                className="cards-input"
                autoComplete="off"
                maxLength={LIMITS.note}
                value={hand.note ?? ''}
                placeholder={handNote({ ...hand, note: undefined })}
                onChange={(e) => patchHand({ note: e.target.value || undefined }, 'note')}
              />
            </label>
            <label className="cards-label">
              Section
              <select className="cards-input" value={hand.section} onChange={(e) => props.onSection(e.target.value)}>
                {card.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name || 'Unnamed section'}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <ListRow icon="card" title="Duplicate" hint="For an “or” line, or a hand much like this one" trailing="" disabled={!groups.length} onClick={props.onDuplicate} />
          <ListRow icon="plus" title="Insert a new hand after this one" trailing="" disabled={!groups.length} onClick={props.onInsert} />
          <ListRow icon="up" title="Move up" trailing="" disabled={position.index === 0} onClick={() => props.onMove(-1)} />
          <ListRow icon="down" title="Move down" trailing="" disabled={last} onClick={() => props.onMove(1)} />
          <ListRow icon="trash" title="Delete hand" trailing="" danger onClick={props.onDelete} />
        </Sheet>
      )}
      <SyntaxHelp open={sheet === 'help'} onClose={() => setSheet(null)} />
    </Page>
  );
}

/** Points with steps of five; tap the number to type it. */
function Points({ value, onChange }: { value: number; onChange: (value: number, tag?: string) => void }) {
  /** What is being typed, so that the box may be empty for a moment. */
  const [typed, setTyped] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const set = (next: number, tag?: string) => onChange(Math.min(LIMITS.value, Math.max(1, next)), tag);
  // From 28, one step goes to a round 25 or 30.
  const step = (up: boolean) => set((up ? Math.floor(value / VALUE_STEP) + 1 : Math.ceil(value / VALUE_STEP) - 1) * VALUE_STEP);
  return (
    <div className="cards-points" role="group" aria-label="Points">
      <button type="button" aria-label="Fewer points" onClick={() => step(false)}>
        −
      </button>
      <input
        ref={box}
        aria-label="Points"
        inputMode="numeric"
        enterKeyHint="done"
        maxLength={3}
        value={typed ?? value}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '');
          setTyped(digits);
          if (Number(digits) > 0) set(Number(digits), 'value');
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') box.current?.blur();
        }}
        onBlur={() => setTyped(null)}
      />
      <button type="button" aria-label="More points" onClick={() => step(true)}>
        +
      </button>
    </div>
  );
}

/** For hands with two separate "any" numbers, or a mix of fixed and any: what one group's number means. */
function NumberControls({
  tile,
  onChange,
}: {
  tile: Extract<TilePattern, { t: 'number' }>;
  onChange: (tile: TilePattern) => void;
}) {
  const n = tile.n;
  const variable = typeof n === 'number' ? null : n;
  const plus = variable?.plus ?? 0;
  const place = (v: 'x' | 'y', offset: number) => {
    const to = Math.max(-8, Math.min(8, offset));
    onChange({ ...tile, n: to ? { v, plus: to } : { v } });
  };
  return (
    <>
      <select
        className="cards-input"
        aria-label="Kind of number"
        value={variable?.v ?? 'fixed'}
        onChange={(e) => {
          const v = e.target.value;
          if (v === 'x' || v === 'y') place(v, plus);
          else onChange({ ...tile, n: Math.min(9, Math.max(1, plus + 1)) as TileNumber });
        }}
      >
        <option value="fixed">This number</option>
        <option value="x">Any number (x)</option>
        <option value="y">Another number (y)</option>
      </select>
      {variable && (
        <>
          <button type="button" className="cards-chip" aria-label="One lower" onClick={() => place(variable.v, plus - 1)}>
            −1
          </button>
          <button type="button" className="cards-chip" aria-label="One higher" onClick={() => place(variable.v, plus + 1)}>
            +1
          </button>
        </>
      )}
    </>
  );
}
