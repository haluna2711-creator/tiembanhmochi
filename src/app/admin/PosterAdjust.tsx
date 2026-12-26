"use client";

import { useRef } from "react";
import { Cover } from "@/components/Cover";
import { parsePoster, withPosition } from "@/lib/poster";

/** Khung xem trước poster 2:3: kéo (hoặc dùng phím mũi tên) để chọn phần ảnh được giữ lại. Ảnh không bị co giãn. */
export function PosterAdjust({
  url,
  title,
  titleJp,
  onChange,
  children,
}: {
  url: string;
  title: string;
  titleJp: string;
  onChange: (url: string) => void;
  children?: React.ReactNode;
}) {
  const last = useRef<{ x: number; y: number } | null>(null);
  const pos = useRef({ x: 50, y: 50 });
  const { x, y } = parsePoster(url);
  const clamp = (v: number) => Math.min(100, Math.max(0, v));

  /** dx, dy: số pixel ảnh được kéo đi trong khung. */
  const move = (box: HTMLElement, dx: number, dy: number) => {
    const img = box.querySelector("img");
    if (!img?.naturalWidth) return;
    const { clientWidth: w, clientHeight: h } = box;
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const overX = img.naturalWidth * scale - w;
    const overY = img.naturalHeight * scale - h;
    if (overX > 1) pos.current.x = clamp(pos.current.x - (dx / overX) * 100);
    if (overY > 1) pos.current.y = clamp(pos.current.y - (dy / overY) * 100);
    onChange(withPosition(url, pos.current.x, pos.current.y));
  };

  return (
    <div
      tabIndex={url ? 0 : -1}
      role="group"
      aria-label="Căn ảnh poster: kéo ảnh hoặc dùng phím mũi tên"
      className={`relative aspect-[2/3] overflow-hidden rounded-2xl ring-1 ring-line select-none focus-visible:ring-2 focus-visible:ring-sakura ${url ? "cursor-grab touch-none active:cursor-grabbing" : ""}`}
      onPointerDown={(e) => {
        if (!url || e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        last.current = { x: e.clientX, y: e.clientY };
        pos.current = { x, y };
      }}
      onPointerMove={(e) => {
        if (!last.current) return;
        const { x: px, y: py } = last.current;
        last.current = { x: e.clientX, y: e.clientY };
        move(e.currentTarget, e.clientX - px, e.clientY - py);
      }}
      onPointerUp={() => (last.current = null)}
      onPointerCancel={() => (last.current = null)}
      onKeyDown={(e) => {
        const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
        if (!url || !step) return;
        e.preventDefault();
        pos.current = { x, y };
        move(e.currentTarget, step[0], step[1]);
      }}
    >
      <Cover src={url || null} title={title || "Poster"} titleJp={titleJp} sizes="144px" className="pointer-events-none" />
      {children}
    </div>
  );
}
