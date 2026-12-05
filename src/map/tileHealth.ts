/**
 * Decides when a source counts as failing, from a stream of tile successes and failures.
 *
 * One 404 at the edge of coverage is not a failure of the source. It takes `threshold`
 * failures in a row, and any success clears them. Both record methods return `true` when they
 * changed whether the source counts as failed, so the caller only reacts to changes.
 */
export class TileHealth {
  private consecutive = 0;
  private everSucceeded = false;

  constructor(private readonly threshold = 3) {}

  get failed(): boolean {
    return this.consecutive >= this.threshold;
  }

  /** How many failures there are in a row now. */
  get failures(): number {
    return this.consecutive;
  }

  /** Whether a tile has loaded since construction or the last `reset()`. */
  get seenSuccess(): boolean {
    return this.everSucceeded;
  }

  recordFailure(): boolean {
    const before = this.failed;
    this.consecutive++;
    return this.failed !== before;
  }

  recordSuccess(): boolean {
    const before = this.failed;
    this.consecutive = 0;
    this.everSucceeded = true;
    return before;
  }

  /** Forgets the failures in a row but remembers that a tile has loaded. */
  clearFailures(): void {
    this.consecutive = 0;
  }

  reset(): void {
    this.consecutive = 0;
    this.everSucceeded = false;
  }
}
