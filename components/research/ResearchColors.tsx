"use client";
import { DOCUMENT_PEN_COLORS, type DocumentPenColor } from "@/lib/documentPen";

export function ResearchColors({
  color,
  disabled = false,
  onChange,
  label = "批注颜色",
}: {
  color: DocumentPenColor;
  disabled?: boolean;
  onChange: (color: DocumentPenColor) => void;
  label?: string;
}) {
  return (
    <div className="rp-palette" role="group" aria-label={label}>
      <span>{label}</span>
      {(Object.keys(DOCUMENT_PEN_COLORS) as DocumentPenColor[]).map((key) => {
        const option = DOCUMENT_PEN_COLORS[key],
          picked = color === key;
        return (
          <button
            key={key}
            type="button"
            aria-label={option.label + "色" + label}
            aria-pressed={picked}
            disabled={disabled}
            onClick={() => onChange(key)}
          >
            <i aria-hidden="true" style={{ background: option.stroke }}>
              {picked ? "✓" : ""}
            </i>
            {option.label}色
          </button>
        );
      })}
      <small aria-live="polite">已选{DOCUMENT_PEN_COLORS[color].label}色</small>
    </div>
  );
}
