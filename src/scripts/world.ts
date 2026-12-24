// Shared between the scroll timeline (scripts/stage.ts) and the canvas (three/).
import type { Layout, Pose } from './camera';
import type { Picture } from './painter';

export interface Box { x: number; y: number; w: number; h: number } // world units; x,y = bottom-left

export const S = {
  pose: {} as Pose,
  tilt: { x: 0, y: 0 },
  depth: 1,        // how far the cover's layers float apart
  desk: 1,         // opacity of the words beside the magazine
  turn: [] as number[],  // one per moving sheet, 0 = right, 1 = left
  photo: 0,        // cut-out: 0 flat, 1 standing
  tabs: [0, 0, 0, 0, 0, 0],
  count: 0,
  ink: 0,
  glint: 0,
};

export interface World {
  L: Layout;
  pictures: Record<string, Picture>;
  /** Moving sheets, top first. `null` back = printed endpaper. */
  sheets: { front: string; back: string | null }[];
  /** The page that stays on the block. */
  base: string;
  photo: { page: string; box: Box; img: HTMLImageElement };
  tabs: { page: string; boxes: Box[] };
  /** Pages currently shown as live HTML; the canvas hides its copy of these. */
  live: Set<string>;
  /** Cursor tilt in use this frame. */
  tilt: { x: number; y: number };
  version: number;
}
export const world = { version: 0, live: new Set<string>(), tilt: { x: 0, y: 0 } } as World;

/** Set by the canvas once it can draw. */
export const canvas: { render: (() => void) | null; rebuild: (() => void) | null } = { render: null, rebuild: null };

/** Lets the browser handle input and paint between two pieces of work. */
export const pause = () => new Promise<void>((done) => setTimeout(done));
