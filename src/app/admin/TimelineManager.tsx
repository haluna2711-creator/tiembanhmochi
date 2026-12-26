"use client";

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { IconChevron } from "@/components/Icons";
import { STAFF_ROLES } from "@/lib/staff";
import type { Release } from "@/lib/types";
import { Button, Field, Spinner, inputCls } from "./ui";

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
const fullDate = (d: string) => `${dayMonth(d)}/${d.slice(0, 4)}`;
/** Note có rơi vào ngày d không (kể cả việc kéo dài nhiều ngày). */
const onDay = (t: Task, d: string) => d >= (t.start_date ?? t.due_date) && d <= t.due_date;
const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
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
  const [filter, setFilter] = useState<"open" | "done" | "all">("all");
  const [now, setNow] = useState(today);
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [day, setDay] = useState(today);
  const film = f.release_id; // chủ đề đang chọn ở khung note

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
    // Realtime: ai thêm / sửa / xoá note thì lịch tự cập nhật
    const channel = sb
      .channel(`work_tasks-${Date.now()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "work_tasks" }, () => load())
      .subscribe();
    const clock = setInterval(() => setNow(today()), 60_000);
    window.addEventListener("focus", load);
    return () => {
      sb.removeChannel(channel);
      clearInterval(clock);
      window.removeEventListener("focus", load);
    };
  }, [sb, load]);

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

  const pickDay = (d: string) => {
    setDay(d);
    setMonth(d.slice(0, 7));
    if (!editing) set("due_date", d);
  };

  const reset = () => {
    setEditing(null);
    setF((s) => ({ ...EMPTY, release_id: s.release_id, due_date: day }));
  };

  const open = (t: Task) => {
    setF({ release_id: t.release_id ?? "", title: t.title, role: t.role ?? "", assignee: t.assignee ?? "", start_date: t.start_date ?? "", due_date: t.due_date, status: t.status, note: t.note ?? "" });
    setEditing(t.id);
    document.getElementById("note-form")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const row = {
      release_id: f.release_id || null,
      title: f.title.trim(),
      role: f.role.trim() || null,
      assignee: f.assignee.trim() || null,
      start_date: f.start_date || null,
      due_date: f.due_date || day,
      status: f.status,
      note: f.note.trim() || null,
    };
    const table = sb.from("work_tasks");
    if (await run(editing ? table.update(row).eq("id", editing) : table.insert(row))) {
      setDay(row.due_date);
      setMonth(row.due_date.slice(0, 7));
      setEditing(null);
      setF({ ...EMPTY, release_id: f.release_id, due_date: row.due_date });
    }
  };

  const remove = (t: Task) => {
    if (confirm(`Xoá việc “${t.title}”?`)) run(sb.from("work_tasks").delete().eq("id", t.id));
  };

  const shown = tasks.filter(
    (t) => (filter === "all" || (filter === "done") === (t.status === "done")) && (!film || t.release_id === film),
  );
  const filmName = (id: string | null) => releases.find((r) => r.id === id)?.title ?? "Việc chung";
  const byDate = new Map<string, Task[]>();
  for (const t of shown) byDate.set(t.due_date, [...(byDate.get(t.due_date) ?? []), t]);

  const [y, m] = month.split("-").map(Number);
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const cells = Array.from({ length: Math.ceil((lead + new Date(y, m, 0).getDate()) / 7) * 7 }, (_, i) =>
    new Date(y, m - 1, i - lead + 1).toLocaleDateString("en-CA"),
  );
  const shiftMonth = (n: number) => setMonth(new Date(y, m - 1 + n, 1).toLocaleDateString("en-CA").slice(0, 7));
  const dayTasks = tasks.filter((t) => onDay(t, day));
  const navCls = "press grid h-10 w-10 place-items-center rounded-full bg-surface ring-1 ring-line";

  const calendar = (
    <section aria-label="Lịch tháng" className="rounded-3xl bg-surface p-3 ring-1 ring-line sm:p-4">
      <div className="flex items-center gap-2">
        <h2 className="mr-auto font-display text-xl font-black">Tháng {m}/{y}</h2>
        <button type="button" className="press h-10 rounded-full px-4 text-sm font-bold ring-1 ring-line" onClick={() => pickDay(now)}>Hôm nay</button>
        <button type="button" aria-label="Tháng trước" className={navCls} onClick={() => shiftMonth(-1)}><IconChevron dir="left" className="h-4 w-4" /></button>
        <button type="button" aria-label="Tháng sau" className={navCls} onClick={() => shiftMonth(1)}><IconChevron dir="right" className="h-4 w-4" /></button>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs font-extrabold text-muted">
        {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((d) => {
          const list = tasks.filter((t) => onDay(t, d));
          return (
            <button
              key={d}
              type="button"
              aria-pressed={d === day}
              aria-label={`${fullDate(d)}, ${list.length} note`}
              onClick={() => pickDay(d)}
              className={`flex min-h-14 min-w-0 flex-col gap-0.5 rounded-xl p-1 text-left ring-inset sm:min-h-24 ${d === day ? "bg-surface-2 ring-2 ring-sakura-deep" : "ring-1 ring-line"} ${d.startsWith(month) ? "" : "opacity-40"}`}
            >
              <span className={`grid h-6 w-6 place-items-center rounded-full text-xs font-extrabold ${d === now ? "bg-sakura-deep text-white" : ""}`}>{Number(d.slice(8))}</span>
              {list.slice(0, 3).map((t) => (
                <span key={t.id} className={`flex min-w-0 items-center gap-1 text-[0.7rem] font-bold ${film && t.release_id !== film ? "opacity-35" : ""}`}>
                  <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS[t.status].dot}`} />
                  <span className="hidden truncate sm:block">{t.title}</span>
                </span>
              ))}
              {list.length > 3 && <span className="text-[0.7rem] text-muted">+{list.length - 3}</span>}
            </button>
          );
        })}
      </div>
      <div className="mt-4">
        <p className="text-sm font-extrabold">Ngày {fullDate(day)}</p>
        {dayTasks.length ? (
          <ul className="mt-2 space-y-1">
            {dayTasks.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => open(t)} className="w-full rounded-2xl bg-surface-2 px-3 py-2 text-left text-sm break-words">
                  <b>{t.title}</b> <span className="text-muted">({filmName(t.release_id)})</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-muted">Chưa có note. Nhập ở khung bên cạnh để thêm vào ngày này.</p>
        )}
      </div>
    </section>
  );

  const form = (
    <form id="note-form" onSubmit={save} className="space-y-4 rounded-3xl bg-surface p-4 ring-2 ring-sakura sm:p-5">
      <Field label="Chủ đề (phim)">
        <select className={inputCls} value={f.release_id} onChange={(e) => set("release_id", e.target.value)}>
          <option value="">Việc chung</option>
          {releases.map((r) => (
            <option key={r.id} value={r.id}>{r.title}</option>
          ))}
        </select>
      </Field>
      <Field label="Nội dung note *">
        <input className={inputCls} required value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="Dịch tập 3" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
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
        <Field label="Ngày note *">
          <input className={inputCls} type="date" required min={f.start_date || undefined} value={f.due_date || day} onChange={(e) => set("due_date", e.target.value)} />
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
          {busy && <Spinner />} {editing ? "Lưu thay đổi" : "Thêm note"}
        </Button>
        {editing && (
          <Button type="button" variant="ghost" onClick={reset}>Huỷ</Button>
        )}
      </div>
    </form>
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <a href="#" className="inline-flex items-center gap-1 text-sm font-bold text-muted hover:text-ink">
        <IconChevron dir="left" className="h-4 w-4" /> Kho bánh
      </a>
      <h1 className="mt-2 mb-6 font-display text-3xl font-black">Tiến độ làm việc</h1>
      {error && <p role="alert" className="mb-4 rounded-2xl bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-600 dark:text-red-300">{error}</p>}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        {calendar}
        {form}
      </div>

      <h2 className="mt-10 mb-3 font-display text-2xl font-black break-words">Timeline: {film ? filmName(film) : "tất cả phim"}</h2>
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
      </div>

      {loading ? (
        <div className="grid place-items-center py-24 text-sakura-deep">
          <Spinner className="h-8 w-8" />
        </div>
      ) : !shown.length ? (
        !error && <p className="py-16 text-center text-sm text-muted">Chưa có note nào trong mục này.</p>
      ) : (
        [...byDate].map(([date, list]) => (
          <section key={date} className="mt-6">
            <h3 className="font-display text-lg font-black">{fullDate(date)}</h3>
            <ol className="mt-3 ml-2 space-y-4 border-l-2 border-line pl-6">
              {list.map((t) => {
                const left = daysBetween(now, t.due_date);
                const late = t.status !== "done" && left < 0;
                return (
                  <li key={t.id} className="relative">
                    <span aria-hidden className={`absolute top-5 -left-[2.05rem] h-4 w-4 rounded-full ring-4 ring-bg ${late ? "bg-red-500" : STATUS[t.status].dot}`} />
                      <div className={`rounded-3xl bg-surface p-4 ring-1 ${late ? "ring-red-500/50" : "ring-line"}`}>
                        <p className={`text-xs font-extrabold ${late ? "text-red-600 dark:text-red-300" : "text-muted"}`}>
                          {t.start_date ? `${dayMonth(t.start_date)} đến ` : "Hạn "}
                          {dayMonth(t.due_date)}
                          {t.status !== "done" && (late ? `, trễ ${-left} ngày` : left === 0 ? ", đến hạn hôm nay" : `, còn ${left} ngày`)}
                        </p>
                        <p className="mt-1 font-extrabold break-words">{t.title}</p>
                        <p className="text-sm text-muted">{[filmName(t.release_id), t.role, t.assignee].filter(Boolean).join(" · ")}</p>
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
                  </li>
                );
              })}
            </ol>
          </section>
        ))
      )}
    </div>
  );
}
