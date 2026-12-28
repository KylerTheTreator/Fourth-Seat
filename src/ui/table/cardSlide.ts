/**
 * The handle at the edge of the card panel: drag it, tap it, or use the arrow keys. All of it goes past React, so that
 * the panel follows the finger without drawing its fifty hands again.
 *
 * The size reaches the styles (cardpanel.css) through the table screen: --card-size, data-card = full | part, and
 * data-card-move = drag | settle while it moves.
 */
import { cardLimits, loadCardSize, restingSize, saveCardSize, sizeToPx, stepSize } from './cardSize';
import type { CardLimits, CardSize } from './cardSize';

/** As in table.css: there the card lies beside the table, and slides sideways. */
const SIDEWAYS = '(orientation: landscape) and (max-height: 560px)';
/** Less than this is a tap. */
const SLOP = 5;
/** Around the latest discard, in px. */
const MARGIN = 12;
/** What it needs while there is none yet. */
const LATEST = { height: 65, width: 96 };
/** A little longer than the panel takes to settle (--t-quick). */
const SETTLE_MS = 260;

/** Makes `grip` move the card panel it is in. Returns the way to undo it. */
export function slideCard(grip: HTMLElement): () => void {
  const card = grip.closest<HTMLElement>('.tbl-card');
  /** As large as the card can be; the discards lie over the same room. */
  const room = card?.parentElement?.querySelector<HTMLElement>('.tbl-card-room');
  const pool = card?.parentElement?.querySelector<HTMLElement>('.tbl-pool');
  const body = card?.querySelector<HTMLElement>('.ui-sheet-body');
  const screen = card?.closest<HTMLElement>('.tbl-screen');
  if (!card || !room || !pool || !body || !screen) return () => {};
  const media = matchMedia(SIDEWAYS);
  const undo = new AbortController();
  const { signal } = undo;

  let size: CardSize = loadCardSize();
  let limits: CardLimits;
  let px = 0;
  let drag: { from: number; px: number; moved: boolean } | null = null;
  let swallowClick = false;
  let timer = 0;
  /** The hand at the top, while the width changes: it stays there when two columns become one. */
  let held: { hand: Element; top: number } | null = null;
  let width = body.clientWidth;

  const measure = () => {
    const sideways = media.matches;
    const latest = pool.querySelector<HTMLElement>('.tbl-latest');
    limits = cardLimits({
      sideways,
      full: sideways ? room.offsetWidth : room.offsetHeight,
      latest: MARGIN + (sideways ? (latest?.offsetWidth ?? LATEST.width) : (latest?.offsetHeight ?? LATEST.height)),
    });
    grip.setAttribute('aria-orientation', sideways ? 'vertical' : 'horizontal');
  };
  const show = (next: number, full: boolean) => {
    px = next;
    screen.style.setProperty('--card-size', `${px}px`);
    screen.dataset.card = full ? 'full' : 'part';
    const { min, full: max } = limits;
    const share = max > min ? Math.round(((px - min) / (max - min)) * 100) : 100;
    grip.setAttribute('aria-valuenow', String(share));
    grip.setAttribute('aria-valuetext', size === 'full' ? 'Full size' : size === 'short' ? 'Short, with the latest discard in view' : `${share}%`);
  };
  const place = () => {
    measure();
    if (!drag?.moved) show(sizeToPx(size, limits), size === 'full');
  };
  const hold = () => {
    const top = body.getBoundingClientRect().top;
    const hand = body.scrollTop > 0 && [...body.querySelectorAll('.cv-hand')].find((h) => h.getBoundingClientRect().bottom > top + 60);
    held = hand ? { hand, top: hand.getBoundingClientRect().top } : null;
  };
  const move = (next: CardSize) => {
    if (!held) hold();
    size = next;
    saveCardSize(size);
    screen.dataset.cardMove = 'settle';
    place();
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      delete screen.dataset.cardMove;
      held = null;
    }, SETTLE_MS);
  };

  place();
  // Also when the player's strip grows, the phone is turned, or the latest discard takes more room.
  const rooms = new ResizeObserver(place);
  rooms.observe(room);
  const discards = pool.querySelector('.tbl-discards');
  if (discards) rooms.observe(discards);
  const columns = new ResizeObserver(() => {
    if (body.clientWidth === width) return;
    width = body.clientWidth;
    if (held) body.scrollTop += held.hand.getBoundingClientRect().top - held.top;
  });
  columns.observe(body);

  const at = (event: PointerEvent) => (media.matches ? event.clientX : event.clientY);
  grip.addEventListener('pointerdown', (event) => {
    // Resizing is not reading the card: the panel's own listener must not take it for that.
    event.stopPropagation();
    if (!event.isPrimary || event.button !== 0) return;
    grip.setPointerCapture(event.pointerId);
    drag = { from: at(event), px, moved: false };
  }, { signal });
  grip.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const by = at(event) - drag.from;
    if (!drag.moved) {
      if (Math.abs(by) < SLOP) return;
      drag.moved = true;
      clearTimeout(timer);
      hold();
      screen.dataset.cardMove = 'drag';
    }
    show(Math.max(limits.min, Math.min(limits.full, drag.px + by)), false);
  }, { signal });
  // Comes after pointerup and pointercancel alike.
  grip.addEventListener('lostpointercapture', () => {
    const moved = drag?.moved;
    drag = null;
    if (!moved) return;
    swallowClick = true;
    setTimeout(() => (swallowClick = false));
    move(restingSize(px, limits));
  }, { signal });
  const toggle = () => move(size === 'full' ? 'short' : 'full');
  grip.addEventListener('click', () => {
    if (!swallowClick) toggle();
  }, { signal });
  grip.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') move(stepSize(size, -1, limits));
    else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') move(stepSize(size, 1, limits));
    else if (event.key === 'Home') move(restingSize(limits.min, limits));
    else if (event.key === 'End') move('full');
    else if (event.key !== 'Enter' && event.key !== ' ') return;
    else if (!event.repeat) toggle();
    event.preventDefault();
  }, { signal });

  return () => {
    undo.abort();
    rooms.disconnect();
    columns.disconnect();
    clearTimeout(timer);
    screen.style.removeProperty('--card-size');
    delete screen.dataset.card;
    delete screen.dataset.cardMove;
  };
}
