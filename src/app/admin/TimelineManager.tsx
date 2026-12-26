"use client";

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { IconPlus } from "@/components/Icons";
import { STAFF_ROLES } from "@/lib/staff";
import type { Release } from "@/lib/types";
import { AdminPage, Button, Field, Spinner, inputCls } from "./ui";

type Status = "todo" | "doing" | "done";

interface Task {
  id: string;
  release_id: string | null;
  title: string;
  role: string | null;
  assignee: string | null;
  start_date: string | null;
  due_date: string;
  status: Status;
  note: string | null;
}

const STATUS: Record<Status, { label: string; dot: string }> = {
  todo: { label: "Chưa làm", dot: "bg-line" },
  doing: { label: "Đang làm", dot: "bg-yuzu" },
  done: { label: "Đã xong", dot: "bg-matcha" },
};

const EMPTY = { release_id: "", title: "", role: "", assignee: "", start_date: "", due_date: "", status: "todo" as Status, note: "" };
type Form = typeof EMPTY;

/** Ngày hôm nay theo giờ máy, dạng YYYY-MM-DD để so sánh với cột date. */
const today = () => new Date().toLocaleDateString("en-CA");
const dayMonth = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

function errorText(message: string) {
  return /work_tasks|schema cache/i.test(message)
    ? "Chưa có bảng tiến độ. Hãy chạy file supabase/add-timeline.sql trong Supabase → SQL Editor."
    : message;
}

export function TimelineManager({ sb, releases }: { sb: SupabaseClient; releases: Release[] }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null); // id việc đang sửa, hoặc "new"
  const [f, setF] = useState<Form>(EMPTY);
  const [filter, setFilter] = useState<"open" | "done" | "all">("open");
  const [film, setFilm] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await sb.from("work_tasks").select("*").order("due_date").order("created_at").limit(1000);
    if (error) setError(errorText(error.message));
    else {
      setError("");
      setTasks((data ?? []) as Task[]);
    }
    setLoading(false);
  }, [sb]);

  useEffect(() => {
    load();
  }, [load]);

  /** Chạy một lệnh ghi, báo lỗi nếu có, rồi tải lại danh sách. */
  const run = async (req: PromiseLike<{ error: { message: string } | null }>) => {
    setBusy(true);
    const { error } = await req;
    setBusy(false);
    if (error) {
      setError(errorText(error.message));
      return false;
    }
    await load();
    return true;
  };

  const set = (k: keyof Form, v: string) => setF((s) => ({ ...s, [k]: v }));

  const open = (t: Task | null) => {
    setF(
      t
        ? { release_id: t.release_id ?? "", title: t.title, role: t.role ?? "", assignee: t.assignee ?? "", start_date: t.start_date ?? "", due_date: t.due_date, status: t.status, note: t.note ?? "" }
        : { ...EMPTY, release_id: film },
    );
    setEditing(t?.id ?? "new");
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const row = {
      release_id: f.release_id || null,
      title: f.title.trim(),
      role: f.role.trim() || null,
      assignee: f.assignee.trim() || null,
      start_date: f.start_date || null,
      due_date: f.due_date,
      status: f.status,
      note: f.note.trim() || null,
    };
    const table = sb.from("work_tasks");
    if (await run(editing === "new" ? table.insert(row) : table.update(row).eq("id", editing!))) setEditing(null);
  };

  const remove = (t: Task) => {
    if (confirm(`Xoá việc “${t.title}”?`)) run(sb.from("work_tasks").delete().eq("id", t.id));
  };

  const shown = tasks.filter(
    (t) => (filter === "all" || (filter === "done") === (t.status === "done")) && (!film || t.release_id === film),
  );
  // Đã sắp theo hạn từ database, chỉ cần gom theo tháng
  const months = new Map<string, Task[]>();
  for (const t of shown) months.set(t.due_date.slice(0, 7), [...(months.get(t.due_date.slice(0, 7)) ?? []), t]);
  const now = today();

  const form = (
    <form onSubmit={save} className="space-y-4 rounded-3xl bg-surface p-4 ring-2 ring-sakura sm:p-5">
      <Field label="Công việc *">
        <input className={inputCls} required autoFocus value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="Dịch tập 3" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Phim">
          <select className={inputCls} value={f.release_id} onChange={(e) => set("release_id", e.target.value)}>
            <option value="">Việc chung</option>
            {releases.map((r) => (
              <option key={r.id} value={r.id}>{r.title}</option>
            ))}
          </select>
        </Field>
        <Field label="Trạng thái">
          <select className={inputCls} value={f.status} onChange={(e) => set("status", e.target.value)}>
            {Object.entries(STATUS).map(([k, s]) => (
              <option key={k} value={k}>{s.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Công đoạn">
          <input className={inputCls} list="task-roles" value={f.role} onChange={(e) => set("role", e.target.value)} />
        </Field>
        <Field label="Người làm">
          <input className={inputCls} value={f.assignee} onChange={(e) => set("assignee", e.target.value)} />
        </Field>
        <Field label="Ngày bắt đầu">
          <input className={inputCls} type="date" max={f.due_date || undefined} value={f.start_date} onChange={(e) => set("start_date", e.target.value)} />
        </Field>
        <Field label="Hạn xong *">
          <input className={inputCls} type="date" required min={f.start_date || undefined} value={f.due_date} onChange={(e) => set("due_date", e.target.value)} />
        </Field>
      </div>
      <datalist id="task-roles">
        {STAFF_ROLES.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>
      <Field label="Ghi chú">
        <textarea className={`${inputCls} min-h-20 resize-y`} value={f.note} onChange={(e) => set("note", e.target.value)} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy && <Spinner />} {editing === "new" ? "Thêm việc" : "Lưu thay đổi"}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
          Huỷ
        </Button>
      </div>
    </form>
  );

  return (
    <AdminPage title="Tiến độ làm việc">
      <div className="flex flex-wrap items-center gap-2">
        {([["open", "Chưa xong"], ["done", "Đã xong"], ["all", "Tất cả"]] as const).map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={filter === k}
            onClick={() => setFilter(k)}
            className={`press rounded-full px-4 py-2 text-sm font-bold ring-1 ${filter === k ? "bg-sakura-deep text-white ring-sakura-deep" : "bg-surface text-ink ring-line"}`}
          >
            {label}
          </button>
        ))}
        <Button className="ml-auto" onClick={() => open(null)}>
          <IconPlus /> Thêm việc
        </Button>
      </div>
      <select aria-label="Lọc theo phim" className={`${inputCls} mt-3`} value={film} onChange={(e) => setFilm(e.target.value)}>
        <option value="">Tất cả phim</option>
        {releases.map((r) => (
          <option key={r.id} value={r.id}>{r.title}</option>
        ))}
      </select>

      {error && <p className="mt-4 rounded-2xl bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-600 dark:text-red-300">{error}</p>}
      {editing === "new" && <div className="mt-4">{form}</div>}

      {loading ? (
        <div className="grid place-items-center py-24 text-sakura-deep">
          <Spinner className="h-8 w-8" />
        </div>
      ) : !shown.length ? (
        !error && <p className="py-16 text-center text-sm text-muted">Chưa có việc nào. Bấm “Thêm việc” để lên lịch.</p>
      ) : (
        [...months].map(([month, list]) => (
          <section key={month} className="mt-8">
            <h2 className="font-display text-lg font-black">Tháng {Number(month.slice(5))}/{month.slice(0, 4)}</h2>
            <ol className="mt-3 ml-2 space-y-4 border-l-2 border-line pl-6">
              {list.map((t) => {
                const left = daysBetween(now, t.due_date);
                const late = t.status !== "done" && left < 0;
                const filmName = releases.find((r) => r.id === t.release_id)?.title;
                return (
                  <li key={t.id} className="relative">
                    <span aria-hidden className={`absolute top-5 -left-[2.05rem] h-4 w-4 rounded-full ring-4 ring-bg ${late ? "bg-red-500" : STATUS[t.status].dot}`} />
                    {editing === t.id ? (
                      form
                    ) : (
                      <div className={`rounded-3xl bg-surface p-4 ring-1 ${late ? "ring-red-500/50" : "ring-line"}`}>
                        <p className={`text-xs font-extrabold ${late ? "text-red-600 dark:text-red-300" : "text-muted"}`}>
                          {t.start_date ? `${dayMonth(t.start_date)} đến ` : "Hạn "}
                          {dayMonth(t.due_date)}
                          {t.status !== "done" && (late ? `, trễ ${-left} ngày` : left === 0 ? ", đến hạn hôm nay" : `, còn ${left} ngày`)}
                        </p>
                        <p className="mt-1 font-extrabold break-words">{t.title}</p>
                        <p className="text-sm text-muted">{[filmName ?? "Việc chung", t.role, t.assignee].filter(Boolean).join(" · ")}</p>
                        {t.note && <p className="mt-2 text-sm whitespace-pre-line break-words">{t.note}</p>}
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Trạng thái của ${t.title}`}
                            disabled={busy}
                            value={t.status}
                            onChange={(e) => run(sb.from("work_tasks").update({ status: e.target.value }).eq("id", t.id))}
                            className="h-10 rounded-full bg-surface-2 px-4 text-sm font-bold ring-1 ring-line"
                          >
                            {Object.entries(STATUS).map(([k, s]) => (
                              <option key={k} value={k}>{s.label}</option>
                            ))}
                          </select>
                          <Button variant="ghost" className="ml-auto h-10 px-4" onClick={() => open(t)}>Sửa</Button>
                          <Button variant="danger" className="h-10 px-4" disabled={busy} onClick={() => remove(t)}>Xoá</Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        ))
      )}
    </AdminPage>
  );
}
