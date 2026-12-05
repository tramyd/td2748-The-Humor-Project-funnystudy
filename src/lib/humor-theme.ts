import type { CSSProperties } from "react";

/**
 * Styling taken from the Humor Project site (ORIGINAL):
 * deep navy background with a soft blue glow, light-blue accent,
 * muted blue-gray body text, thin blue-gray borders.
 *
 * Applied as inline style on the page root so it overrides the amber
 * variables from globals.css for these pages only.
 */
export const humorThemeStyle = {
  background:
    "radial-gradient(900px 600px at 85% 15%, rgba(40, 90, 150, 0.28), transparent 60%), radial-gradient(700px 500px at 0% 100%, rgba(20, 50, 90, 0.25), transparent 60%), linear-gradient(180deg, #0a1322 0%, #070d18 100%)",
  "--foreground": "#f1f5fb",
  "--muted": "#9db0c8",
  "--soft": "#8296b0",
  "--accent": "#7fb4ea",
  "--accent-strong": "#9cc9f5",
  "--accent-contrast": "#08111f",
  "--panel-border": "rgba(148, 170, 200, 0.2)",
  "--surface-muted": "#101b2c",
  "--card-surface": "#0d1726",
} as CSSProperties;

/** Small uppercase label, like COURSE / WORK / HELP in the sidebar. */
export const eyebrowClass =
  "text-xs font-semibold uppercase tracking-[0.2em] text-[var(--soft)]";

/** Soft panel used instead of the heavy glass cards. */
export const panelClass =
  "rounded-2xl border border-[var(--panel-border)] bg-white/[0.03] p-6 sm:p-8";
