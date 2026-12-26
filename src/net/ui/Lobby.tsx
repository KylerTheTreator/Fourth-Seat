/** The online lobby: create or join a room, pick chairs, and hand the finished table to the app shell. */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Segmented } from '../../app/components/controls';
import { Section, SelectField, TextField } from '../../app/components/parts';
import type { BotDifficulty } from '../../bots/types';
import { validateCard } from '../../card';
import { getDefaultCardId, listCards } from '../../features/cards';
import type { GameSpeed, PlayerIndex } from '../../session/types';
import { getSettings } from '../../shared';
import { Avatar, Button, Icon, IconButton, toast } from '../../ui';
import { GuestRoom } from '../guestRoom';
import { HostRoom } from '../hostRoom';
import { forgetRoom, loadIdentity, recentRoom, saveName, tokenFor } from '../identity';
import { peerNetwork } from '../peer';
import { NAME_LIMIT, cleanName, makeRoomCode, parseRoomCode } from '../protocol';
import { NetError } from '../types';
import type { LobbyPlayer, LobbyState, Transport } from '../types';
import { inviteLink } from './invite';
import { keepAwake } from './keepAwake';
import type { LobbyScreenProps } from './LobbyScreen';
import { END_MESSAGES } from './messages';
import { closeOnPageExit, guestClient, hostClient, watchGuest } from './tables';
import './net.css';

/** A room this screen owns until the game starts. */
type Seat =
  | { role: 'host'; room: HostRoom; transport: Transport; release: () => void }
  | { role: 'guest'; guest: GuestRoom; release: () => void };

function abandon(seat: Seat): void {
  seat.release();
  if (seat.role === 'host') seat.room.close();
  else seat.guest.leave();
}

function errorText(error: unknown): string {
  if (error instanceof NetError) return error.message;
  console.error(error);
  return 'Something went wrong. Please try again.';
}

export function Lobby({ room: invited, onPlay, onEnd }: LobbyScreenProps) {
  const [name, setName] = useState(() => {
    const own = getSettings().playerName;
    return loadIdentity().name || (own === 'You' ? '' : own);
  });
  const [seat, setSeat] = useState<Seat | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const owned = useRef<Seat | null>(null);
  const mounted = useRef(true);

  const own = (next: Seat | null) => {
    owned.current = next;
    setSeat(next);
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (owned.current) abandon(owned.current);
      owned.current = null;
    };
  }, []);

  const close = (message = '') => {
    if (owned.current) abandon(owned.current);
    own(null);
    setError(message);
  };

  const create = async () => {
    setError('');
    setBusy('Creating your room…');
    saveName(name);
    try {
      let transport: Transport | null = null;
      let code = '';
      for (let attempt = 0; !transport; attempt++) {
        code = makeRoomCode();
        try {
          transport = await peerNetwork.host(code);
        } catch (failure) {
          if (!(failure instanceof NetError && failure.code === 'code-taken') || attempt >= 4) throw failure;
        }
      }
      if (!mounted.current) return transport.close();
      const room = new HostRoom(transport, { roomCode: code, hostName: cleanName(name) });
      const awake = keepAwake();
      const unwatch = closeOnPageExit(room);
      own({
        role: 'host',
        room,
        transport,
        release: () => {
          awake();
          unwatch();
        },
      });
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy('');
    }
  };

  const join = async (code: string) => {
    setError('');
    setBusy(`Joining room ${code}…`);
    saveName(name);
    const guest = new GuestRoom(peerNetwork, { roomCode: code, name: cleanName(name), token: tokenFor(code) });
    const next: Seat = { role: 'guest', guest, release: watchGuest(guest) };
    owned.current = next;
    try {
      await guest.connect();
      if (mounted.current) setSeat(next);
    } catch (failure) {
      if (failure instanceof NetError && failure.code === 'no-room') forgetRoom(code);
      abandon(next);
      own(null);
      setError(errorText(failure));
    } finally {
      setBusy('');
    }
  };

  /** The table takes over the room: this screen must no longer close it. */
  const handOver = () => {
    owned.current = null;
  };

  if (seat === null || busy) {
    return (
      <main className="app-main net-lobby">
        {error && <Problem>{error}</Problem>}
        {busy ? (
          <Busy>{busy}</Busy>
        ) : (
          <Menu name={name} setName={setName} invited={invited} onCreate={create} onJoin={join} />
        )}
      </main>
    );
  }
  return seat.role === 'host' ? (
    <HostLobby
      room={seat.room}
      transport={seat.transport}
      onClose={() => close()}
      onStart={(table) => {
        handOver();
        onPlay(hostClient(table, seat.release));
        // Deal once the table is on screen and listening.
        setTimeout(table.start, 100);
      }}
    />
  ) : (
    <GuestLobby
      guest={seat.guest}
      onClose={close}
      onStart={() => {
        handOver();
        onPlay(guestClient(seat.guest, seat.release, onEnd));
      }}
    />
  );
}

function Problem({ children }: { children: ReactNode }) {
  return (
    <p className="net-error" role="alert">
      <Icon name="alert" />
      <span>{children}</span>
    </p>
  );
}

/** Something is on its way: the words, and three tiles being turned over. */
function Busy({ children }: { children: ReactNode }) {
  return (
    <div className="net-busy">
      <span className="net-busy-tiles" aria-hidden="true">
        <span className="tile is-back" />
        <span className="tile is-back" />
        <span className="tile is-back" />
      </span>
      <p role="status">{children}</p>
    </div>
  );
}

interface MenuProps {
  name: string;
  setName: (name: string) => void;
  invited?: string;
  onCreate: () => void;
  onJoin: (code: string) => void;
}

function Menu({ name, setName, invited, onCreate, onJoin }: MenuProps) {
  const [typed, setTyped] = useState(() => (invited ? (parseRoomCode(invited) ?? invited) : ''));
  const [codeError, setCodeError] = useState('');
  const [recent] = useState(recentRoom);
  const named = cleanName(name) !== '';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const code = parseRoomCode(typed);
    if (!code) return setCodeError('A room code is 5 letters, for example KTRMN.');
    if (named) onJoin(code);
  };

  return (
    <>
      <div className="app-panel">
        <TextField
          label="Your name"
          value={name}
          maxLength={NAME_LIMIT}
          autoComplete="nickname"
          placeholder="Type your name to continue"
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <form onSubmit={submit}>
        <Section title={invited ? 'You are invited' : 'Join a friend'}>
          <div className="app-block net-stack">
            <TextField
              label="Room code"
              className="net-code-input"
              value={typed}
              maxLength={9}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              onChange={(e) => {
                setTyped(e.target.value.toUpperCase());
                setCodeError('');
              }}
            />
            {codeError && (
              <p className="net-field-error" role="alert">
                {codeError}
              </p>
            )}
            <Button type="submit" block variant={invited || typed ? 'primary' : 'plain'} disabled={!named || !typed}>
              Join room
            </Button>
            {recent && recent !== typed && (
              <Button block disabled={!named} onClick={() => onJoin(recent)}>
                Rejoin room {recent}
              </Button>
            )}
          </div>
        </Section>
      </form>

      <Section title="Start a table">
        <div className="app-block net-stack">
          <p>Your phone runs the game. Up to 3 friends join with a code; bots fill the empty chairs.</p>
          <Button block variant={invited || typed ? 'plain' : 'primary'} disabled={!named} onClick={onCreate}>
            Create a room
          </Button>
        </div>
      </Section>

      <details className="app-panel app-fold">
        <summary>
          <span className="ui-row-text">
            <b>Before you play online</b>
            <small>What the host needs, and what to try if joining fails</small>
          </span>
          <Icon name="chevron" className="ui-row-go" />
        </summary>
        <ul className="net-help">
          <li>Everyone needs the internet. There is no account to make.</li>
          <li>
            The host’s phone runs the game. The host keeps this app open and on screen; if they close it, the game ends
            for everyone.
          </li>
          <li>
            Phones connect to each other directly, introduced by a free public service. Some networks (office, school,
            some mobile carriers) block this. If joining fails, try another Wi-Fi or mobile data.
          </li>
        </ul>
      </details>
    </>
  );
}

const CHAIR_NOTE: Record<LobbyPlayer['kind'], string> = { human: 'Host', remote: 'Friend', bot: 'Bot', open: 'Open' };

interface ChairsProps {
  lobby: LobbyState;
  me: PlayerIndex | null;
  onMove: (player: PlayerIndex) => void;
  onRemove?: (player: PlayerIndex) => void;
}

function Chairs({ lobby, me, onMove, onRemove }: ChairsProps) {
  return (
    <Section title="Chairs">
      <ul className="net-chairs" aria-label="Chairs">
        {lobby.players.map((player) => (
          <li key={player.index}>
            {player.kind === 'open' ? (
              <button type="button" className="ui-row" onClick={() => onMove(player.index)}>
                <span className="net-empty" aria-hidden="true">
                  <Icon name="plus" />
                </span>
                <span className="ui-row-text">
                  <b>Sit in chair {player.index + 1}</b>
                  <small>Empty: a bot plays it</small>
                </span>
              </button>
            ) : (
              <div className="ui-row">
                <Avatar name={player.name} chair={player.index} />
                <span className="ui-row-text">
                  <b>{player.name}</b>
                  <small>
                    {player.index === me ? 'You' : CHAIR_NOTE[player.kind]}
                    {!player.connected && ', reconnecting…'}
                  </small>
                </span>
                {onRemove && player.kind === 'remote' && (
                  <IconButton icon="close" label={`Remove ${player.name}`} onClick={() => onRemove(player.index)} />
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

interface HostLobbyProps {
  room: HostRoom;
  transport: Transport;
  onClose: () => void;
  onStart: (table: ReturnType<HostRoom['start']>) => void;
}

function HostLobby({ room, transport, onClose, onStart }: HostLobbyProps) {
  const lobby = useSyncExternalStore(room.subscribe, room.getLobby);
  // The library checks hands one by one; a game needs the whole card to pass.
  const [cards] = useState(() => listCards().filter((c) => validateCard(c).ok));
  const [cardId, setCardId] = useState(getDefaultCardId);
  const [difficulty, setDifficulty] = useState<BotDifficulty>(() => getSettings().botDifficulty);
  const [speed, setSpeed] = useState<GameSpeed>(() => getSettings().botSpeed);
  const [timer, setTimer] = useState<number | null>(10_000);
  const [online, setOnline] = useState(true);
  const [error, setError] = useState('');
  const card = cards.find((c) => c.id === cardId) ?? cards[0]; // the default may have been filtered out

  useEffect(() => {
    const unsubscribe = transport.onStatus?.(setOnline);
    return unsubscribe;
  }, [transport]);
  useEffect(() => {
    room.setChoices({ difficulty, cardName: card.name });
  }, [room, difficulty, card.name]);

  /** Until a friend is here, sending the invitation is the main thing to do; after that, starting is. */
  const joined = lobby.players.some((player) => player.kind === 'remote');

  const start = () => {
    try {
      onStart(room.start({ card, speed, callTimerMs: timer }));
    } catch (failure) {
      setError(errorText(failure));
    }
  };

  return (
    <>
      <main className="app-main net-lobby">
        <Invite code={lobby.roomCode} main={!joined} />
        {!online && (
          <Problem>Lost touch with the matchmaking service, so nobody new can join. Trying again…</Problem>
        )}
        <Chairs lobby={lobby} me={room.player} onMove={(p) => room.moveHost(p)} onRemove={(p) => room.remove(p)} />

        <Section title="Game">
          <SelectField label="Card" icon="card" value={card.id} onChange={(e) => setCardId(e.target.value)}>
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectField>
          <Segmented
            legend="Bot skill"
            value={difficulty}
            onChange={setDifficulty}
            options={[
              { value: 'beginner', label: 'Beginner' },
              { value: 'intermediate', label: 'Intermediate' },
              { value: 'expert', label: 'Expert' },
            ]}
          />
          <Segmented
            legend="Bot speed"
            value={speed}
            onChange={setSpeed}
            options={[
              { value: 'slow', label: 'Slow' },
              { value: 'normal', label: 'Normal' },
              { value: 'fast', label: 'Fast' },
              { value: 'instant', label: 'Instant' },
            ]}
          />
          <Segmented
            legend="Time to call a discard"
            value={timer}
            onChange={setTimer}
            options={[
              { value: 5_000, label: '5 s' },
              { value: 10_000, label: '10 s' },
              { value: 20_000, label: '20 s' },
              { value: null, label: 'Wait for me' },
            ]}
          />
        </Section>
        <p className="net-note">
          The game lives on your phone. If you close the app, the game ends for everyone. Keep this phone unlocked: if its
          screen turns off, the game stops for everyone until you are back.
        </p>
        <Button variant="quiet" icon="exit" onClick={onClose}>
          Close room
        </Button>
      </main>
      <footer className="app-dock">
        <div>
          {error && (
            <p className="app-error" role="alert">
              {error}
            </p>
          )}
          <Button variant={joined ? 'primary' : 'plain'} block onClick={start}>
            Start game
          </Button>
        </div>
      </footer>
    </>
  );
}

/** The room code as a row of tiles. One text, so that it reads and copies as one word. */
function Code({ code }: { code: string }) {
  return (
    <p className="net-code">
      {[...code].map((letter, index) => (
        <span className="tile" key={index}>
          {letter}
        </span>
      ))}
    </p>
  );
}

/** The code, large, with share and copy. */
function Invite({ code, main }: { code: string; main: boolean }) {
  const link = inviteLink(code);
  const canShare = 'share' in navigator;
  const copy = () =>
    Promise.resolve(navigator.clipboard?.writeText(link)).then(
      () => toast(navigator.clipboard ? 'Link copied.' : 'Select the link to copy it.'),
      () => toast('Could not copy. Select the link instead.'),
    );
  const share = () => {
    // Cancelling the share sheet rejects; that is not an error.
    navigator.share({ title: 'Fourth Seat', text: `Join my Mahjong table, room ${code}`, url: link }).catch(() => {});
  };
  return (
    <section className="net-invite">
      <h2>Room code</h2>
      <Code code={code} />
      <input className="net-link" readOnly value={link} aria-label="Invitation link" onFocus={(e) => e.target.select()} />
      <div className="net-row">
        {canShare && (
          <Button variant={main ? 'primary' : 'plain'} icon="share" onClick={share}>
            Share
          </Button>
        )}
        <Button variant={main && !canShare ? 'primary' : 'plain'} onClick={copy}>
          Copy link
        </Button>
      </div>
      <p className="net-stay">
        <b>Come back here after sending.</b> Friends can join only while this screen is open.
      </p>
    </section>
  );
}

interface GuestLobbyProps {
  guest: GuestRoom;
  onClose: (message?: string) => void;
  onStart: () => void;
}

function GuestLobby({ guest, onClose, onStart }: GuestLobbyProps) {
  const { phase, player, lobby, endReason } = useSyncExternalStore(guest.subscribe, guest.getState);
  const started = useRef(false);

  useEffect(() => {
    if (phase === 'playing' && guest.client && !started.current) {
      started.current = true;
      onStart();
    } else if (phase === 'ended' && endReason) {
      onClose(END_MESSAGES[endReason].text);
    }
  }, [phase, endReason, guest, onStart, onClose]);

  return (
    <>
      <main className="app-main net-lobby">
        {phase === 'reconnecting' && <Problem>Reconnecting to the host…</Problem>}
        {lobby ? (
          <>
            <section className="net-invite">
              <h2>Room</h2>
              <Code code={lobby.roomCode} />
              <p>
                {lobby.cardName && `${lobby.cardName}, `}
                {lobby.botDifficulty} bots
              </p>
            </section>
            <Chairs lobby={lobby} me={player} onMove={(p) => guest.chooseSeat(p)} />
          </>
        ) : (
          <Busy>Waiting for the host…</Busy>
        )}
      </main>
      <footer className="app-dock">
        <div>
          {lobby && (
            <p className="net-waiting" role="status">
              {lobby.started ? 'Dealing…' : 'Waiting for the host to start.'}
            </p>
          )}
          <Button block icon="exit" onClick={() => onClose()}>
            Leave room
          </Button>
        </div>
      </footer>
    </>
  );
}
