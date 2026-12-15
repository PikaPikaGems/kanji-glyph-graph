/** A part: its character (none for an unnamed group), strokes and kids. */
export interface GlyphPart {
  n?: string;
  s: number[];
  k: GlyphNode[];
  /** 1 when the part wraps around the part after it (国's 囗) */
  w?: 1;
}
/** A single stroke: its index and KanjiVG stroke type. */
export interface GlyphStroke {
  s: number[];
  t: string;
}
export type GlyphNode = GlyphPart | GlyphStroke;

export interface GlyphGraph {
  kanji: string;
  typeI: GlyphNode;
  /** null when it is the same as typeI */
  typeII: GlyphNode | null;
}

/** A data file (data/<code>.json). */
export type GlyphDataPart = [string | 0, 0 | 1, (GlyphDataPart | number)[]];
export interface GlyphData {
  t: string;
  a: GlyphDataPart;
  b?: GlyphDataPart;
}

/** A node of the part of the tree being shown. */
export interface VisibleNode {
  node: GlyphNode;
  depth: number;
  path: string;
  toggle: "open" | "close" | null;
  hidden: number;
  kids: VisibleNode[];
}

export function codeOf(kanji: string): string;
export function graphFromData(kanji: string, data: GlyphData): GlyphGraph;
export function strokesFromSvg(svg: string): string[];
export function depth(node: GlyphNode): number;
export function kindOf(node: GlyphNode): "part" | "group" | "stroke";
export function visible(
  root: GlyphNode,
  level: number,
  open: Set<string>
): VisibleNode;
export function rows(
  tree: VisibleNode
): (VisibleNode & { guides: ("pipe" | "tee" | "elbow" | "blank")[] })[];
export function radial(
  tree: VisibleNode,
  size: (v: VisibleNode) => { r: number; label: number; below?: number },
  gap?: number
): { width: number; height: number; rings: number[] };
export function find(root: GlyphNode, path: string): GlyphNode | undefined;
export function rangeText(strokes: number[]): string;
export function strokeText(strokes: number[]): string;
export function viewBox(strokes: number[], boxes: number[][]): string;
