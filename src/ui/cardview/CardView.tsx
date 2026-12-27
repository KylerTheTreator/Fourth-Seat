import { Fragment, memo, useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { handNotation, handNote, handText } from '../../card';
import type { Card, CardHand, HandAnalysis } from '../../card';
import { Icon } from '../kit/Icon';
import { Tile } from '../Tile';
import { laidOutHand } from './layout';
import './CardView.css';

/** Lets the player keep hands at the top of the card. */
export interface CardPins {
  /** Hand ids in the order pinned. */
  ids: readonly string[];
  onToggle: (handId: string) => void;
  onClear: () => void;
}

export interface CardViewProps {
  card: Card;
  /** Hand ids to emphasise, e.g. the winning hand or the coach's best matches. */
  highlight?: string[];
  /** Hand ids to strike through, e.g. hands no longer possible. */
  dimmed?: string[];
  onSelectHand?: (hand: CardHand) => void;
  /**
   * Coach / analyzer results (`analyzeCard` output). Adds "N away" and a progress meter, strikes through impossible
   * hands, and the open hand shows which tiles are still missing.
   */
  analysis?: readonly HandAnalysis[];
  /** Tiles still missing per hand id, for callers without a full analysis. */
  tilesAway?: Readonly<Record<string, number>>;
  /** Show section filter buttons above the card. */
  filterable?: boolean;
  /** Tapping a hand opens its 14 tiles. Default true. */
  expandable?: boolean;
  /** Gives every hand a pin, and the card a "Pinned" group at the top, whatever the filter. */
  pins?: CardPins;
  /** Shown between the pinned hands and the card, while no section filter is on. */
  children?: ReactNode;
}

/** A hand as 14 tiles, one cluster per group; missing ones faded. Nothing for a hand that cannot be built. */
export function HandTiles({ hand, analysis }: { hand: CardHand; analysis?: HandAnalysis }) {
  const laid = laidOutHand(hand, analysis);
  if (!laid.length) return null;
  return (
    <div className="cv-tiles" role="group" aria-label={analysis?.possible ? 'Your tiles for this hand' : 'Example tiles'}>
      {laid.map((group, i) => (
        <span key={i} className={hand.groups[i]?.joined ? 'cv-tile-group cv-joined' : 'cv-tile-group'}>
          {group.map((tile, j) => (
            <span key={j} className={tile.missing ? 'cv-need' : undefined}>
              <Tile kind={tile.kind} size="xs" flat hint={tile.missing ? 'needed' : undefined} />
            </span>
          ))}
        </span>
      ))}
    </div>
  );
}

/** The coloured notation of one hand, e.g. FF 2222 44 6666 88. */
export function HandNotationLine({ hand }: { hand: CardHand }) {
  return (
    <span className="cv-notation">
      {handNotation(hand).map((token, i) => (
        <Fragment key={i}>
          {token.joined || i === 0 ? '' : ' '}
          <span className={`cv-${token.color}`}>{token.text}</span>
        </Fragment>
      ))}
    </span>
  );
}

const BLOCKED: Record<NonNullable<HandAnalysis['blockedBy']>, string> = {
  exposures: 'Your exposed groups do not fit this hand.',
  concealed: 'Concealed hand, and you have exposed a group.',
  tiles: 'A tile it needs is gone.',
};

function HandDetail({ hand, analysis }: { hand: CardHand; analysis?: HandAnalysis }) {
  const jokers = hand.groups.some((g) => g.size >= 3);
  return (
    <div className="cv-detail">
      {analysis?.blockedBy && <p>{BLOCKED[analysis.blockedBy]}</p>}
      <HandTiles hand={hand} analysis={analysis} />
      <p>
        {analysis?.possible ? 'Faded tiles are still needed.' : 'One example of this hand.'}{' '}
        {hand.concealed ? 'Concealed: call only for Mahjong.' : 'X: you may call for groups.'}{' '}
        {jokers ? 'Jokers can fill groups of 3 or more.' : 'No jokers.'}
      </p>
    </div>
  );
}

interface HandRowProps {
  hand: CardHand;
  dead: boolean;
  away?: number;
  highlighted: boolean;
  expandable: boolean;
  open: boolean;
  /** Only for the open hand: it is a new object after every move, and would redraw the whole card. */
  analysis?: HandAnalysis;
  /** Stable, like every other prop of an unchanged hand. Undefined: the hand cannot be tapped. */
  onTap?: (hand: CardHand) => void;
  pinned?: boolean;
  /** Undefined: no pin. Stable. */
  onPin?: (hand: CardHand, button: HTMLElement) => void;
}

/** One line of the card. Redrawn only when something about this hand changes. */
const HandRow = memo(function HandRow(props: HandRowProps) {
  const { hand, dead, away, highlighted, expandable, open, analysis, onTap, pinned = false, onPin } = props;
  const classes = ['cv-hand'];
  if (highlighted) classes.push('cv-highlight');
  if (dead) classes.push('cv-dead');
  if (open) classes.push('cv-open');
  const body = (
    <>
      <HandNotationLine hand={hand} />
      <span className="cv-score">
        {hand.value}
        <span className={hand.concealed ? 'cv-type cv-type-c' : 'cv-type'}>
          <span aria-hidden="true">{hand.concealed ? 'C' : 'X'}</span>
          <span className="ui-sr">{hand.concealed ? 'concealed' : 'may be exposed'}</span>
        </span>
      </span>
      <span className="cv-note">{handNote(hand)}</span>
      {dead ? (
        <span className="cv-away">not possible</span>
      ) : (
        away !== undefined && (
          <>
            <span className={away <= 3 ? 'cv-away cv-near' : 'cv-away'}>{away === 0 ? 'Mahjong' : `${away} away`}</span>
            <span className="cv-meter" aria-hidden="true" style={{ '--have': 14 - away } as CSSProperties} />
          </>
        )
      )}
    </>
  );
  return (
    <li className={onPin && (pinned ? 'cv-pinnable cv-pinned' : 'cv-pinnable')}>
      {onTap ? (
        <button
          type="button"
          className={classes.join(' ')}
          aria-expanded={expandable ? open : undefined}
          onClick={() => onTap(hand)}
        >
          {body}
        </button>
      ) : (
        <div className={classes.join(' ')}>{body}</div>
      )}
      {onPin && (
        <button
          type="button"
          className="cv-pin"
          aria-pressed={pinned}
          aria-label={`Pin ${handText(hand)}`}
          onClick={(event) => onPin(hand, event.currentTarget)}
        >
          <Icon name="pin" />
        </button>
      )}
      {open && <HandDetail hand={hand} analysis={analysis} />}
    </li>
  );
});

function scrollerOf(element: HTMLElement): HTMLElement | null {
  for (let at = element.parentElement; at; at = at.parentElement) {
    if (at.scrollHeight > at.clientHeight && /auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  }
  return null;
}

/** Read-only paper-style card, shared by table, library, editor and tutorial. Owner: Card editor team. */
export const CardView = memo(function CardView({
  card,
  highlight,
  dimmed,
  onSelectHand,
  analysis,
  tilesAway,
  filterable = false,
  expandable = true,
  pins,
  children,
}: CardViewProps) {
  const [filter, setFilter] = useState<string | null>(null);
  /** A pinned hand is on screen twice; only the one tapped opens. */
  const [openKey, setOpenKey] = useState<string | null>(null);
  const analyses = new Map((analysis ?? []).map((a) => [a.handId, a]));

  const used = card.sections
    .map((section) => ({ section, hands: card.hands.filter((h) => h.section === section.id) }))
    .filter((s) => s.hands.length > 0);
  const active = used.some((s) => s.section.id === filter) ? filter : null;
  const shown = active ? used.filter((s) => s.section.id === active) : used;
  const tappable = expandable || !!onSelectHand;
  const tapped = useRef((_hand: CardHand, _key: string) => {});
  tapped.current = (hand, key) => {
    if (expandable) setOpenKey(openKey === key ? null : key);
    onSelectHand?.(hand);
  };
  const onTap = useCallback((hand: CardHand) => tapped.current(hand, `card:${hand.id}`), []);
  const onTapPinned = useCallback((hand: CardHand) => tapped.current(hand, `pin:${hand.id}`), []);

  const pinned = (pins?.ids ?? []).flatMap((id) => card.hands.find((hand) => hand.id === id) ?? []);
  /** The pin just tapped and where it was: the Pinned group grows above it, and the card must not jump. */
  const held = useRef<{ button: HTMLElement; top: number } | null>(null);
  const togglePin = useRef(pins?.onToggle);
  togglePin.current = pins?.onToggle;
  const onPin = useCallback((hand: CardHand, button: HTMLElement) => {
    held.current = { button, top: button.getBoundingClientRect().top };
    togglePin.current?.(hand.id);
  }, []);
  useLayoutEffect(() => {
    const { button, top } = held.current ?? {};
    held.current = null;
    // Unpinned from the Pinned group: that row is gone, and what is below moves up.
    if (!button?.isConnected || top === undefined || button.closest('.cv-pins')) return;
    const moved = button.getBoundingClientRect().top - top;
    if (moved) scrollerOf(button)?.scrollBy({ top: moved, behavior: 'instant' });
  }, [pins?.ids]);

  const row = (hand: CardHand, inPins: boolean) => {
    const open = expandable && openKey === `${inPins ? 'pin' : 'card'}:${hand.id}`;
    const mine = analyses.get(hand.id);
    return (
      <HandRow
        key={hand.id}
        hand={hand}
        dead={mine?.possible === false || !!dimmed?.includes(hand.id)}
        away={mine?.distance ?? tilesAway?.[hand.id]}
        highlighted={!!highlight?.includes(hand.id)}
        expandable={expandable}
        open={open}
        analysis={open ? mine : undefined}
        onTap={tappable ? (inPins ? onTapPinned : onTap) : undefined}
        pinned={!!pins?.ids.includes(hand.id)}
        onPin={pins && onPin}
      />
    );
  };

  return (
    <section className="cv-card" aria-label={card.name}>
      {filterable && used.length > 1 && (
        <div className="cv-filters" role="group" aria-label="Show section">
          <button type="button" className="cv-chip" aria-pressed={!active} onClick={() => setFilter(null)}>
            All
          </button>
          {used.map(({ section }) => (
            <button
              key={section.id}
              type="button"
              className="cv-chip"
              aria-pressed={active === section.id}
              onClick={() => setFilter(active === section.id ? null : section.id)}
            >
              {section.name}
            </button>
          ))}
        </div>
      )}
      {pins && pinned.length > 0 && (
        <div className="cv-paper cv-pins">
          <div className="cv-pins-head">
            <h3 className="cv-heading">Pinned</h3>
            <button type="button" className="cv-unpin" onClick={pins.onClear}>
              Unpin all
            </button>
          </div>
          <ul className="cv-hands">{pinned.map((hand) => row(hand, true))}</ul>
        </div>
      )}
      {!active && children}
      <div className="cv-paper">
        {used.length === 0 && <p className="cv-empty">No hands on this card yet.</p>}
        {shown.map(({ section, hands }) => (
          <div key={section.id} className="cv-section">
            <h3 className="cv-heading">{section.name}</h3>
            <ul className="cv-hands">
              {hands.map((hand) => row(hand, false))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
});
