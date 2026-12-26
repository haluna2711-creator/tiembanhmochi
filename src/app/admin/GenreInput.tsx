"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { IconX } from "@/components/Icons";
import { normalize } from "@/lib/utils";
import { inputCls } from "./ui";

/** Khoá so trùng: không phân biệt hoa thường, dấu và khoảng trắng thừa. */
const keyOf = (s: string) => normalize(s.normalize("NFC")).trim().replace(/\s+/g, " ");

/** Chọn thể loại dạng tag. `value` vẫn là chuỗi cách nhau bởi dấu phẩy. */
export function GenreInput({ sb, value, onChange }: { sb: SupabaseClient; value: string; onChange: (v: string) => void }) {
  const [all, setAll] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);

  // Gom thể loại của mọi phim, cái dùng nhiều đứng trước
  useEffect(() => {
    sb.from("releases").select("genres").limit(1000).then(({ data }) => {
      const found = new Map<string, { name: string; n: number }>();
      for (const g of (data ?? []).flatMap((r) => (r.genres ?? []) as string[])) {
        const k = keyOf(g);
        if (!k) continue;
        const item = found.get(k) ?? { name: g.trim(), n: 0 };
        found.set(k, { ...item, n: item.n + 1 });
      }
      setAll([...found.values()].sort((a, b) => b.n - a.n).map((x) => x.name));
    });
  }, [sb]);

  const tags = value.split(",").map((t) => t.trim()).filter(Boolean);
  const chosen = new Set(tags.map(keyOf));

  const add = (...names: string[]) => {
    const next = [...tags];
    const seen = new Set(chosen);
    for (const raw of names) {
      const k = keyOf(raw);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      next.push(all.find((g) => keyOf(g) === k) ?? raw.trim().replace(/\s+/g, " "));
    }
    onChange(next.join(", "));
    setDraft("");
    setActive(0);
  };

  const remove = (tag: string) => onChange(tags.filter((t) => t !== tag).join(", "));

  const q = keyOf(draft);
  const matches = all.filter((g) => !chosen.has(keyOf(g)) && keyOf(g).includes(q));
  const isNew = q !== "" && !chosen.has(q) && !all.some((g) => keyOf(g) === q);
  const options = isNew ? [...matches, draft.trim()] : matches;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return; // đang gõ dấu tiếng Việt
    if (e.key === "Enter") {
      e.preventDefault(); // không gửi cả form
      if (q) add(chosen.has(q) ? draft : (options[active] ?? draft));
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + options.length) % (options.length || 1));
    } else if (e.key === "Backspace" && !draft && tags.length) {
      remove(tags[tags.length - 1]);
    }
  };

  return (
    <div>
      <label htmlFor="genre-input" className="mb-1.5 block text-xs font-extrabold uppercase tracking-wide text-muted">Thể loại</label>
      {tags.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2">
          {tags.map((t) => (
            <li key={t}>
              <button type="button" aria-label={`Bỏ thể loại ${t}`} onClick={() => remove(t)} className="press flex items-center gap-1.5 rounded-full bg-sakura-deep px-3 py-1.5 text-sm font-bold text-white">
                {t} <IconX className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        id="genre-input"
        className={inputCls}
        autoComplete="off"
        value={draft}
        placeholder="Gõ để tìm hoặc thêm thể loại"
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          if (draft.trim()) add(draft); // bấm Lưu khi đang gõ dở vẫn không mất
        }}
        onChange={(e) => {
          const v = e.target.value;
          if (v.includes(",")) return add(...v.split(","));
          setDraft(v);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
      {focused && options.length > 0 && (
        <ul className="mt-2 flex max-h-48 flex-wrap gap-2 overflow-y-auto rounded-2xl bg-surface p-3 ring-1 ring-line">
          {options.map((g, i) => (
            <li key={g}>
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => add(g)}
                className={`press rounded-full px-3 py-1.5 text-sm font-bold ring-1 ${q && i === active ? "bg-surface-2 ring-sakura-deep" : "ring-line"}`}
              >
                {isNew && i === options.length - 1 ? `Thêm mới “${g}”` : g}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
