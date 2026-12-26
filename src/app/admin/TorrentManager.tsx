"use client";

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Release, Torrent } from "@/lib/types";
import { IconEdit, IconMagnet, IconPlus, IconTrash } from "@/components/Icons";
import { Button, Field, Spinner, inputCls } from "./ui";
import { uploadToStorage } from "./ReleaseEditor";

const QUALITIES = ["1080p", "720p", "480p", "4K"];

/** Lấy tên file từ magnet (tham số dn=) để đoán chất lượng. */
function parseMagnet(magnet: string) {
  let name = "";
  try {
    const dn = magnet.match(/[?&]dn=([^&]+)/)?.[1];
    if (dn) name = decodeURIComponent(dn.replace(/\+/g, " "));
  } catch {}
  const quality = (name.match(/(2160p|1080p|720p|480p|4K)/i)?.[1] ?? "").replace(/2160p/i, "4K");
  return { name, quality };
}

type Form = { label: string; quality: string; size: string; sub_type: string; magnet: string; torrent_url: string };

const toForm = (t: Torrent | null, release: Release): Form => ({
  label: t?.label ?? "",
  quality: t?.quality ?? "1080p",
  size: t?.size ?? "",
  sub_type: t?.sub_type ?? "Softsub",
  magnet: t?.magnet ?? "",
  torrent_url: t?.torrent_url ?? "",
});

/** Mỗi phim có nhiều link torrent (Season, SP, OVA…), sắp theo sort_order. */
export function TorrentManager({ sb, release }: { sb: SupabaseClient; release: Release }) {
  const [items, setItems] = useState<Torrent[]>([]);
  // null = đang đóng form, "new" = thêm mới, còn lại = id link đang sửa
  const [editing, setEditing] = useState<string | null>(null);
  const [f, setF] = useState<Form>(() => toForm(null, release));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const current = items.find((t) => t.id === editing) ?? null;

  const load = useCallback(async () => {
    const { data, error } = await sb
      .from("torrents")
      .select("*")
      .eq("release_id", release.id)
      .order("sort_order")
      .order("created_at");
    if (error) setMsg({ ok: false, text: error.message });
    setItems((data as Torrent[]) ?? []);
    setLoading(false);
  }, [sb, release.id]);

  useEffect(() => {
    load();
  }, [load]);

  const open = (t: Torrent | null) => {
    setEditing(t?.id ?? "new");
    setF(toForm(t, release));
    setMsg(null);
  };

  const onMagnet = (m: string) => {
    const p = parseMagnet(m);
    setF((s) => ({ ...s, magnet: m, quality: p.quality || s.quality }));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.label.trim()) return setMsg({ ok: false, text: "Hãy đặt tên cho link" });
    const magnet = f.magnet.trim() || null;
    const torrent_url = f.torrent_url.trim() || null;
    if (!magnet && !torrent_url) return setMsg({ ok: false, text: "Cần ít nhất magnet hoặc file .torrent" });
    setBusy(true);
    setMsg(null);
    const row = {
      label: f.label.trim(),
      quality: f.quality || null,
      size: f.size.trim() || null,
      sub_type: f.sub_type || null,
      magnet,
      torrent_url,
    };
    // Chỉ đổi ngày cập nhật khi link thật sự thay đổi (sửa tên thì không)
    const changed = current && (current.magnet !== magnet || current.torrent_url !== torrent_url);
    const { error } = current
      ? await sb
          .from("torrents")
          .update(changed ? { ...row, created_at: new Date().toISOString() } : row)
          .eq("id", current.id)
      : await sb.from("torrents").insert({
          ...row,
          release_id: release.id,
          sort_order: Math.max(0, ...items.map((t) => t.sort_order)) + 1,
        });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: current ? "Đã cập nhật link ✓" : "Đã thêm link ✓" });
    setEditing(null);
    load();
  };

  const remove = async (t: Torrent) => {
    if (!confirm(`Xoá link “${t.label}”?`)) return;
    setBusy(true);
    const { error } = await sb.from("torrents").delete().eq("id", t.id);
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    if (editing === t.id) setEditing(null);
    setMsg({ ok: true, text: "Đã xoá link" });
    load();
  };

  const move = async (i: number, step: -1 | 1) => {
    const next = [...items];
    [next[i], next[i + step]] = [next[i + step], next[i]];
    setItems(next);
    setBusy(true);
    const results = await Promise.all(
      next.map((t, n) => sb.from("torrents").update({ sort_order: n + 1 }).eq("id", t.id)),
    );
    setBusy(false);
    const error = results.find((r) => r.error)?.error;
    setMsg(error ? { ok: false, text: error.message } : null);
    load();
  };

  const uploadTorrent = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadToStorage(sb, file, "torrents");
      const p = parseMagnet(`?dn=${encodeURIComponent(file.name)}`);
      setF((s) => ({ ...s, torrent_url: url, quality: p.quality || s.quality }));
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
    setUploading(false);
  };

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <span className="grid h-9 w-9 place-items-center rounded-2xl bg-matcha/20 text-matcha-deep">
          <IconMagnet />
        </span>
        <h3 className="font-display text-lg font-black">Link torrent</h3>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
            items.length ? "bg-matcha/20 text-matcha-deep" : "bg-surface-2 text-muted"
          }`}
        >
          {items.length ? `${items.length} link` : "Chưa có link"}
        </span>
      </div>

      {msg && (
        <p
          className={`mb-3 rounded-2xl px-4 py-3 text-sm font-semibold ${
            msg.ok ? "bg-matcha/20 text-matcha-deep" : "bg-red-500/10 text-red-600 dark:text-red-300"
          }`}
        >
          {msg.text}
        </p>
      )}

      {items.length > 0 && (
        <ul className="mb-3 divide-y divide-line rounded-3xl bg-surface ring-1 ring-line">
          {items.map((t, i) => (
            <li key={t.id} className="flex items-center gap-2 p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-extrabold">{t.label}</p>
                <p className="truncate text-xs text-muted">
                  {[t.quality, t.sub_type, t.size].filter(Boolean).join(" · ")}
                </p>
              </div>
              <Button type="button" variant="ghost" className="!px-3" aria-label="Đưa lên" onClick={() => move(i, -1)} disabled={busy || i === 0}>
                ↑
              </Button>
              <Button type="button" variant="ghost" className="!px-3" aria-label="Đưa xuống" onClick={() => move(i, 1)} disabled={busy || i === items.length - 1}>
                ↓
              </Button>
              <Button type="button" variant="ghost" className="!px-3" aria-label="Sửa" onClick={() => open(t)} disabled={busy || uploading}>
                <IconEdit />
              </Button>
              <Button type="button" variant="danger" className="!px-3" aria-label="Xoá" onClick={() => remove(t)} disabled={busy}>
                <IconTrash />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {loading ? (
        <div className="skeleton h-40 rounded-3xl" />
      ) : editing === null ? (
        <Button type="button" variant="matcha" onClick={() => open(null)} disabled={busy}>
          <IconPlus /> Thêm link
        </Button>
      ) : (
        <form onSubmit={save} className="space-y-3 rounded-3xl bg-surface p-4 ring-1 ring-line">
          <p className="font-display font-black">{current ? `Sửa: ${current.label}` : "Thêm link mới"}</p>
          <Field label="Tên link">
            <input
              className={inputCls}
              value={f.label}
              onChange={(e) => setF({ ...f, label: e.target.value })}
              placeholder="Season 1, SP, OVA, Movie…"
            />
          </Field>
          <Field label="Magnet">
            <input
              className={`${inputCls} font-mono text-xs`}
              value={f.magnet}
              onChange={(e) => onMagnet(e.target.value)}
              placeholder="magnet:?xt=urn:btih:…"
            />
          </Field>
          <Field label="hoặc file .torrent">
            <div className="flex gap-2">
              <input
                className={inputCls}
                value={f.torrent_url}
                onChange={(e) => setF({ ...f, torrent_url: e.target.value })}
                placeholder="URL file .torrent"
              />
              <label className="press grid shrink-0 cursor-pointer place-items-center rounded-2xl bg-surface-2 px-4 text-xs font-extrabold ring-1 ring-line">
                {uploading ? <Spinner /> : "Tải lên"}
                <input
                  type="file"
                  accept=".torrent,application/x-bittorrent"
                  className="hidden"
                  onChange={(e) => uploadTorrent(e.target.files?.[0])}
                />
              </label>
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Chất lượng">
              <select className={inputCls} value={f.quality} onChange={(e) => setF({ ...f, quality: e.target.value })}>
                {QUALITIES.map((q) => (
                  <option key={q}>{q}</option>
                ))}
              </select>
            </Field>
            <Field label="Dung lượng">
              <input
                className={inputCls}
                value={f.size}
                onChange={(e) => setF({ ...f, size: e.target.value })}
                placeholder="15.6 GB"
              />
            </Field>
          </div>
          <Field label="Loại sub">
            <select className={inputCls} value={f.sub_type} onChange={(e) => setF({ ...f, sub_type: e.target.value })}>
              <option>Softsub</option>
              <option>Hardsub</option>
            </select>
          </Field>

          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="matcha" disabled={busy || uploading}>
              {busy && <Spinner />} {current ? "Cập nhật link" : "Lưu link"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(null)} disabled={busy || uploading}>
              Huỷ
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
