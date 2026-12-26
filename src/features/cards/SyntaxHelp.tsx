import type { ReactNode } from 'react';
import { Sheet } from '../../ui';

const Row = ({ code, children }: { code: string; children: ReactNode }) => (
  <tr>
    <th scope="row">
      <code>{code}</code>
    </th>
    <td>{children}</td>
  </tr>
);

/** How to write hands and whole cards as text. The reference for quickEntry.ts and cardText.ts. */
export function SyntaxHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Typing hands" tall className="cards-help">
      <p>Type each hand as the card prints it, then X or C and the points. One hand per line.</p>
      <pre>{'FF 2222 44 6666 88 X 25'}</pre>

      <h3>Tiles</h3>
      <table>
        <tbody>
          <Row code="1 to 9">numbers; <code>222</code> is three 2s</Row>
          <Row code="F">flower</Row>
          <Row code="N E W S">winds; <code>NEWS</code> is one of each</Row>
          <Row code="D">dragon that matches the suit</Row>
          <Row code="R G H">red dragon, green dragon, soap</Row>
          <Row code="0">soap used as a zero, as in 2026</Row>
        </tbody>
      </table>

      <h3>Suits</h3>
      <p>
        Groups are one suit unless you add a letter: <code>b</code> for the second colour, <code>c</code> for the third.
      </p>
      <pre>{'FF 1111b 2222 3333c X 30\n222 444 DDDDb 6666 X 25'}</pre>
      <table>
        <tbody>
          <Row code="222.bam">this exact suit; also <code>.crak</code> <code>.dot</code></Row>
        </tbody>
      </table>

      <h3>Any numbers</h3>
      <p>
        For runs and like numbers, write an example and add <code>[any]</code>. The gaps between the numbers stay the same.
      </p>
      <pre>{'111 222 3333 4444 [any] X 25\nFF 1111 1111b 1111c [any] X 30'}</pre>
      <table>
        <tbody>
          <Row code="[any odd]">the lowest number is odd; also <code>[any even]</code></Row>
          <Row code="[any 1 3 5]">the lowest number is one of these</Row>
        </tbody>
      </table>

      <h3>Any wind, any dragon</h3>
      <table>
        <tbody>
          <Row code="WWWW*">any wind</Row>
          <Row code="DDD*">any dragon</Row>
          <Row code="DDD*2">a second, different one</Row>
        </tbody>
      </table>

      <h3>Whole cards</h3>
      <pre>
        {'Card: Our card\nBy: Rose\n\n# 2468\nFF 2222 44 6666 88 X 25\n222 444b 666 888b FF C 30 (Any 2 suits)\n\n# Quints\nFF 11111 22 33333 [any] X 45\nor FF 11111 22b 33333 [any]'}
      </pre>
      <table>
        <tbody>
          <Row code="# 2468">starts a section</Row>
          <Row code="X 25  C 30">may be exposed (X) or concealed (C), and the points</Row>
          <Row code="( )">a note, like the words in brackets on the card</Row>
          <Row code="or …">another version, with the same points</Row>
        </tbody>
      </table>

      <h3>Rarely needed</h3>
      <table>
        <tbody>
          <Row code="11~ 11^">
            two separate “any” numbers in one hand. Write both with the digit 1: <code>~</code> marks the first,{' '}
            <code>^</code> the second (<code>2~</code> means one more than the first). Limit them with{' '}
            <code>[x odd]</code> or <code>[y 2 4]</code>
          </Row>
          <Row code="3<x-1>">three tiles of one less than the first “any” number</Row>
          <Row code="0_0">two groups printed without a gap</Row>
        </tbody>
      </table>
    </Sheet>
  );
}
