// Shared between the scroll timeline (scripts/stage.ts) and the canvas (three/).
import type { Layout, Mat, Pose } from './camera';
import type { Picture } from './painter';

export interface Box { x: number; y: number; w: number; h: number } // world units; x,y = bottom-left

export const S = {
  pose: {} as Pose,
  tilt: { x: 0, y: 0 },
  depth: 1,        // how far the cover's layers float apart
  desk: 1,         // opacity of the words beside the magazine
  turn: [] as number[],  // one per moving sheet, 0 = right, 1 = left
  pop: [] as number[],   // one per stop: how far its pop-ups have risen
  photo: 0,        // cut-out: 0 flat, 1 standing
  tabs: [0, 0, 0, 0, 0, 0],
  count: 0,
  ink: 0,
  glint: 0,
};

/** One side of a sheet. `half` picks the left or right part of a picture that covers both pages. */
export interface Face { page: string; half: 'L' | 'R' | null }

/** A piece of paper that leaves the page. The HTML element and its shadow-casting twin share `m`. */
export interface Pop { el: HTMLElement; page: string; box: Box; m: Mat; sx: number; sy: number; /** Raised on a paper box of this colour: how high now, and how far its top has slid. */ step?: { color: string; z: number; dy: number } }
/** A paper strip between two pop-ups. `ax`/`bx`: which edge it leaves from, -1 left, 1 right, 0 centre. */
export interface Link { a: Pop; b: Pop; ax: number; bx: number; group: number }

export interface World {
  L: Layout;
  /** Picture copies by key. Extra keys: `R+` text inked and counted, `G#` gatefold shut, `G~`, `A~`, `Z~` artwork only, `A^` without the portrait, `G=` inside of the flaps. */
  pictures: Record<string, Picture>;
  /** Moving sheets, top first. `null` back = printed endpaper. */
  sheets: { front: Face; back: Face | null }[];
  /** The page left on the block when every sheet has turned (one-page layout only). */
  base: string | null;
  photo: { page: string; box: Box; img: HTMLImageElement };
  tabs: { page: string; boxes: Box[] };
  /** Where the rings of The Signal rise, or null when there is no room for them. */
  dial: { page: string; stop: number; box: Box } | null;
  /** The WordRift gatefold: its page and stop number. */
  gate: { page: string; stop: number };
  pops: Pop[];
  links: Link[];
  lit: number;
  /** A signal running through the network: 0 to 3 from the left tags to the right ones, or below 0 when quiet. */
  pulse: number;
  /** Which picture a page shows now, or null while it is live HTML. */
  pick: (page: string) => string | null;
  /** Pages currently shown as live HTML; the canvas hides its copy of these. */
  live: Set<string>;
  /** Cursor tilt in use this frame. */
  tilt: { x: number; y: number };
  version: number;
}
export const world = { version: 0, live: new Set<string>(), tilt: { x: 0, y: 0 }, pops: [] as Pop[], links: [] as Link[], lit: -1, pulse: -1 } as unknown as World;

/** Set by the canvas once it can draw. */
export const canvas: { render: (() => void) | null; rebuild: (() => void) | null; attach: ((key: string) => void) | null } = { render: null, rebuild: null, attach: null };

/** Lets the browser handle input and paint between two pieces of work. */
export const pause = () => new Promise<void>((done) => setTimeout(done));
