/** One hand: preview, tap-to-build composer or typed notation, and the hand's settings. */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { handNotation } from '../../card';
import type { Card, CardHand, GroupSize, HandGroup, SuitRef, TilePattern } from '../../card';
import type { TileNumber } from '../../core';
import { CardView } from '../../ui';
import { ScreenHeader } from './parts';
import {
  fromDraft, insertGroup, isNumberTile, nextSuit, removeGroup, replaceGroup, suitOf, toDraft, withSuit,
} from './handDraft';
import type { HandDraft } from './handDraft';
import { MAX_GROUPS, formatHandText, parseHandText } from './quickEntry';
import { LIMITS } from './shape';
import { handProblems, tileCount } from './validation';

const SIZES: readonly [GroupSize, string][] = [
  [1, 'Single'], [2, 'Pair'], [3, 'Pung'], [4, 'Kong'], [5, 'Quint'], [6, 'Sext'],
];
const COLORS: readonly [SuitRef, string, string][] = [
  ['a', '●1', '1st suit colour'],
  ['b', '●2', '2nd suit colour'],
  ['c', '●3', '3rd suit colour'],
  ['bam', 'Bam', 'Bams only'],
  ['crak', 'Crak', 'Craks only'],
  ['dot', 'Dot', 'Dots only'],
];
const START_PRESETS: readonly [string, TileNumber[] | null][] = [
  ['Any', null],
  ['Odd', [1, 3, 5, 7, 9]],
  ['Even', [2, 4, 6, 8]],
];
const ALL_NUMBERS: readonly TileNumber[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const VALUE_STEP = 5;

interface Key {
  label: string;
  name?: string;
  tile: (suit: SuitRef) => TilePattern;
}
const digit = (n: TileNumber): Key => ({ label: String(n), tile: (suit) => ({ t: 'number', suit, n }) });
const wind = (w: 'N' | 'E' | 'W' | 'S', name: string): Key => ({ label: w, name, tile: () => ({ t: 'wind', wind: w }) });
const KEYS: readonly Key[] = [
  digit(1), digit(2), digit(3), digit(4), digit(5),
  digit(6), digit(7), digit(8), digit(9),
  { label: '0', name: 'Zero (white dragon)', tile: () => ({ t: 'zero' }) },
  { label: 'F', name: 'Flower', tile: () => ({ t: 'flower' }) },
  wind('N', 'North'), wind('E', 'East'), wind('W', 'West'), wind('S', 'South'),
  { label: 'D', name: 'Dragon matching the colour', tile: (suit) => ({ t: 'dragon', suit }) },
  { label: 'Red', name: 'Red dragon', tile: () => ({ t: 'dragon', dragon: 'red' }) },
  { label: 'Grn', name: 'Green dragon', tile: () => ({ t: 'dragon', dragon: 'green' }) },
  { label: 'Soap', name: 'White dragon', tile: () => ({ t: 'dragon', dragon: 'white' }) },
];
const ANY_KEYS: readonly Key[] = [
  { label: 'Any D', name: 'Any dragon', tile: () => ({ t: 'dragon', dragon: 'any1' }) },
  { label: 'Any D₂', name: 'A second, different dragon', tile: () => ({ t: 'dragon', dragon: 'any2' }) },
  { label: 'Any W', name: 'Any wind', tile: () => ({ t: 'wind', wind: 'any1' }) },
  { label: 'Any W₂', name: 'A second, different wind', tile: () => ({ t: 'wind', wind: 'any2' }) },
];
const NEWS = ['N', 'E', 'W', 'S'] as const;

/** How a group looks in the strip: the digits as typed, coloured by suit choice. */
function chip(group: HandGroup): { text: string; color: string } {
  const { tile, size } = group;
  const suit = suitOf(tile);
  const color = suit === 'a' || suit === 'bam' ? 'cv-suit1' : suit === 'b' || suit === 'crak' ? 'cv-suit2' : suit ? 'cv-suit3' : 'cv-neutral';
  if (isNumberTile(tile) && typeof tile.n !== 'number') {
    const unit = tile.n.v + (tile.n.plus ? `${tile.n.plus > 0 ? '+' : ''}${tile.n.plus}` : '');
    return { text: size === 1 ? unit : `${unit} ×${size}`, color };
  }
  if (tile.t === 'dragon' && 'dragon' in tile) {
    const names = { red: 'Red', green: 'Grn', white: 'Soap', any1: 'AnyD', any2: 'AnyD₂', any3: 'AnyD₃' } as const;
    return { text: `${names[tile.dragon]} ×${size}`, color };
  }
  if (tile.t === 'wind' && tile.wind.length > 1) {
    return { text: `Wind${tile.wind === 'any1' ? '' : tile.wind.slice(3)} ×${size}`, color };
  }
  const token = handNotation({ id: 'chip', section: '', value: 1, concealed: false, groups: [{ size, tile }] })[0];
  return { text: token.text, color };
}

export interface HandEditorProps {
  card: Card;
  hand: CardHand;
  position: { index: number; count: number };
  /** Keyboard entry rather than the tile keys; kept by the parent so it lasts from hand to hand. */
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
  onDuplicate: () => void;
  onMove: (step: -1 | 1) => void;
  onDelete: () => void;
}

export function HandEditor(props: HandEditorProps) {
  const { card, hand, position, typing, onChange, onTyping: setTyping } = props;
  const [draft, setDraft] = useState<HandDraft>(() => toDraft(hand));
  const [selected, setSelected] = useState<number | null>(null);
  const [size, setSize] = useState<GroupSize>(3);
  const [color, setColor] = useState<SuitRef>('a');
  /** The text box while the player is in it; null = show the hand as text. */
  const [text, setText] = useState<string | null>(null);

  // A new hand starts at the top, wherever the last one was scrolled to.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const { groups } = draft;
  const current = selected !== null ? groups[selected] : undefined;
  const count = tileCount(draft);
  const problems = handProblems(hand);
  const parsed = text === null ? null : parseHandText(text);
  const shownText = text ?? formatHandText(groups);

  const update = (next: Partial<HandDraft>, tag?: string) => {
    const merged = { ...draft, ...next };
    setDraft(merged);
    onChange(fromDraft(hand, merged), tag);
  };
  const setGroups = (next: HandGroup[]) => {
    setText(null);
    update({ groups: next });
  };

  const press = (key: Key) => {
    const tile = key.tile(color);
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
    if (selected !== index) {
      setSelected(index);
      setSize(group.size);
      const suit = suitOf(group.tile);
      if (suit) setColor(suit);
      return;
    }
    const suit = suitOf(group.tile);
    if (suit) pressColor(nextSuit(suit));
    else setSelected(null);
  };
  const backspace = () => {
    if (!groups.length) return;
    const index = selected ?? groups.length - 1;
    setSelected(null);
    setGroups(removeGroup(groups, index));
  };

  const patchHand = (patch: Partial<CardHand>, tag?: string) => onChange({ ...hand, ...patch }, tag);
  const setValue = (value: number, tag?: string) =>
    patchHand({ value: Math.min(LIMITS.value, Math.max(1, Math.round(value) || 1)) }, tag);
  const section = card.sections.find((s) => s.id === hand.section);
  const startsKey = JSON.stringify(draft.starts);

  return (
    <main className="cards-screen cards-hand-screen cv-suits">
      <ScreenHeader back="List" onBack={props.onList} title={`${section?.name ?? ''} ${position.index + 1}/${position.count}`}>
        {props.undoButton}
      </ScreenHeader>
      {props.notice}

      <div className="cards-preview">
        {groups.length ? (
          <CardView card={{ ...card, sections: section ? [section] : [], hands: [hand] }} expandable={false} />
        ) : (
          <p className="cards-hint">The hand appears here as you build it.</p>
        )}
      </div>

      <div className="cards-row">
        <strong className={count === 14 ? 'cards-count cards-count-ok' : 'cards-count'}>{count}/14</strong>
        <span className="cards-grow cards-problem" role="status">
          {problems[0]?.message ?? '✓ Ready'}
        </span>
        <button
          type="button"
          className="cards-btn"
          aria-pressed={draft.anyNumbers}
          onClick={() => update({ anyNumbers: !draft.anyNumbers })}
        >
          Any numbers
        </button>
      </div>
      {draft.anyNumbers && (
        <div className="cards-starts">
          <span className="cards-hint">Run or like numbers. Lowest number:</span>
          <div className="cards-row cards-wrap">
            {START_PRESETS.map(([label, starts]) => (
              <button
                key={label}
                type="button"
                className="cards-btn"
                aria-pressed={startsKey === JSON.stringify(starts)}
                onClick={() => update({ starts })}
              >
                {label}
              </button>
            ))}
            {ALL_NUMBERS.map((n) => {
              const on = draft.starts?.includes(n) ?? false;
              return (
                <button
                  key={n}
                  type="button"
                  className="cards-btn cards-start"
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

      <div className="cards-strip" aria-label="Groups in this hand">
        {groups.map((group, i) => {
          const look = chip(group);
          return (
            <button
              key={i}
              type="button"
              className={`cards-group${group.joined ? ' cards-group-joined' : ''}`}
              aria-pressed={selected === i}
              onClick={() => select(i)}
            >
              <span className={look.color}>{look.text}</span>
            </button>
          );
        })}
        {groups.length === 0 && <span className="cards-hint">Pick a size, then tap tiles.</span>}
      </div>

      {current && (
        <div className="cards-row cards-wrap cards-selected">
          <span className="cards-hint cards-grow">Editing group {selected! + 1}. Tap it again to change colour.</span>
          {selected! > 0 && (
            <button
              type="button"
              className="cards-btn"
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
          <button type="button" className="cards-btn" onClick={() => setSelected(null)}>
            Done
          </button>
        </div>
      )}

      <div className="cards-row">
        <button type="button" className="cards-btn cards-grow" aria-pressed={!typing} onClick={() => setTyping(false)}>
          Tap tiles
        </button>
        <button type="button" className="cards-btn cards-grow" aria-pressed={typing} onClick={() => setTyping(true)}>
          Type it
        </button>
        <button type="button" className="cards-btn" aria-label="Delete group" disabled={!groups.length} onClick={backspace}>
          ⌫
        </button>
      </div>

      {(!typing || (current && suitOf(current.tile))) && (
        <div className="cards-sizes" role="group" aria-label="Suit colour">
          {COLORS.map(([value, label, name], i) => (
            <button
              key={value}
              type="button"
              className={`cards-key ${i < 3 ? `cv-suit${i + 1} cards-dot` : 'cards-exact'}`}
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
          className="cards-column"
          onSubmit={(e) => {
            e.preventDefault();
            if (parsed === null || parsed.ok) props.onNext();
          }}
        >
          <input
            className="cards-input cards-notation"
            aria-label="Hand as text"
            placeholder="FF 2222 44 6666 88"
            autoFocus
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="next"
            value={shownText ?? ''}
            onChange={(e) => {
              setText(e.target.value);
              setSelected(null);
              const result = parseHandText(e.target.value);
              if (result.ok) update({ groups: result.groups }, 'text');
            }}
            onBlur={() => parsed?.ok && setText(null)}
          />
          {parsed && !parsed.ok && (
            <p className="cards-problem" role="alert">
              {parsed.error}
            </p>
          )}
          {shownText === null && <p className="cards-hint">This hand cannot be shown as text; typing replaces it.</p>}
          <p className="cards-hint">
            F flower · 0 zero · N E W S · D dragon · R G H red, green, soap. After a group: b or c for another suit, * for
            any wind or dragon (WWW* DD*2). Or tap a group above to recolour it.
          </p>
        </form>
      ) : (
        <div className="cards-composer">
          <div className="cards-sizes" role="group" aria-label="Group size">
            {SIZES.map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="cards-key cards-size"
                aria-pressed={size === value}
                onClick={() => pressSize(value)}
              >
                <b>{value}</b>
                <small>{label}</small>
              </button>
            ))}
          </div>
          <div className="cards-keys">
            {KEYS.map((key) => (
              <button
                key={key.label}
                type="button"
                className={`cards-key ${suitOf(key.tile(color)) ? chip({ size: 1, tile: key.tile(color) }).color : ''}`}
                aria-label={key.name}
                disabled={!current && groups.length >= MAX_GROUPS}
                onClick={() => press(key)}
              >
                {key.label}
              </button>
            ))}
            <button
              type="button"
              className="cards-key"
              aria-label="North East West South singles"
              disabled={groups.length + NEWS.length > MAX_GROUPS}
              onClick={pressNews}
            >
              NEWS
            </button>
            {ANY_KEYS.map((key) => (
              <button
                key={key.label}
                type="button"
                className="cards-key cards-any"
                aria-label={key.name}
                disabled={!current && groups.length >= MAX_GROUPS}
                onClick={() => press(key)}
              >
                {key.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <label className="cards-label">
        Note (optional)
        <input
          className="cards-input"
          maxLength={LIMITS.note}
          value={hand.note ?? ''}
          placeholder="e.g. Any 2 suits"
          onChange={(e) => patchHand({ note: e.target.value || undefined }, 'note')}
        />
      </label>
      <label className="cards-label">
        Section
        <select className="cards-input" value={hand.section} onChange={(e) => patchHand({ section: e.target.value })}>
          {card.sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name || 'Unnamed section'}
            </option>
          ))}
        </select>
      </label>
      <div className="cards-actions">
        <button type="button" className="cards-btn" onClick={props.onDuplicate}>
          Duplicate (“-or-”)
        </button>
        <button type="button" className="cards-btn" disabled={position.index === 0} onClick={() => props.onMove(-1)}>
          ↑ Earlier
        </button>
        <button
          type="button"
          className="cards-btn"
          disabled={position.index === position.count - 1}
          onClick={() => props.onMove(1)}
        >
          ↓ Later
        </button>
        <button type="button" className="cards-btn cards-btn-danger" onClick={props.onDelete}>
          Delete hand
        </button>
      </div>

      <footer className="cards-footer">
        <button
          type="button"
          className="cards-btn"
          aria-label="Previous hand"
          disabled={!props.onPrevious}
          onClick={props.onPrevious}
        >
          ‹
        </button>
        <button
          type="button"
          className="cards-btn cards-xc"
          aria-label={hand.concealed ? 'Concealed. Tap for exposed' : 'Exposed. Tap for concealed'}
          onClick={() => patchHand({ concealed: !hand.concealed })}
        >
          {hand.concealed ? 'C' : 'X'}
        </button>
        <div className="cards-value">
          <button type="button" className="cards-btn" aria-label="Lower value" onClick={() => setValue(hand.value - VALUE_STEP)}>
            −
          </button>
          <input
            className="cards-input"
            aria-label="Value"
            inputMode="numeric"
            value={hand.value}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setValue(Number(e.target.value.replace(/\D/g, '')), 'value')}
          />
          <button type="button" className="cards-btn" aria-label="Higher value" onClick={() => setValue(hand.value + VALUE_STEP)}>
            +
          </button>
        </div>
        <button type="button" className="cards-btn cards-btn-main cards-grow" onClick={props.onNext}>
          {position.index < position.count - 1 ? 'Next ›' : '+ Next hand'}
        </button>
      </footer>
    </main>
  );
}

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
  const shift = (step: number) =>
    variable && onChange({ ...tile, n: { v: variable.v, plus: Math.max(-8, Math.min(8, plus + step)) } });
  return (
    <>
      <select
        className="cards-input cards-numkind"
        aria-label="Number type"
        value={variable?.v ?? 'fixed'}
        onChange={(e) => {
          const v = e.target.value;
          if (v === 'x' || v === 'y') onChange({ ...tile, n: { v, plus } });
          else onChange({ ...tile, n: Math.min(9, Math.max(1, plus + 1)) as TileNumber });
        }}
      >
        <option value="fixed">Fixed number</option>
        <option value="x">Any (x)</option>
        <option value="y">Another (y)</option>
      </select>
      {variable && (
        <>
          <button type="button" className="cards-btn" aria-label="Offset down" onClick={() => shift(-1)}>
            −1
          </button>
          <button type="button" className="cards-btn" aria-label="Offset up" onClick={() => shift(1)}>
            +1
          </button>
        </>
      )}
    </>
  );
}
