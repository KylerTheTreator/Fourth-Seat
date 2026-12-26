/** Server-render smoke tests: every screen draws from real data without a browser. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { BUNDLED_CARDS, analyzeCard } from '../../card';
import { EXAMPLE_CARD } from '../../card/fixtures';
import { CardSheet, CardView } from '../../ui';
import { HandEditor } from './HandEditor';
import { ShareDialog } from './ShareDialog';
import { SyntaxHelp } from './SyntaxHelp';
import { TextSheet } from './TextSheet';
import { CardEditorScreen, CardLibraryScreen, ImportCardScreen } from './index';

const noop = () => {};
const text = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&');

describe('card view', () => {
  it('prints sections, notation and values', () => {
    const out = text(renderToStaticMarkup(<CardView card={EXAMPLE_CARD} />));
    for (const part of ['Consecutive Run', 'NEWS', 'FF 222 444 666 888', '25X', '50C']) expect(out).toContain(part);
  });
  it('marks hands for the coach and offers filters in the sheet', () => {
    const html = renderToStaticMarkup(
      <CardSheet card={EXAMPLE_CARD} onClose={noop} highlight={['run-kongs']} dimmed={['news-pairs']} tilesAway={{ 'evens-pungs': 3 }} />,
    );
    expect(html).toContain('cv-highlight');
    expect(html).toContain('cv-dead');
    expect(text(html)).toContain('3 away');
    expect(html).toContain('aria-label="Show section"');
  });
  it('shows analyzer results', () => {
    const analysis = analyzeCard(EXAMPLE_CARD, ['F', 'F', '2B', '2B', '2B'], []);
    const out = text(renderToStaticMarkup(<CardView card={EXAMPLE_CARD} analysis={analysis} />));
    expect(out).toContain('9 away');
  });
});

describe('screens', () => {
  it('draws the text editor and its help', () => {
    const out = text(renderToStaticMarkup(<TextSheet card={EXAMPLE_CARD} draft={null} onDraft={noop} onApply={noop} onClose={noop} />));
    expect(out).toContain('NEWS');
    expect(text(renderToStaticMarkup(<SyntaxHelp open onClose={noop} />))).toContain('[any odd]');
  });
  it('lists the bundled cards', () => {
    const out = text(renderToStaticMarkup(<CardLibraryScreen />));
    expect(out).toContain(BUNDLED_CARDS[0].name);
    expect(out).toContain('Type in a card');
  });
  it('opens a new card, a bundled copy and a missing card', () => {
    vi.stubGlobal('location', { hash: '' });
    expect(text(renderToStaticMarkup(<CardEditorScreen cardId="new" />))).toContain('Singles & Pairs');
    expect(text(renderToStaticMarkup(<CardEditorScreen cardId={BUNDLED_CARDS[0].id} />))).toContain('copy');
    expect(text(renderToStaticMarkup(<CardEditorScreen cardId="user:gone" />))).toContain('Card not found');
    vi.unstubAllGlobals();
  });
  it('draws the hand editor', () => {
    for (const hand of EXAMPLE_CARD.hands) {
      const out = text(
        renderToStaticMarkup(
          <HandEditor
            card={EXAMPLE_CARD}
            hand={hand}
            position={{ index: 0, count: 1 }}
            typing={false}
            onTyping={noop}
            undoButton={null}
            notice={null}
            onChange={noop}
            onList={noop}
            onNext={noop}
            onInsert={noop}
            onSection={noop}
            onDuplicate={noop}
            onMove={noop}
            onDelete={noop}
          />,
        ),
      );
      expect(out).toContain('14/14');
      expect(out).toContain('Any numbers');
    }
  });
  it('draws import and share', () => {
    vi.stubGlobal('location', { href: 'https://example.test/#/cards' });
    expect(text(renderToStaticMarkup(<ImportCardScreen code="" />))).toContain('Paste a card link');
    expect(text(renderToStaticMarkup(<ShareDialog card={EXAMPLE_CARD} onClose={noop} />))).toContain('Copy link');
    vi.unstubAllGlobals();
  });
});
