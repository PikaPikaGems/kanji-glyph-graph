import type { GlyphGraph } from "../core/index.js";

export type GlyphGraphLayout = "list" | "tree" | "bubbles";
export type GlyphGraphShowKey =
  | "partKeyword"
  | "partCharacter"
  | "svgStrokeOrder"
  | "strokeOrderRange"
  | "wrapIndicator";

export interface GlyphGraphClick {
  path: string;
  part: string | null;
  kind: "part" | "group" | "stroke" | null;
  strokes: number[];
  action: "select" | "unselect" | "open" | "close" | "types";
  /** The tapped element, to place your own popover by */
  anchor: HTMLElement;
}

export interface GlyphGraphChange {
  selected?: string | null;
  open?: Set<string>;
}

type Label = string | null | undefined;

/** The props, as in README.md. */
export interface GlyphGraphProps {
  graph: GlyphGraph;
  strokes: string[];
  layout?: GlyphGraphLayout;
  breakdownType?: "I" | "II";
  level?: number | "all";
  /** The selected part's path; "" is the kanji */
  selected?: string | null;
  open?: Set<string>;
  show?: Partial<Record<GlyphGraphShowKey, boolean>>;
  getKanjiPartLabel?: (part: string) => Label;
  getSingleStrokeLabel?: (strokeType: string) => Label;
  showPartTypeIconLabel?: ((part: string) => Label) | null;
  getKanjiPartClassName?: ((part: string, kanji: string) => Label) | null;
  onChange?: (change: GlyphGraphChange) => void;
  onClick?: (click: GlyphGraphClick) => void;
  labels?: Partial<Record<"group" | "wraps" | "types", string>>;
  className?: string;
  /** The kanji graph's strokes come from, when graph is one of its parts */
  host?: string;
  /** Each stroke's box; measured when left out */
  boxes?: number[][];
}

export function render(element: HTMLElement, props: GlyphGraphProps): void;
