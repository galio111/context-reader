"use client";

import dynamic from "next/dynamic";
import styles from "./BookReader.module.css";

// Keep the lazy chunk's Suspense boundary inside the popup, even on a cold open.
export const PopupLookup = dynamic(() => import("./BookLookup"), { loading: () => null });

export function PopupTransparency({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return <label className={styles.transparency}>
    <span>透明度</span>
    <input type="range" min="0" max="80" value={value} aria-label="浮窗背景透明度"
      aria-valuetext={value + "%"} onChange={event => onChange(event.target.valueAsNumber)} />
    <output aria-hidden="true">{value}%</output>
  </label>;
}
