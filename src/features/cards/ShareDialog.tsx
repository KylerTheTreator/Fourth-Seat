import { useEffect, useState } from 'react';
import type { Card } from '../../card';
import { cardFileName, encodeCard, shareUrl } from './share';
import { copyText, downloadText } from './parts';

/** Above this some chat apps cut links short; point people to the file. */
const LONG_LINK = 6000;

export function ShareDialog({ card, onClose }: { card: Card; onClose: () => void }) {
  const [code, setCode] = useState<string | null>(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    let live = true;
    encodeCard(card).then(
      (value) => live && setCode(value),
      () => live && setStatus('Could not make a link. Use the file instead.'),
    );
    return () => {
      live = false;
    };
  }, [card]);

  const link = code ? shareUrl(code, location.href) : '';
  const copy = async (text: string, what: string) =>
    setStatus((await copyText(text)) ? `${what} copied` : 'Press and hold the box below to copy');
  const canShare = typeof navigator !== 'undefined' && !!navigator.share;

  return (
    <div className="cards-dialog-layer">
      <div className="cards-backdrop" onClick={onClose} />
      <div className="cards-dialog" role="dialog" aria-modal="true" aria-label={`Share ${card.name}`}>
        <h2 className="cards-subtitle">Share “{card.name}”</h2>
        {canShare && (
          <button
            type="button"
            className="cards-btn cards-btn-main"
            disabled={!code}
            onClick={() => navigator.share({ title: card.name, url: link }).catch(() => {})}
          >
            Send link…
          </button>
        )}
        <button type="button" className="cards-btn" disabled={!code} onClick={() => copy(link, 'Link')}>
          Copy link
        </button>
        <button type="button" className="cards-btn" disabled={!code} onClick={() => copy(code!, 'Code')}>
          Copy code
        </button>
        <button
          type="button"
          className="cards-btn"
          onClick={() => downloadText(cardFileName(card), JSON.stringify(card, null, 1))}
        >
          Save .json file
        </button>
        <textarea
          className="cards-input cards-code"
          readOnly
          rows={3}
          aria-label="Share link"
          value={link || 'Making link…'}
          onFocus={(e) => e.currentTarget.select()}
        />
        {link.length > LONG_LINK && <p className="cards-hint">This is a long link. If it gets cut off, send the file.</p>}
        <p className="cards-hint" role="status">
          {status}
        </p>
        <button type="button" className="cards-btn cards-btn-quiet" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
