"use client";

import { useRef } from "react";

interface Props {
  label: string;
  options: string[];
  selected: number[];
  multiple?: boolean;
  onChange: (indices: number[]) => void;
  onPreview: (indices: number[]) => void;
}

export default function FallMarkerMenu({ label, options, selected, multiple = false, onChange, onPreview }: Props) {
  const summary = useRef<HTMLElement>(null);
  const selectedLabel = selected.length > 1 ? `${selected.length} selected` : options[selected[0]] ?? "None";

  return (
    <div className="text-sm font-medium text-slate-700">
      <span>{label}</span>
      <details name="fall-marker-menu" className="relative mt-1"
        onBlur={(event) => {
          if (event.currentTarget.contains(event.relatedTarget)) return;
          event.currentTarget.open = false;
          onPreview([]);
        }}
        onKeyDown={(event) => {
          const menu = event.currentTarget;
          if (event.key === "Escape" && menu.open) {
            event.preventDefault();
            menu.open = false;
            onPreview([]);
            summary.current?.focus();
            return;
          }
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          menu.open = true;
          const buttons = Array.from(menu.querySelectorAll("button"));
          const focused = buttons.findIndex((button) => button === document.activeElement);
          const next = event.key === "ArrowDown"
            ? Math.min(focused + 1, buttons.length - 1)
            : focused === -1 ? buttons.length - 1 : Math.max(focused - 1, 0);
          buttons[next]?.focus();
        }}
      >
        <summary ref={summary} aria-label={`${label}, ${selectedLabel}`}
          onPointerEnter={() => onPreview(selected)} onPointerLeave={() => onPreview([])}
          className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-md border border-slate-300 bg-white px-2 py-1.5 [&::-webkit-details-marker]:hidden">
          {selectedLabel}
          <span aria-hidden="true">▾</span>
        </summary>
        <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-48 overflow-y-auto rounded-md border border-slate-300 bg-white py-1 shadow-md">
          {["None", ...options].map((option, position) => {
            const index = position === 0 ? undefined : position - 1;
            const preview = index === undefined ? [] : [index];
            const checked = index === undefined ? selected.length === 0 : selected.includes(index);
            return (
              <li key={position}>
                <button type="button" aria-pressed={checked}
                  onPointerEnter={() => onPreview(preview)} onPointerLeave={() => onPreview([])}
                  onFocus={() => onPreview(preview)}
                  onClick={(event) => {
                    if (!multiple) {
                      const menu = event.currentTarget.closest("details");
                      if (menu) menu.open = false;
                      onPreview([]);
                      summary.current?.focus();
                    }
                    if (!multiple || index === undefined) onChange(preview);
                    else onChange(checked ? selected.filter((value) => value !== index) : [...selected, index]);
                  }}
                  className="flex w-full items-center gap-2 px-2 py-1.5 text-left hover:bg-slate-100 focus-visible:bg-slate-100 aria-pressed:font-semibold aria-pressed:text-indigo-700">
                  {multiple && index !== undefined && (
                    <span aria-hidden="true" className="grid size-4 shrink-0 place-content-center rounded border border-slate-400 text-xs">
                      {checked && "✓"}
                    </span>
                  )}
                  {option}
                </button>
              </li>
            );
          })}
        </ul>
      </details>
    </div>
  );
}
