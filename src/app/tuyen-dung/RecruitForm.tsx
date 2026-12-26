"use client";

import { useEffect, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase";
import { COMMON_QUESTIONS, LANGS, LANG_QUESTION, RECRUIT_ROLES, cleanFacebook, type RecruitRole } from "@/lib/recruit";
import { Button, Field, Spinner, inputCls } from "@/app/admin/ui";

/** Nhớ đơn đã gửi trên máy này, để ứng viên quay lại vẫn lấy được bài test. */
const SAVED = "mochi-application";
const card = "shadow-mochi mt-6 rounded-[2rem] bg-surface p-5 ring-1 ring-line sm:p-8";
const errorCls = "rounded-2xl bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-600 dark:text-red-300";

const ERRORS: Record<string, string> = {
  role_closed: "Vị trí này vừa ngừng tuyển.",
  duplicate: "Email này vừa gửi đơn cho vị trí này rồi. Tiệm sẽ liên hệ bạn sớm nhé!",
  too_many: "Hôm nay tiệm nhận quá nhiều đơn, bạn quay lại vào ngày mai nhé.",
  bad_date: "Hạn nộp phải nằm trong 60 ngày tính từ hôm nay.",
  not_found: "Không tìm thấy đơn của bạn. Bạn hãy gửi lại đơn mới.",
};
const errorText = (m: string) => Object.entries(ERRORS).find(([k]) => m.includes(k))?.[1] ?? "Chưa gửi được, bạn thử lại sau nhé.";

type Test = { due: string; url: string | null; lang?: keyof typeof LANGS | null };

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString("en-CA");

/** Trả về lời nhắc nếu sai định dạng, "" nếu ổn. */
function fieldError(name: string, value: string) {
  const v = value.trim();
  if (name === "facebook") {
    if (!v) return "Bạn chưa nhập link Facebook.";
    return cleanFacebook(v) ? "" : "Link Facebook chưa đúng. Ví dụ: https://facebook.com/ten.cua.ban";
  }
  if (!v) return "Bạn chưa nhập email.";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? "" : "Email chưa đúng. Ví dụ: tenban@gmail.com";
}

export function RecruitForm() {
  const sb = getBrowserSupabase();
  const [open, setOpen] = useState<RecruitRole[] | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [role, setRole] = useState<RecruitRole | "">("");
  const [appId, setAppId] = useState("");
  const [ready, setReady] = useState(false);
  const [due, setDue] = useState("");
  const [test, setTest] = useState<Test | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errs, setErrs] = useState<Record<string, string>>({});

  useEffect(() => {
    try {
      setAppId(localStorage.getItem(SAVED) ?? "");
    } catch {}
    if (!sb) return setOpen([]);
    sb.rpc("recruit_open_roles").then(({ data, error }) => {
      if (error) setError("Trang tuyển dụng chưa sẵn sàng, bạn quay lại sau nhé.");
      setOpen(((data ?? []) as string[]).filter((r): r is RecruitRole => r in RECRUIT_ROLES));
    });
  }, [sb]);

  // Đã chọn ngày từ trước thì hiện lại luôn (gửi ngày trống: database chỉ trả kết quả khi đơn đã có hạn)
  useEffect(() => {
    if (!sb || !appId) return;
    sb.rpc("get_recruit_test_lang", { p_id: appId, p_due: null }).then(({ data }) => {
      if (data) setTest(data as Test);
    });
  }, [sb, appId]);

  const remember = (id: string) => {
    setAppId(id);
    try {
      if (id) localStorage.setItem(SAVED, id);
      else localStorage.removeItem(SAVED);
    } catch {}
  };

  const check = (el: HTMLInputElement) => setErrs((x) => ({ ...x, [el.name]: fieldError(el.name, el.value) }));

  /** Thuộc tính chung cho ô cần kiểm tra định dạng. */
  const checked = (name: string) => ({
    name,
    "aria-invalid": !!errs[name],
    "aria-describedby": errs[name] ? `${name}-error` : undefined,
    className: `${inputCls} ${errs[name] ? "!ring-2 !ring-red-500" : ""}`,
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
      if (e.target.value) check(e.target);
    },
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      if (errs[name]) check(e.target);
    },
    onInvalid: (e: React.FormEvent<HTMLInputElement>) => {
      e.preventDefault(); // thay bong bóng của trình duyệt bằng lời nhắc tiếng Việt
      check(e.currentTarget);
      e.currentTarget.focus();
    },
  });

  const fieldMsg = (name: string) =>
    errs[name] && (
      <span id={`${name}-error`} role="alert" className="mb-1.5 block text-sm font-semibold text-red-600 dark:text-red-300">
        {errs[name]}
      </span>
    );

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!sb || !role) return;
    const fd = new FormData(e.currentTarget);
    const text = (k: string) => String(fd.get(k) ?? "").trim();
    const found = { facebook: fieldError("facebook", text("facebook")), email: fieldError("email", text("email")) };
    setErrs(found);
    const bad = Object.entries(found).find(([, msg]) => msg)?.[0];
    if (bad) return (e.currentTarget.elements.namedItem(bad) as HTMLInputElement).focus();
    const facebook = cleanFacebook(text("facebook"));
    const questions = [...RECRUIT_ROLES[role].questions, ...COMMON_QUESTIONS];
    setBusy(true);
    setError("");
    const { data, error } = await sb.rpc("submit_application", {
      p_role: role,
      p_name: text("name"),
      p_facebook: facebook,
      p_email: text("email"),
      p_answers: [
        ...(role === "dich" ? [{ q: LANG_QUESTION, a: text("lang") }] : []),
        ...questions.map((q, i) => ({ q, a: text(`q${i}`) })),
      ],
    });
    setBusy(false);
    if (error) return setError(errorText(error.message));
    remember(data as string);
    window.scrollTo(0, 0);
  };

  const getTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sb) return;
    setBusy(true);
    setError("");
    const { data, error } = await sb.rpc("get_recruit_test_lang", { p_id: appId, p_due: due || null });
    setBusy(false);
    if (error) return setError(errorText(error.message));
    setTest(data as Test);
  };

  const restart = () => {
    remember("");
    setTest(null);
    setReady(false);
    setError("");
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl font-black">Tiệm bánh tuyển thợ</h1>
      <p className="mt-1 text-muted">Hiện tiệm chỉ tuyển thợ làm nhân (dịch) và thợ canh lửa (timing).</p>

      {appId ? (
        <div className={card}>
          <h2 className="font-display text-xl font-black">Tiệm đã nhận đơn của bạn</h2>
          {test ? (
            <div className="mt-3 space-y-3">
              <p>Bạn đã hẹn nộp bài test vào ngày <b>{test.due.split("-").reverse().join("/")}</b>.</p>
              {test.url && /^https:\/\//.test(test.url) ? (
                <>
                  <a href={test.url} target="_blank" rel="noreferrer" download className="press inline-flex h-11 items-center rounded-full bg-sakura-deep px-5 text-sm font-extrabold text-white">
                    Tải bài test{test.lang ? ` ${LANGS[test.lang]}` : ""}
                  </a>
                  <p className="text-sm text-muted">
                    Làm xong, bạn nộp bài qua{" "}
                    <a href="https://web.facebook.com/mochifansub2311" target="_blank" rel="noreferrer" className="font-bold text-sakura-deep underline">Facebook Mochi Fansub</a>{" "}
                    hoặc email{" "}
                    <a href="mailto:mochifansub1@gmail.com" className="font-bold break-all text-sakura-deep underline">mochifansub1@gmail.com</a>.
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted">Bài test đang được chuẩn bị. Tiệm sẽ gửi cho bạn qua Facebook hoặc email.</p>
              )}
            </div>
          ) : (
            <form onSubmit={getTest} className="mt-3 space-y-4">
              <label className="flex cursor-pointer items-start gap-3 text-sm font-bold">
                <input type="checkbox" required checked={ready} onChange={(e) => setReady(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[var(--sakura-deep)]" />
                OK, mình muốn nhận bài test
              </label>
              {ready && (
                <Field label="Bạn sẽ nộp bài vào ngày" hint="Bạn tự chọn, trong vòng 60 ngày. Đã gửi thì giữ đúng hẹn nhé.">
                  <input className={inputCls} type="date" required min={day(0)} max={day(60)} value={due} onChange={(e) => setDue(e.target.value)} />
                </Field>
              )}
              <Button type="submit" disabled={!ready || !due || busy}>
                {busy && <Spinner />} Nhận bài test
              </Button>
            </form>
          )}
          {error && <p className={`mt-4 ${errorCls}`}>{error}</p>}
          <button type="button" onClick={restart} className="mt-5 text-sm font-bold text-muted underline">
            Gửi đơn khác
          </button>
        </div>
      ) : (
        <>
          <section className={`${card} leading-relaxed`}>
            <h2 className="font-display text-xl font-black">1. Tiêu chí làm việc ứng viên cần đọc và đáp ứng</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5">
              <li><b>Công việc này không trả lương.</b></li>
              <li>
                Có trách nhiệm trong công việc được giao
                <ul className="mt-1 list-[circle] space-y-1 pl-5">
                  <li>Đã nhận làm thì phải thực hiện đúng và đầy đủ.</li>
                  <li>Hoàn thành đúng deadline (bạn có thể tự đặt deadline (trao đổi với bạn leader), việc trễ deadline phải báo trước).</li>
                </ul>
              </li>
              <li>Thái độ hơn trình độ. Giữ mối quan hệ hòa đồng với các thành viên trong team. Nếu cảm thấy không hợp bạn có thể trao đổi với chủ sốp và bạn có thể out sau đó.</li>
              <li>Nếu xin nghỉ thì cũng phải báo trước (việc ghost, im lặng = tự out không được chấp nhận và bạn sẽ để lại hình ảnh xấu trong mắt bọn mình thôi chứ cũng không ai làm được gì bạn cả). Nên nhớ một lần bất tín vạn lần bất tin.</li>
            </ul>
            <h2 className="mt-6 font-display text-xl font-black">2. Test năng lực</h2>
            <p className="mt-2">Bên mình sẽ có làm bài test năng lực đầu vào để kiểm tra trình độ của bạn (dù bạn ở bất cứ cấp độ nào hay chưa có kinh nghiệm).</p>
            <h2 className="mt-6 font-display text-xl font-black">3. Sau khi được nhận thì sao?</h2>
            <p className="mt-2">Bạn sẽ làm việc trực tiếp với leader (về chia part dịch, deadline, sửa chữa trên bản dịch theo góp ý và trao đổi giữa hai bên). Bên mình không ra lệnh hay bắt bạn một hai phải như vậy (trừ vấn đề nguyên tắc cần tuân thủ chung), tất cả đều xây dựng trên việc trao đổi giữa người với người. Ai cũng có quyền được nói và nêu ý kiến.</p>
            <p className="mt-5 font-bold">Bạn đã đọc xong và tự thấy bản thân có thể theo những quy định trên thì nhắn lại mình để làm bài test nha.</p>
            <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl bg-surface-2 p-4 font-bold">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 h-5 w-5 accent-[var(--sakura-deep)]" />
              Mình đã đọc và có thể làm theo các quy định trên
            </label>
          </section>

          {agreed &&
            (open === null ? (
              <div className="grid place-items-center py-10 text-sakura-deep"><Spinner className="h-8 w-8" /></div>
            ) : !open.length ? (
              <p className={card}>{error || "Hiện tiệm đã đủ thợ, bạn quay lại sau nhé."}</p>
            ) : (
              <form onSubmit={submit} className={`${card} space-y-4`}>
                <fieldset>
                  <legend className="mb-2 font-extrabold">Bạn ứng tuyển vị trí *</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {open.map((r) => (
                      <label key={r} className="flex cursor-pointer items-center gap-3 rounded-2xl bg-surface-2 p-4 ring-1 ring-line has-checked:ring-2 has-checked:ring-sakura-deep">
                        <input type="radio" name="role" required checked={role === r} onChange={() => setRole(r)} className="h-5 w-5 accent-[var(--sakura-deep)]" />
                        <span>
                          <span className="block font-extrabold">{RECRUIT_ROLES[r].label}</span>
                          <span className="block text-sm text-muted">{RECRUIT_ROLES[r].desc}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <Field label="Tên hoặc nickname *">
                  <input className={inputCls} name="name" required maxLength={80} />
                </Field>
                <Field label="Link Facebook *">
                  {fieldMsg("facebook")}
                  <input {...checked("facebook")} required maxLength={290} inputMode="url" placeholder="https://facebook.com/ten.cua.ban" />
                </Field>
                <Field label="Email *">
                  {fieldMsg("email")}
                  <input {...checked("email")} type="email" required maxLength={200} autoComplete="email" />
                </Field>
                {role === "dich" && (
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-bold">{LANG_QUESTION} *</span>
                    <select className={inputCls} name="lang" required defaultValue="">
                      <option value="" disabled>Chọn ngôn ngữ</option>
                      {Object.entries(LANGS).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  </label>
                )}
                {role &&
                  [...RECRUIT_ROLES[role].questions, ...COMMON_QUESTIONS].map((q, i) => (
                    <label key={`${role}-${i}`} className="block">
                      <span className="mb-1.5 block text-sm font-bold">{q} *</span>
                      <textarea className={`${inputCls} min-h-20 resize-y`} name={`q${i}`} required maxLength={800} />
                    </label>
                  ))}
                {error && <p className={errorCls}>{error}</p>}
                <Button type="submit" disabled={busy || !role}>
                  {busy && <Spinner />} Gửi đơn
                </Button>
              </form>
            ))}
        </>
      )}
    </div>
  );
}
