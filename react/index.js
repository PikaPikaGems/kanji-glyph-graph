/**
 * kanji-glyph-graph for React: <KanjiGlyphGraph />, a thin wrapper around
 * render() from ../dom. It takes the same props (README.md), plus `style`
 * for the outer element, where the CSS variables can go.
 *
 * `selected` and `open` can be left out: the component then keeps them
 * itself. Pass them (with onChange) to control them from your app.
 */

import { createElement, useLayoutEffect, useRef, useState } from "react";
import { render } from "../dom/index.js";

export const KanjiGlyphGraph = ({
  style,
  selected,
  open,
  onChange,
  ...props
}) => {
  const ref = useRef(null);
  const [own, setOwn] = useState(() => ({ selected: null, open: new Set() }));
  // render() draws into the element React keeps for it: it runs after every
  // render, and only redraws what changed.
  useLayoutEffect(() => {
    render(ref.current, {
      ...props,
      selected: selected === undefined ? own.selected : selected,
      open: open === undefined ? own.open : open,
      onChange: (change) => {
        setOwn((state) => ({ ...state, ...change }));
        onChange?.(change);
      },
    });
  });
  return createElement("div", { ref, style });
};
