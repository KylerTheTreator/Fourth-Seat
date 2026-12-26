/** The online lobby: create or join a room, pick chairs, and hand the finished table to the app shell. */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FormEvent } from 'react';
import type { BotDifficulty } from '../../bots/types';
import { validateCard } from '../../card';
import { getDefaultCardId, listCards } from '../../features/cards';
import type { GameSpeed, PlayerIndex } from '../../session/types';
import { getSettings } from '../../shared';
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

  return (
    <main className="net-lobby">
      <h1>Play online</h1>
      {error && (
        <p className="net-error" role="alert">
          {error}
        </p>
      )}
      {busy ? (
        <p role="status">{busy}</p>
      ) : seat === null ? (
        <Menu name={name} setName={setName} invited={invited} onCreate={create} onJoin={join} />
      ) : seat.role === 'host' ? (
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
      )}
    </main>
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
      <label className="net-field">
        <span>Your name</span>
        <input value={name} maxLength={NAME_LIMIT} autoComplete="nickname" onChange={(e) => setName(e.target.value)} />
      </label>
      {!named && <p className="net-muted">Type your name to continue.</p>}

      <form className="net-box" onSubmit={submit}>
        <h2>{invited ? 'You are invited' : 'Join a friend'}</h2>
        <label className="net-field">
          <span>Room code</span>
          <input
            className="net-code-input"
            value={typed}
            maxLength={9}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => {
              setTyped(e.target.value.toUpperCase());
              setCodeError('');
            }}
          />
        </label>
        {codeError && (
          <p className="net-error" role="alert">
            {codeError}
          </p>
        )}
        <button type="submit" className={`net-btn${invited ? ' net-btn-primary' : ''}`} disabled={!named || !typed}>
          Join room
        </button>
        {recent && recent !== typed && (
          <button type="button" className="net-btn" disabled={!named} onClick={() => onJoin(recent)}>
            Rejoin room {recent}
          </button>
        )}
      </form>

      <div className="net-box">
        <h2>Start a table</h2>
        <p>Your phone runs the game. Up to 3 friends join with a code; bots fill the empty chairs.</p>
        <button type="button" className={`net-btn${invited ? '' : ' net-btn-primary'}`} disabled={!named} onClick={onCreate}>
          Create a room
        </button>
      </div>
      <div className="net-muted net-help">
        <p>Before you play online:</p>
        <ul>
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
      </div>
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
    <ul className="net-chairs" aria-label="Chairs">
      {lobby.players.map((player) => (
        <li key={player.index} className={player.index === me ? 'net-me' : undefined}>
          {player.kind === 'open' ? (
            <button type="button" className="net-btn" onClick={() => onMove(player.index)}>
              Sit in chair {player.index + 1}
              <small>Empty: a bot plays it</small>
            </button>
          ) : (
            <>
              <span>
                <b>{player.name}</b>
                <small>
                  {player.index === me ? 'You' : CHAIR_NOTE[player.kind]}
                  {!player.connected && ' · reconnecting…'}
                </small>
              </span>
              {onRemove && player.kind === 'remote' && (
                <button type="button" className="net-btn" onClick={() => onRemove(player.index)}>
                  Remove
                </button>
              )}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

interface ChoiceProps<T> {
  legend: string;
  value: T;
  options: readonly [T, string][];
  onChange: (value: T) => void;
}

function Choice<T extends string | number | null>({ legend, value, options, onChange }: ChoiceProps<T>) {
  return (
    <fieldset className="net-choice">
      <legend>{legend}</legend>
      {options.map(([option, label]) => (
        <button
          key={String(option)}
          type="button"
          className="net-btn"
          aria-pressed={option === value}
          onClick={() => onChange(option)}
        >
          {label}
        </button>
      ))}
    </fieldset>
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

  const start = () => {
    try {
      onStart(room.start({ card, speed, callTimerMs: timer }));
    } catch (failure) {
      setError(errorText(failure));
    }
  };

  return (
    <>
      <Invite code={lobby.roomCode} />
      {!online && (
        <p className="net-error" role="alert">
          Lost touch with the matchmaking service, so nobody new can join. Trying again…
        </p>
      )}
      <Chairs lobby={lobby} me={room.player} onMove={(p) => room.moveHost(p)} onRemove={(p) => room.remove(p)} />

      <label className="net-field">
        <span>Card</span>
        <select value={card.id} onChange={(e) => setCardId(e.target.value)}>
          {cards.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <Choice
        legend="Bot skill"
        value={difficulty}
        onChange={setDifficulty}
        options={[
          ['beginner', 'Beginner'],
          ['intermediate', 'Intermediate'],
          ['expert', 'Expert'],
        ]}
      />
      <Choice
        legend="Bot speed"
        value={speed}
        onChange={setSpeed}
        options={[
          ['slow', 'Slow'],
          ['normal', 'Normal'],
          ['fast', 'Fast'],
          ['instant', 'Instant'],
        ]}
      />
      <Choice
        legend="Time to call a discard"
        value={timer}
        onChange={setTimer}
        options={[
          [5_000, '5 s'],
          [10_000, '10 s'],
          [20_000, '20 s'],
          [null, 'No limit'],
        ]}
      />
      {error && (
        <p className="net-error" role="alert">
          {error}
        </p>
      )}
      <p className="net-muted">
        The game lives on your phone. Friends can only join while this screen is showing, so come back after sending the link. If you close it, the game ends for everyone.
      </p>
      <button type="button" className="net-btn net-btn-primary" onClick={start}>
        Start game
      </button>
      <button type="button" className="net-btn" onClick={onClose}>
        Close room
      </button>
    </>
  );
}

/** The code, large, with share and copy. */
function Invite({ code }: { code: string }) {
  const [note, setNote] = useState('');
  const link = inviteLink(code);
  const copy = () =>
    Promise.resolve(navigator.clipboard?.writeText(link)).then(
      () => setNote(navigator.clipboard ? 'Link copied.' : 'Select the link above to copy it.'),
      () => setNote('Could not copy. Select the link above instead.'),
    );
  const share = () => {
    // Cancelling the share sheet rejects; that is not an error.
    navigator.share({ title: 'Fourth Seat', text: `Join my Mahjong table, room ${code}`, url: link }).catch(() => {});
  };
  return (
    <div className="net-box net-invite">
      <p>Room code</p>
      <p className="net-code">{code}</p>
      <input className="net-link" readOnly value={link} aria-label="Invitation link" onFocus={(e) => e.target.select()} />
      <div className="net-row">
        {'share' in navigator && (
          <button type="button" className="net-btn net-btn-primary" onClick={share}>
            Share
          </button>
        )}
        <button type="button" className="net-btn" onClick={copy}>
          Copy link
        </button>
      </div>
      <p className="net-muted" role="status">
        {note}
      </p>
    </div>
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
      {phase === 'reconnecting' && <p role="status">Reconnecting to the host…</p>}
      {lobby ? (
        <>
          <p>
            Room <b>{lobby.roomCode}</b>
            {lobby.cardName && ` · ${lobby.cardName}`} · {lobby.botDifficulty} bots
          </p>
          <Chairs lobby={lobby} me={player} onMove={(p) => guest.chooseSeat(p)} />
          <p role="status">{lobby.started ? 'Dealing…' : 'Waiting for the host to start.'}</p>
        </>
      ) : (
        <p role="status">Waiting for the host…</p>
      )}
      <button type="button" className="net-btn" onClick={() => onClose()}>
        Leave room
      </button>
    </>
  );
}
