"use client";
import { useEffect, useState } from "react";

// Party colours: validated with the dataviz palette checker. Blue = Democrat, red = Republican,
// teal = a line between a Democrat and a Republican. Blue/red/teal pass every check in light mode;
// in dark mode teal vs red is in the "allowed with a second cue" band, so cross-party lines also
// have their own Lines switch, table and tooltip text.
export const PARTY_COLOURS = {
  light: { Democrat: "#257de0", Republican: "#ec4647", cross: "#00b894", edge: "#9a9a9a", edgeStrong: "#191919", surface: "#ffffff", ink: "#191919", muted: "#666666" },
  dark: { Democrat: "#338ced", Republican: "#eb6263", cross: "#00a888", edge: "#6f6f6f", edgeStrong: "#efefef", surface: "#191919", ink: "#efefef", muted: "#9c9c9c" },
} as const;

/** True when the page is in dark mode (the template's `.dark` class on <html>). */
export function useIsDark(): boolean {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const el = document.documentElement;
    const read = () => setDark(el.classList.contains("dark"));
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}
