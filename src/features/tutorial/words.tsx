/** `**bold**` and `` `22 444` `` in lesson copy. */
import type { ReactNode } from 'react';

export function Words({ text }: { text: string }): ReactNode {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, i) => {
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`')) return <span key={i} className="tut-code">{part.slice(1, -1)}</span>;
    return part;
  });
}
export const plainWords = (text: string): string => text.replace(/\*\*|`/g, '');
