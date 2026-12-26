import { useEffect, useState } from 'react';
import type { Card } from '../../card';
import { ListRow, Sheet } from '../../ui';
import { formatCardText } from './cardText';
import { Hint, copyText, downloadText } from './parts';
import { cardFileName, encodeCard, shareUrl } from './share';

/** Above this some chat apps cut links short; point people to the file. */
const LONG_LINK = 6000;

export function ShareDialog({ card, onClose }: { card: Card; onClose: () => void }) {
  const [link, setLink] = useState('');
  const [status, setStatus] = useState('');
  /** Shown for copying by hand when the clipboard is not allowed. */
  const [manual, setManual] = useState('');

  useEffect(() => {
    let live = true;
    encodeCard(card).then(
      (code) => {
        if (live) setLink(shareUrl(code, location.href));
      },
      () => {
        if (live) setStatus('Could not make a link. Send the file instead.');
      },
    );
    return () => {
      live = false;
    };
  }, [card]);

  const copy = async (text: string, what: string) => {
    if (await copyText(text)) {
      setManual('');
      setStatus(`${what} copied. Paste it into a message.`);
    } else {
      setManual(text);
      setStatus('Press and hold the box to copy it.');
    }
  };
  const canShare = typeof navigator !== 'undefined' && !!navigator.share;

  return (
    <Sheet open onClose={onClose} title="Share card" subtitle={card.name}>
      {canShare && (
        <ListRow
          icon="share"
          title="Send link…"
          hint="Opens your messaging apps"
          disabled={!link}
          onClick={() => {
            navigator.share({ title: card.name, url: link }).catch(() => {});
          }}
        />
      )}
      <ListRow
        icon="globe"
        title="Copy link"
        hint="The whole card is inside the link"
        disabled={!link}
        onClick={() => void copy(link, 'Link')}
      />
      <ListRow
        icon="list"
        title="Copy as text"
        hint="Readable, one hand per line. Works in any message"
        onClick={() => void copy(formatCardText(card), 'Card text')}
      />
      <ListRow
        icon="down"
        title="Save as a file"
        hint="A backup you can open again under Import"
        onClick={() => {
          downloadText(cardFileName(card), JSON.stringify(card, null, 1));
          setStatus('File saved to your downloads.');
        }}
      />
      {manual && (
        <textarea
          className="cards-input cards-code"
          readOnly
          rows={4}
          aria-label="Copy this"
          value={manual}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
      <p className="cards-status" role="status">
        {status}
      </p>
      {link.length > LONG_LINK && <Hint>This is a long link. If a chat app cuts it off, send the file.</Hint>}
      <Hint>Official cards are copyrighted: share one only with people who own it.</Hint>
    </Sheet>
  );
}
