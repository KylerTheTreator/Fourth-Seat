import type { EndReason } from '../guestRoom';

/** What to tell a guest whose time in a room is over. */
export const END_MESSAGES: Record<EndReason, { title: string; text: string }> = {
  'host-closed': { title: 'The host left', text: 'The host closed the room, so this game is over.' },
  'host-lost': {
    title: 'The host left',
    text: 'The connection to the host was lost and could not be restored. They may have closed the app or locked their phone. If they come back, you can rejoin from Online.',
  },
  full: { title: 'Room is full', text: 'Four people are already at this table.' },
  started: { title: 'Already playing', text: 'This game has started, so new players cannot join.' },
  version: {
    title: 'Different versions',
    text: 'You and the host have different versions of the app. Both of you: reload the page, then try again.',
  },
  removed: { title: 'Removed', text: 'The host removed you from the room.' },
  replaced: { title: 'Joined elsewhere', text: 'This game was opened again in another tab or window.' },
  left: { title: 'You left', text: 'You left the room.' },
};
