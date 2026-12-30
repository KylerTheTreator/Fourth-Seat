/** Sizes the discard tiles so that all of them stay visible, whatever the screen and however long the game. */
export interface PoolFit {
  /** Tile width in px. */
  width: number;
  /** Distance between the tops of two rows; less than the tile height when rows overlap like a fanned hand. */
  pitch: number;
  /** Even fanned rows are higher than the box: it has to scroll. */
  long: boolean;
}

/** Preferred widths, largest first; 20 is the smallest at which every corner index still reads well. */
const WIDTHS = [30, 28, 26, 24, 22, 20];
export const POOL_GAP = 2.5;
const ROW_GAP = 5;
/** Least visible part of a tile's height in an overlapping row: the index strip. */
const MIN_PITCH = 0.42;
/** Rows may overlap this far before the tiles get a size smaller: bigger tiles read better than whole ones. */
const EASY_PITCH = 0.9;

const rowsOf = (count: number, width: number, box: number) =>
  Math.ceil(count / Math.max(1, Math.floor((box + POOL_GAP) / (width + POOL_GAP))));

/** `boxWidth` × `boxHeight` = free space for the grid in px. */
export function fitPool(count: number, boxWidth: number, boxHeight: number): PoolFit {
  for (const width of WIDTHS) {
    const height = (width * 4) / 3;
    const rows = rowsOf(count, width, boxWidth);
    if (rows * (height + ROW_GAP) <= boxHeight + ROW_GAP) return { width, pitch: height + ROW_GAP, long: false };
    const pitch = (boxHeight - height) / (rows - 1);
    if (rows > 1 && pitch >= height * EASY_PITCH) return { width, pitch, long: false };
  }
  const width = WIDTHS[WIDTHS.length - 1];
  const height = (width * 4) / 3;
  const rows = rowsOf(count, width, boxWidth);
  const pitch = rows < 2 ? height : (boxHeight - height) / (rows - 1);
  return { width, pitch: Math.max(height * MIN_PITCH, Math.min(height + ROW_GAP, pitch)), long: pitch < height * MIN_PITCH };
}
