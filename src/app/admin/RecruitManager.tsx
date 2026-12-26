"use client";

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { APPLICATION_STATUS, RECRUIT_ROLES, type RecruitRole } from "@/lib/recruit";
import { timeAgo } from "@/lib/utils";
import { uploadToStorage } from "./ReleaseEditor";
import { AdminPage, Button, Spinner, inputCls } from "./ui";

interface RoleRow {
  role: RecruitRole;
  is_open: boolean;
  test_url: string | null;
}
interface Application {
  id: string;
  role: RecruitRole;
  name: string;
  facebook: string;
  email: string;
  answers: { q: string; a: string }[];
  test_due: string | null;
  status: keyof typeof APPLICATION_STATUS;
  created_at: string;
}

const errorText = (m: string) =>
  /recruit_roles|applications|schema cache/i.test(m) ? "Chưa có bảng tuyển dụng. Hãy chạy file supabase/add-recruit.sql trong Supabase → SQL Editor." : m;

function RoleSettings({ sb, row, onSaved }: { sb: SupabaseClient; row: RoleRow; onSaved: () => void }) {
  const [url, setUrl] = useState(row.test_url ?? "");
  const [open, setOpen] = useState(row.is_open);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (url.trim() && !/^https:\/\/\S+$/.test(url.trim())) return setMsg("Link phải bắt đầu bằng https://");
    setBusy(true);
    const { error } = await sb.from("recruit_roles").update({ test_url: url.trim() || null, is_open: open }).eq("role", row.role);
    setBusy(false);
    setMsg(error ? errorText(error.message) : "Đã lưu ✓");
    if (!error) onSaved();
  };

  const upload = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      setUrl(await uploadToStorage(sb, file, "tests"));
      setMsg("Đã tải file lên. Bấm “Lưu” để áp dụng.");
    } catch (e) {
      setMsg(`Tải file lỗi: ${(e as Error).message}`);
    }
    setBusy(false);
  };

  return (
    <form onSubmit={save} className="space-y-3 rounded-3xl bg-surface p-4 ring-1 ring-line">
      <div className="flex items-center justify-between gap-3">
        <p className="font-extrabold">{RECRUIT_ROLES[row.role].label}</p>
        <label className="flex items-center gap-2 text-sm font-bold">
          <input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} className="h-5 w-5 accent-[var(--sakura-deep)]" />
          Đang tuyển
        </label>
      </div>
      <input className={inputCls} aria-label={`Link bài test ${RECRUIT_ROLES[row.role].label}`} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Link bài test (Google Drive…)" />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" className="h-10 px-4" disabled={busy}>{busy && <Spinner />} Lưu</Button>
        <label className="press cursor-pointer rounded-full bg-surface-2 px-4 py-2.5 text-sm font-extrabold ring-1 ring-line">
          Tải file test lên
          <input type="file" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
        </label>
        {msg && <span role="status" className="text-sm font-semibold text-muted">{msg}</span>}
      </div>
    </form>
  );
}

export function RecruitManager({ sb }: { sb: SupabaseClient }) {
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [items, setItems] = useState<Application[]>([]);
  const [filter, setFilter] = useState<Application["status"] | "all">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [r, a] = await Promise.all([
      sb.from("recruit_roles").select("*").order("role"),
      sb.from("applications").select("*").order("created_at", { ascending: false }).limit(500),
    ]);
    const err = r.error ?? a.error;
    setError(err ? errorText(err.message) : "");
    setRoles((r.data ?? []) as RoleRow[]);
    setItems((a.data ?? []) as Application[]);
    setLoading(false);
  }, [sb]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (req: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await req;
    if (error) return setError(errorText(error.message));
    await load();
  };

  const shown = items.filter((x) => filter === "all" || x.status === filter);

  return (
    <AdminPage title="Tuyển dụng">
      {loading ? (
        <div className="grid place-items-center py-24 text-sakura-deep"><Spinner className="h-8 w-8" /></div>
      ) : (
        <>
          {error && <p className="mb-4 rounded-2xl bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-600 dark:text-red-300">{error}</p>}
          <h2 className="font-display text-lg font-black">Bài test</h2>
          <div className="mt-3 space-y-3">
            {roles.map((r) => (
              <RoleSettings key={r.role} sb={sb} row={r} onSaved={load} />
            ))}
          </div>

          <h2 className="mt-8 font-display text-lg font-black">Đơn ứng tuyển ({shown.length})</h2>
          <select aria-label="Lọc đơn" className={`${inputCls} mt-3`} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            <option value="all">Tất cả</option>
            {Object.entries(APPLICATION_STATUS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          {!shown.length && <p className="py-12 text-center text-sm text-muted">Chưa có đơn nào.</p>}
          <ul className="mt-4 space-y-3">
            {shown.map((x) => (
              <li key={x.id} className="rounded-3xl bg-surface p-4 ring-1 ring-line">
                <p className="font-extrabold break-words">{x.name}</p>
                <p className="text-sm text-muted">
                  {RECRUIT_ROLES[x.role]?.label ?? x.role} · gửi {timeAgo(x.created_at)}
                  {x.test_due && ` · hẹn nộp test ${x.test_due.split("-").reverse().join("/")}`}
                </p>
                <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-bold text-sakura-deep">
                  {/^https:\/\//.test(x.facebook) && <a href={x.facebook} target="_blank" rel="noreferrer" className="break-all underline">Facebook</a>}
                  <a href={`mailto:${x.email}`} className="break-all underline">{x.email}</a>
                </p>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-bold">Xem câu trả lời</summary>
                  <dl className="mt-2 space-y-2 text-sm">
                    {(Array.isArray(x.answers) ? x.answers : []).map((qa, i) => (
                      <div key={i}>
                        <dt className="font-bold text-muted">{String(qa?.q ?? "")}</dt>
                        <dd className="break-words whitespace-pre-line">{String(qa?.a ?? "")}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
                <div className="mt-3 flex items-center gap-2">
                  <select
                    aria-label={`Trạng thái đơn của ${x.name}`}
                    value={x.status}
                    onChange={(e) => run(sb.from("applications").update({ status: e.target.value }).eq("id", x.id))}
                    className="h-10 rounded-full bg-surface-2 px-4 text-sm font-bold ring-1 ring-line"
                  >
                    {Object.entries(APPLICATION_STATUS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                  <Button variant="danger" className="ml-auto h-10 px-4" onClick={() => confirm(`Xoá đơn của ${x.name}?`) && run(sb.from("applications").delete().eq("id", x.id))}>
                    Xoá
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </AdminPage>
  );
}
