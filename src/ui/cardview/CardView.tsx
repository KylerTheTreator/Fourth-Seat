import { useState } from 'react';
import type { Card, CardHand } from '../../card';
import { Tile } from '../Tile';
import { exampleGroups, handNote, handTokens } from './notation';
import './CardView.css';

export interface CardViewProps {
  card: Card;
  /** Hand ids to emphasise, e.g. the winning hand or the coach's best matches. */
  highlight?: string[];
  /** Hand ids to grey out, e.g. hands no longer possible. */
  dimmed?: string[];
  onSelectHand?: (hand: CardHand) => void;
  /** Tiles still missing per hand id (HandAnalysis.distance), shown as a badge. */
  tilesAway?: Readonly<Record<string, number>>;
  /** Show section filter buttons above the card. */
  filterable?: boolean;
  /** Tapping a hand opens its example tiles. Default true. */
  expandable?: boolean;
}

/** The coloured notation of one hand, e.g. FF 2222 44 6666 88. */
export function HandNotationLine({ hand }: { hand: CardHand }) {
  const tokens = handTokens(hand);
  return (
    <span className="cv-notation">
      {tokens.map((token, i) => (
        <span key={i} className={`cv-token cv-${token.color}${token.joined ? ' cv-joined' : ''}`}>
          {token.joined || i === 0 ? '' : ' '}
          {token.text}
        </span>
      ))}
    </span>
  );
}

function HandDetail({ hand }: { hand: CardHand }) {
  const groups = exampleGroups(hand);
  const note = handNote(hand);
  const jokers = hand.groups.some((g) => g.size >= 3);
  return (
    <div className="cv-detail">
      {note && <p className="cv-detail-note">{note}</p>}
      <div className="cv-tiles" aria-label="Example tiles">
        {groups.map((group, i) => (
          <span key={i} className="cv-tile-group">
            {group.map((kind, j) => (
              <Tile key={j} kind={kind} size="sm" className="cv-tile" />
            ))}
          </span>
        ))}
      </div>
      <p className="cv-detail-rules">
        {hand.concealed ? 'Concealed: no calls except for Mahjong.' : 'Exposed: you may call for groups.'}{' '}
        {jokers ? 'Jokers can fill groups of 3 or more.' : 'No jokers.'} Example only: colours mean suits.
      </p>
    </div>
  );
}

/** Read-only paper-style card, shared by table, library, editor and tutorial. Owner: Card editor team. */
export function CardView({
  card,
  highlight,
  dimmed,
  onSelectHand,
  tilesAway,
  filterable = false,
  expandable = true,
}: CardViewProps) {
  const [filter, setFilter] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const used = card.sections
    .map((section) => ({ section, hands: card.hands.filter((h) => h.section === section.id) }))
    .filter((s) => s.hands.length > 0);
  const active = used.some((s) => s.section.id === filter) ? filter : null;
  const shown = active ? used.filter((s) => s.section.id === active) : used;
  const tappable = expandable || !!onSelectHand;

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
      {used.length === 0 && <p className="cv-empty">No hands on this card yet.</p>}
      {shown.map(({ section, hands }) => (
        <div key={section.id} className="cv-section">
          <h3 className="cv-heading">{section.name}</h3>
          <ul className="cv-hands">
            {hands.map((hand) => {
              const open = expandable && openId === hand.id;
              const away = tilesAway?.[hand.id];
              const note = handNote(hand);
              const isDimmed = dimmed?.includes(hand.id);
              const classes = ['cv-hand'];
              if (highlight?.includes(hand.id)) classes.push('cv-highlight');
              if (isDimmed) classes.push('cv-dimmed');
              const body = (
                <>
                  <HandNotationLine hand={hand} />
                  <span className="cv-score">
                    <span className="cv-type" title={hand.concealed ? 'Concealed' : 'Exposed'}>
                      {hand.concealed ? 'C' : 'X'}
                    </span>{' '}
                    {hand.value}
                  </span>
                  <span className="cv-note">{note}</span>
                  {away !== undefined && !isDimmed && (
                    <span className="cv-away">{away === 0 ? 'Mahjong' : `${away} away`}</span>
                  )}
                  {isDimmed && <span className="cv-away">not possible</span>}
                </>
              );
              return (
                <li key={hand.id}>
                  {tappable ? (
                    <button
                      type="button"
                      className={classes.join(' ')}
                      aria-expanded={expandable ? open : undefined}
                      onClick={() => {
                        if (expandable) setOpenId(open ? null : hand.id);
                        onSelectHand?.(hand);
                      }}
                    >
                      {body}
                    </button>
                  ) : (
                    <div className={classes.join(' ')}>{body}</div>
                  )}
                  {open && <HandDetail hand={hand} />}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
