/**
 * Public API of online multiplayer.  Owner: Multiplayer team.
 *
 * Kept tiny on purpose: the app shell imports this up front, so everything else (the lobby, the protocol, PeerJS)
 * loads only when somebody opens Online.
 */
export * from './types';
export { LobbyScreen } from './ui/LobbyScreen';
export type { LobbyScreenProps } from './ui/LobbyScreen';
