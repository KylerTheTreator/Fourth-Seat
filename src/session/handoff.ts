/**
 * Pass-and-play screens: whose rack may be on screen, and who must be handed the phone (R15.3).
 * Pure bookkeeping; the session tells it who is needed and it never sees any tiles.
 */
import type { Handoff, PlayerIndex } from './types';

export type HandoffReason = Handoff['reason'];

export class Screens {
  /** Player whose rack is showing; null = handoff or public screen. */
  revealed: PlayerIndex | null = null;
  handoff: Handoff | null = null;
  /** Player who tapped "I want it" during the current call window. */
  claimant: PlayerIndex | null = null;
  /** Chair drawn at the bottom; stays put while no rack is showing. */
  perspective: PlayerIndex;
  /** Per player: length of the game log when they last saw their rack. */
  private seen: [number, number, number, number] = [0, 0, 0, 0];

  constructor(perspective: PlayerIndex) {
    this.perspective = perspective;
  }

  newGame(): void {
    this.revealed = this.handoff = this.claimant = null;
    this.seen = [0, 0, 0, 0];
  }

  /**
   * Outside call windows: keep the rack up while its owner still has something to do, otherwise ask for the
   * first of `needed` (in turn order). Nobody needed = public screen.
   */
  update(needed: readonly PlayerIndex[], reason: HandoffReason): void {
    if (this.revealed !== null && needed.includes(this.revealed)) {
      this.handoff = null;
      return;
    }
    this.revealed = null;
    this.handoff = needed.length ? { player: needed[0], reason } : null;
  }

  /** During a call window only a player who asked for the tile is handed the phone. */
  updateCallWindow(): void {
    if (this.claimant === null) {
      this.revealed = null;
      this.handoff = null;
    } else if (this.revealed !== this.claimant) {
      this.revealed = null;
      this.handoff = { player: this.claimant, reason: 'claim' };
    } else {
      this.handoff = null;
    }
  }

  /** The player named in `handoff` confirmed. Returns them, or null if nobody was being asked. */
  confirm(): PlayerIndex | null {
    if (!this.handoff) return null;
    this.revealed = this.perspective = this.handoff.player;
    this.handoff = null;
    return this.revealed;
  }

  /** Take any rack off the screen (app backgrounded or paused). */
  cover(): void {
    this.revealed = this.claimant = this.handoff = null;
  }

  lastSeen(player: PlayerIndex): number {
    return this.seen[player];
  }

  markSeen(player: PlayerIndex, logLength: number): void {
    this.seen[player] = logLength;
  }
}
