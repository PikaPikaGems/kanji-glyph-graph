import type { CSSProperties, ReactElement } from "react";
import type { GlyphGraphProps } from "../dom/index.js";

export interface KanjiGlyphGraphProps extends GlyphGraphProps {
  /** On the outer element: the place for CSS variables (--gg-root-size…) */
  style?: CSSProperties & Record<`--${string}`, string | number>;
}

export function KanjiGlyphGraph(props: KanjiGlyphGraphProps): ReactElement;
