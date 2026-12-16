"use client";
import { useEffect } from "react";

// Keeps the template's `.dark` class in step with the viewer: a data-theme="dark"/"light"
// attribute on <html> wins (claude.ai sets it), otherwise the operating-system setting.
export function ThemeSync() {
  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const t = root.getAttribute("data-theme");
      const dark = t === "dark" || (t !== "light" && mq.matches);
      root.classList.toggle("dark", dark);
    };
    apply();
    mq.addEventListener("change", apply);
    const mo = new MutationObserver(apply);
    mo.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      mq.removeEventListener("change", apply);
      mo.disconnect();
    };
  }, []);
  return null;
}
