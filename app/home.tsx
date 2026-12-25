"use client";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  ScanLine,
  CalendarCheck,
  ClipboardPaste,
  FileUp,
  ChevronLeft,
  ChevronRight,
  Plus,
  Users,
  History,
  Download,
  Settings2,
  Check,
  Maximize,
  FileSpreadsheet,
  Database,
  Leaf,
  Trash2,
  ArrowRightLeft,
  RotateCcw,
  GitMerge,
} from "lucide-react";
type Pair = [string, string];
type Course = { id: string; name: string; roster: string };
type Round = {
  id: string;
  course: string;
  start: number;
  end: number;
  roster: string;
  late_at?: number | null;
  allow_open?: number;
};
type Mark = {
  sid: string;
  num: string;
  time: number;
  status: string;
  note: string;
  name?: string | null;
};
const normId = (s: string) => s.replace(/[\s\u3000]+/g, "").toUpperCase();
const normName = (s: string) => s.trim().replace(/[\s\u3000]+/g, " ");
type Data = { courses: Course[]; rounds: Round[]; marks: Mark[]; now: number };
const date = (t: number) =>
  new Date(t).toLocaleString("zh-TW", {
    timeZone: "Asia/Taipei",
    hour12: false,
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const hhmm = (t: number) =>
  new Date(t).toLocaleTimeString("zh-TW", {
    timeZone: "Asia/Taipei",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
  });
const ymd = (t: number) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(t));
const lateNote = (lateAt?: number | null) =>
  lateAt != null
    ? `上課 ${hhmm(lateAt - 60000)}（${hhmm(lateAt)} 起遲到）`
    : "";
const nextMinute = (value: string) => {
  const [h, m] = value.split(":").map(Number);
  return `${String((h + Math.floor((m + 1) / 60)) % 24).padStart(2, "0")}:${String((m + 1) % 60).padStart(2, "0")}`;
};
const statusRank: Record<string, number> = {
  出席: 5,
  補登: 4,
  遲到: 3,
  請假: 2,
  缺席: 1,
};
const present = (m?: Mark) =>
  !!m && ["出席", "遲到", "補登"].includes(m.status);
async function api(op: string, p = {}) {
  const r = await fetch("/api", {
    method: "POST",
    headers: { "x-soil": "1", "Content-Type": "application/json" },
    body: JSON.stringify({ ...p, op }),
  });
  const a = (await r.json()) as any;
  if (op === "list" && r.status === 403) return { denied: true };
  if (a.error) throw Error(a.error);
  if (op !== "list" && a.login) throw Error("請重新登入");
  return a;
}
async function excel(name: string, rows: string[][]) {
  const { default: write } = await import("write-excel-file/browser");
  await write(rows, { columns: rows[0].map(() => ({ width: 23 })) }).toFile(
    name + ".xlsx",
  );
}
const logo = (
  <img
    src="/soil-sign.svg"
    className="logo"
    alt="SOIL Sign"
    width="168"
    height="60"
  />
);
export default function Home() {
  const [mode, set] = useState("load"),
    [err, error] = useState(""),
    [busy, lock] = useState(false);
  const [d, data] = useState<Data>({
      courses: [],
      rounds: [],
      marks: [],
      now: 0,
    }),
    [cid, course] = useState(""),
    [sid, round] = useState("");
  const [name, title] = useState(""),
    [raw, roster] = useState(""),
    [mins, duration] = useState(5),
    [lateTime, setLateTime] = useState(""),
    [allowOpen, setAllowOpen] = useState(false),
    [live, update] = useState<any>(),
    [clock, time] = useState(0),
    [student, scan] = useState<any>(),
    [receipt, received] = useState<any>();
  const [edit, select] = useState(""),
    [status, change] = useState("補登"),
    [note, reason] = useState("");
  const [relink, setRelink] = useState(""),
    [targetNum, setTargetNum] = useState(""),
    [relinkNote, setRelinkNote] = useState(""),
    [password, setPassword] = useState("");
  const [reopenId, setReopenId] = useState(""),
    [reopenMins, setReopenMins] = useState(5),
    [keepLate, setKeepLate] = useState(true),
    [reopenAllowOpen, setReopenAllowOpen] = useState(false);
  const [page, setPage] = useState(0),
    [paste, setPaste] = useState(false),
    [matrix, showMatrix] = useState(false),
    [groupByDay, setGroupByDay] = useState(true);
  const c = d.courses.find((x) => x.id === cid),
    sessions = d.rounds.filter((x) => x.course === cid),
    s = sessions.find((x) => x.id === sid);
  const rows: Pair[] = raw
    .split(/\r?\n/)
    .filter((x) => x.trim())
    .map((x) =>
      x
        .trim()
        .split(/[\t,， ]+/)
        .map((v) => v.trim()),
    )
    .map(([id, ...rest]) => [id, rest.join(" ")] as Pair)
    .filter((r) => r[0] !== "學號");
  const valid =
    rows.every((x) => x.length === 2 && x.every(Boolean)) &&
    new Set(rows.map((x) => normId(x[0]))).size === rows.length &&
    rows.length <= 500;
  const pages = Math.max(1, Math.ceil(rows.length / 6));
  function importFile(file?: File) {
    if (!file) return;
    run(async () => {
      if (!file.name.toLowerCase().endsWith(".xlsx"))
        throw Error("請上傳 Excel .xlsx 檔案");
      const { readSheet } = await import("read-excel-file/browser");
      const sheet = await readSheet(file);
      if (
        String(sheet[0]?.[0]).trim() !== "學號" ||
        String(sheet[0]?.[1]).trim() !== "姓名"
      )
        throw Error("第一列請使用「學號」「姓名」兩個欄位");
      const items = sheet
        .slice(1)
        .filter((r) => r.some((v) => v != null && String(v).trim()));
      if (
        !items.length ||
        items.some(
          (r) => !String(r[0] ?? "").trim() || !String(r[1] ?? "").trim(),
        )
      )
        throw Error("請確認每一列都有學號及姓名");
      setPage(0);
      setPaste(false);
      roster(
        items
          .map((r) => [String(r[0]).trim(), String(r[1]).trim()].join("\t"))
          .join("\n"),
      );
    });
  }
  const go = (m: string) => {
    if (m !== mode) window.scrollTo(0, 0);
    error("");
    select("");
    setRelink("");
    setTargetNum("");
    setRelinkNote("");
    setReopenId("");
    set(m);
  };
  async function run(f: () => Promise<void>) {
    lock(true);
    error("");
    try {
      await f();
    } catch (e: any) {
      error(e.message || "操作失敗");
    } finally {
      lock(false);
    }
  }
  const load = (a: any, m = "home") => {
    if (a.login) return go("login");
    data(a);
    go(m);
  };
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    run(async () => {
      if (p.has("scan")) {
        const v = {
          id: p.get("scan"),
          tick: Number(p.get("t")),
          token: p.get("k"),
        };
        go("scan");
        scan({ ...v, ...(await api("scan", v)) });
      } else {
        const a = await api("list");
        const id = p.get("display");
        if (id && a.rounds) {
          const r = a.rounds.find((x: Round) => x.id === id);
          if (r) {
            course(r.course);
            round(r.id);
            load(a, "display");
            return;
          }
        }
        load(a);
      }
    });
  }, []);
  useEffect(() => {
    if (!["live", "display"].includes(mode)) return;
    let stop = false,
      wait = false;
    const poll = async () => {
      if (wait) return;
      wait = true;
      try {
        const a = await api("live", { id: sid });
        if (!stop) {
          update({ ...a, at: Date.now() });
          time(Date.now());
          error("");
        }
      } catch {
        if (!stop) error("連線中斷，正在重試…");
      } finally {
        wait = false;
      }
    };
    poll();
    const t = setInterval(poll, 3000),
      u = setInterval(() => time(Date.now()), 500);
    return () => {
      stop = true;
      clearInterval(t);
      clearInterval(u);
    };
  }, [mode, sid]);
  const msg = err && <p role="alert">{err}</p>;
  const back = () => run(async () => load(await api("list")));
  if (["load", "denied", "login", "scan"].includes(mode))
    return (
      <div className="welcome">
        {logo}
        <section>
          {mode === "load" &&
            (err ? (
              <button onClick={() => location.reload()}>重新整理</button>
            ) : (
              <p>載入中…</p>
            ))}
          {mode === "login" && (
            <>
              <small>教師管理後台</small>
              <h1>SOIL Sign 課堂點名</h1>
              <p>學生請掃描老師投影的 QR Code 報到，無須登入。</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  run(async () => {
                    await api("login", { password });
                    setPassword("");
                    const a = await api("list");
                    const id = new URLSearchParams(location.search).get(
                      "display",
                    );
                    if (id && a.rounds) {
                      const r = a.rounds.find((x: Round) => x.id === id);
                      if (r) {
                        course(r.course);
                        round(r.id);
                        load(a, "display");
                        return;
                      }
                    }
                    load(a);
                  });
                }}
              >
                <label>
                  教師管理密碼
                  <input
                    type="password"
                    name="password"
                    required
                    autoComplete="current-password"
                    placeholder="請輸入教師密碼"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                <button disabled={busy} className="primary">
                  登入教師後台
                </button>
              </form>
              <p className="hint">
                僅限授課教師。登入狀態將保留 30 天（採用簽章 HttpOnly Cookie）。
              </p>
            </>
          )}
          {mode === "scan" && (
            <>
              <div className="badge-row">
                <small>課堂報到</small>
                {student?.allow_open && (
                  <small className="tag-warn">加退選開放簽到</small>
                )}
              </div>
              <h1>{student?.name || "掃碼報到"}</h1>
              {receipt ? (
                <>
                  <h2>已記錄 · {receipt.status}</h2>
                  <div className="receipt-box">
                    <p>
                      <strong>學號：</strong>
                      {receipt.num}
                    </p>
                    {receipt.name && (
                      <p>
                        <strong>姓名：</strong>
                        {receipt.name}
                      </p>
                    )}
                    <p>
                      <strong>時間：</strong>
                      {date(receipt.time)}（臺北時間）
                    </p>
                  </div>
                  {receipt.already && (
                    <p role="alert">
                      此學號於稍早已完成報到，系統保留原紀錄。若學號或姓名不是你本人，請立即告知授課教師。
                    </p>
                  )}
                  {receipt.unlisted && !receipt.already && (
                    <p className="hint">
                      你目前不在初選名單內，已先暫存你的學號與姓名；待正式名單確認後，老師會以學號自動核對出席。
                    </p>
                  )}
                  {receipt.name_mismatch && !receipt.already && (
                    <p className="hint">
                      你填寫的姓名與初選名單略有不同，若學號或姓名輸入有誤，請告知授課教師協助確認。
                    </p>
                  )}
                </>
              ) : (
                student && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const p = Object.fromEntries(
                        new FormData(e.currentTarget),
                      );
                      run(async () =>
                        received(await api("join", { ...student, ...p })),
                      );
                    }}
                  >
                    <label>
                      學號
                      <input name="num" required autoCapitalize="off" />
                    </label>
                    <label>
                      姓名
                      <input name="name" required />
                    </label>
                    <button disabled={busy} className="primary">
                      確認報到
                    </button>
                    <p className="hint">
                      {student.late_at != null && (
                        <>
                          {lateNote(student.late_at)}
                          <br />
                        </>
                      )}
                      {student.allow_open && (
                        <>
                          加退選期間，尚未在名單內的同學也可直接填寫學號與姓名報到。
                          <br />
                          請仔細核對學號（不分大小寫）與姓名，送出後無法自行修改。
                          <br />
                        </>
                      )}
                      請在掃碼後一分鐘內送出。
                      <br />
                      資料僅供授課教師核對出席。
                    </p>
                  </form>
                )
              )}
            </>
          )}
          {msg}
        </section>
      </div>
    );
  const marks: Mark[] =
    mode === "live" || mode === "display"
      ? live?.marks || []
      : d.marks.filter((m) => m.sid === sid);
  const list: Pair[] = s ? JSON.parse(s.roster) : [];
  const officialRoster: Pair[] = c ? JSON.parse(c.roster) : [];
  const listIds = new Set(list.map(([n]) => n));
  const officialIds = new Set(officialRoster.map(([n]) => n));
  const inListCount = marks.filter(
    (m) => listIds.has(m.num) && present(m),
  ).length;
  const extraPresentCount = marks.filter(
    (m) => !listIds.has(m.num) && present(m),
  ).length;
  const count = inListCount;
  const isOpenRound = Boolean(
    live?.allow_open || (s && Number(s.allow_open) === 1),
  );
  const left = live
    ? Math.max(0, Math.ceil((live.end - live.now - clock + live.at) / 1000))
    : 0;
  const scanUrl =
    live && left > 0
      ? location.origin +
        "/?scan=" +
        sid +
        "&t=" +
        live.tick +
        "&k=" +
        live.token
      : "";
  const qr = live && (
    <div className="qr">
      <div className="code">
        {left && !err ? (
          <QRCodeSVG
            size={300}
            marginSize={4}
            value={scanUrl}
          />
        ) : (
          <h2>{err || "點名已結束"}</h2>
        )}
      </div>
      <div className="readout">
        {mode === "display" && logo}
        <h2>{c?.name}</h2>
        <div className="badge-row">
          {left > 0 && <small>掃碼報到</small>}
          {isOpenRound && <small className="tag-warn">加退選開放簽到</small>}
        </div>
        {live.late_at != null && <small>{lateNote(live.late_at)}</small>}
        <small>剩餘時間</small>
        <b>
          {String(Math.floor(left / 60)).padStart(2, "0")}:
          {String(left % 60).padStart(2, "0")}
        </b>
        {isOpenRound && list.length === 0 ? (
          <strong>已簽到 {extraPresentCount} 人</strong>
        ) : (
          <>
            <strong>
              {isOpenRound ? "名單內已到" : "已到"} {count} / {list.length} 人
            </strong>
            {isOpenRound && extraPresentCount > 0 && (
              <small>另有名單外暫時簽到 {extraPresentCount} 人</small>
            )}
            <progress
              aria-label="報到進度"
              value={count}
              max={list.length || 1}
            />
          </>
        )}
      </div>
      <div className="refresh">QR Code 每 15 秒更新</div>
    </div>
  );
  if (mode === "display")
    return <div className="project">{qr || msg || "載入中…"}</div>;
  function open(r: Round, m: string) {
    course(r.course);
    round(r.id);
    update(null);
    go(m);
  }
  function form(x?: Course) {
    setPage(0);
    setPaste(false);
    course(x?.id || "");
    title(x?.name || "");
    roster(
      x
        ? JSON.parse(x.roster)
            .map((r: Pair) => r.join("\t"))
            .join("\n")
        : "",
    );
    go("form");
  }
  function report() {
    const official = JSON.parse(c!.roster) as Pair[];
    const officialSet = new Set(official.map(([n]) => n));
    const hasOfficial = official.length > 0;
    const roundRosterSets = new Map<string, Set<string>>();
    const everInRoundRoster = new Set<string>();
    const allRoundNames = new Map<string, string>();
    for (const r of sessions) {
      const rr = JSON.parse(r.roster) as Pair[];
      const set = new Set<string>();
      for (const [n, a] of rr) {
        set.add(n);
        everInRoundRoster.add(n);
        if (!allRoundNames.has(n)) allRoundNames.set(n, a);
      }
      roundRosterSets.set(r.id, set);
    }
    const courseMarks = d.marks.filter((m) =>
      sessions.some((r) => r.id === m.sid),
    );
    // 若已設定正式名單，正式學期表與匯出檔只列正式名單；否則暫列所有曾簽到者。
    const baseStudents = new Map<string, string>(official);
    if (!hasOfficial) {
      for (const m of courseMarks) {
        if (!baseStudents.has(m.num)) {
          baseStudents.set(
            m.num,
            m.name || allRoundNames.get(m.num) || "(未填姓名)",
          );
        }
      }
    }
    const details = [
      ["日期", "學號", "姓名", "狀態", "登記時間", "備註", "自填姓名核對"],
    ];
    for (const r of sessions) {
      const rrSet = roundRosterSets.get(r.id)!;
      for (const [n, a] of baseStudents) {
        const m = courseMarks.find((x) => x.sid === r.id && x.num === n);
        if (!m && !rrSet.has(n)) continue;
        const mismatch =
          m?.name && normName(m.name) !== normName(a) ? m.name : "";
        details.push([
          date(r.start),
          n,
          a,
          m?.status || "未報到",
          m ? date(m.time) : "",
          m?.note || "",
          mismatch,
        ]);
      }
    }
    const mismatchMap = new Map<string, string>();
    const colTargets = new Map<string, Round>();
    const cols: {
      key: string;
      label: string;
      rounds: Round[];
      anyOpen: boolean;
    }[] = [];
    if (groupByDay) {
      const byDay = new Map<string, Round[]>();
      for (const r of sessions) {
        const key = ymd(r.start);
        const list = byDay.get(key);
        if (list) list.push(r);
        else byDay.set(key, [r]);
      }
      for (const [key, rs] of byDay) {
        cols.push({
          key,
          label: key.replace(/-/g, "/"),
          rounds: rs,
          anyOpen: rs.some((r) => Number(r.allow_open) === 1),
        });
      }
    } else {
      for (const r of sessions) {
        cols.push({
          key: r.id,
          label: date(r.start),
          rounds: [r],
          anyOpen: Number(r.allow_open) === 1,
        });
      }
    }
    const matrixRows = Array.from(baseStudents, ([n, a]) => {
      const states = cols.map((col) => {
        const matched = courseMarks.filter(
          (x) => x.num === n && col.rounds.some((r) => r.id === x.sid),
        );
        if (matched.length) {
          let best = matched[0];
          for (const m of matched.slice(1)) {
            const rNew = statusRank[m.status] ?? 0;
            const rOld = statusRank[best.status] ?? 0;
            if (rNew > rOld || (rNew === rOld && m.time < best.time)) {
              best = m;
            }
          }
          const target =
            col.rounds.find((r) => r.id === best.sid) || col.rounds[0];
          colTargets.set(`${col.key}:${n}`, target);
          const mismatched = matched.find(
            (m) => m.name && normName(m.name) !== normName(a),
          );
          if (mismatched?.name)
            mismatchMap.set(`${col.key}:${n}`, mismatched.name);
          return best.status;
        }
        const inRound = col.rounds.find((r) =>
          roundRosterSets.get(r.id)!.has(n),
        );
        if (inRound) {
          colTargets.set(`${col.key}:${n}`, inRound);
          return "未報到";
        }
        colTargets.set(`${col.key}:${n}`, col.rounds[0]);
        return "—";
      });
      const total = states.filter((x) => x !== "—").length;
      return [
        n,
        a,
        total
          ? Math.round(
              (100 *
                states.filter((x) => ["出席", "遲到", "補登"].includes(x))
                  .length) /
                total,
            ) + "%"
          : "—",
        ...states,
      ];
    });
    const unlistedMap = new Map<
      string,
      { num: string; names: Set<string>; items: { r: Round; m: Mark }[]; inPastRoster: boolean }
    >();
    const unlistedDetails = [
      ["日期", "學號", "自填／原姓名", "狀態", "登記時間", "備註", "來源"],
    ];
    if (hasOfficial) {
      for (const r of sessions) {
        for (const m of courseMarks.filter((x) => x.sid === r.id)) {
          if (officialSet.has(m.num)) continue;
          const displayName =
            m.name || allRoundNames.get(m.num) || "(未填姓名)";
          let g = unlistedMap.get(m.num);
          if (!g) {
            g = {
              num: m.num,
              names: new Set<string>(),
              items: [],
              inPastRoster: everInRoundRoster.has(m.num),
            };
            unlistedMap.set(m.num, g);
          }
          g.names.add(displayName);
          g.items.push({ r, m });
          unlistedDetails.push([
            date(r.start),
            m.num,
            displayName,
            m.status,
            date(m.time),
            m.note || "",
            everInRoundRoster.has(m.num) ? "曾在初選名單" : "名單外簽到",
          ]);
        }
      }
    }
    return {
      hasOfficial,
      details,
      unlistedDetails,
      mismatchMap,
      cols,
      colTargets,
      unlisted: Array.from(unlistedMap.values()),
      matrix: [
        ["學號", "姓名", "出席率", ...cols.map((col) => col.label)],
        ...matrixRows,
      ],
    };
  }
  const rep = mode === "history" && c && sessions.length ? report() : null;
  const table = rep && matrix ? rep.matrix.slice(1) : [];
  return (
    <>
      <header>
        <nav>
          {logo}
          <button className={mode !== "backup" ? "active" : ""} onClick={back}>
            我的課程
          </button>
          <button
            className={mode === "backup" ? "active" : ""}
            onClick={() => go("backup")}
          >
            資料備份
          </button>
          <button
            className="logout"
            onClick={() =>
              run(async () => {
                await api("logout");
                data({ courses: [], rounds: [], marks: [], now: 0 });
                go("login");
              })
            }
          >
            登出
          </button>
        </nav>
      </header>
      <main>
        {mode !== "home" && (
          <button className="link" onClick={back}>
            <ChevronLeft /> 返回我的課程
          </button>
        )}
        {msg}
        {mode === "home" && (
          <>
            <div className="line">
              <div>
                <h1>我的課程</h1>
              </div>
              <button className="primary" onClick={() => form()}>
                <Plus />
                新增課程
              </button>
            </div>
            {!d.courses.length && (
              <section className="empty">
                <i>
                  <Leaf />
                </i>
                <h2>建立第一門課程</h2>
                <p>匯入 Excel 名單或直接貼上學號與姓名，每週沿用同一份名單。</p>
                <button
                  onClick={() =>
                    run(() =>
                      excel("名單範本", [
                        ["學號", "姓名"],
                        ["S001", "範例學生"],
                      ]),
                    )
                  }
                >
                  <Download />
                  下載名單範本
                </button>
              </section>
            )}
            <div className="grid">
              {d.courses.map((x, idx) => {
                const rs = d.rounds.filter((r) => r.course === x.id),
                  active = rs.find((r) => r.end > d.now),
                  n = JSON.parse(x.roster).length,
                  dayCount = new Set(rs.map((r) => ymd(r.start))).size;
                return (
                  <section key={x.id}>
                    <img
                      alt=""
                      className="plant"
                      src={"/plant-" + (idx % 4) + ".svg"}
                    />
                    <h2>{x.name}</h2>
                    <p>
                      <Users /> {n} 人　｜　
                      <CalendarCheck />{" "}
                      {rs.length > dayCount
                        ? `已上課 ${dayCount} 天（${rs.length} 次點名）`
                        : `已點名 ${rs.length} 次`}
                    </p>
                    <div className="line">
                      <button
                        className="primary"
                        onClick={() => {
                          if (active) return open(active, "live");
                          course(x.id);
                          setLateTime("");
                          setAllowOpen(n === 0);
                          go("start");
                        }}
                      >
                        <ScanLine />
                        {active ? "查看點名" : "開始點名"}
                      </button>
                      <button onClick={() => form(x)}>
                        <Settings2 />
                        管理名單
                      </button>
                      <button
                        onClick={() => {
                          showMatrix(false);
                          course(x.id);
                          go("history");
                        }}
                      >
                        <History />
                        歷史紀錄
                      </button>
                    </div>
                  </section>
                );
              })}
            </div>
          </>
        )}
        {mode === "form" && (
          <>
            <h1>{c ? "管理課程" : "新增課程"}</h1>
            <div className="split">
              <section>
                <label>
                  課程名稱
                  <input
                    value={name}
                    maxLength={80}
                    placeholder="請輸入課程名稱"
                    onChange={(e) => title(e.target.value)}
                  />
                </label>
                <div className="line">
                  <strong>名單匯入</strong>
                  <button
                    className="link"
                    onClick={() =>
                      run(() =>
                        excel("名單範本", [
                          ["學號", "姓名"],
                          ["S001", "範例學生"],
                        ]),
                      )
                    }
                  >
                    <Download />
                    下載範本
                  </button>
                </div>
                <label
                  className="drop"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    importFile(e.dataTransfer.files[0]);
                  }}
                >
                  <FileUp size={32} />
                  點擊或拖放 Excel（.xlsx）檔案至此
                  <span>首列為學號、姓名，匯入後會更新預覽</span>
                  <input
                    type="file"
                    accept=".xlsx"
                    onChange={(e) => {
                      importFile(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                <button
                  className="wide"
                  onClick={() => setPaste(!paste)}
                  aria-expanded={paste}
                >
                  <ClipboardPaste />
                  {paste ? "收合名單編輯" : "貼上或編輯名單"}
                </button>
                {paste && (
                  <label>
                    每行一人，學號與姓名以空格或 Tab 分隔
                    <textarea
                      rows={6}
                      value={raw}
                      onChange={(e) => {
                        setPage(0);
                        roster(e.target.value);
                      }}
                    />
                  </label>
                )}
              </section>
              <section className="preview">
                <div className="line">
                  <strong>名單預覽（{rows.length} 人）</strong>
                  {!!rows.length && valid && (
                    <small>
                      <Check size={15} /> 格式正確
                    </small>
                  )}
                </div>
                {!valid && (
                  <p role="alert">請檢查重複學號、缺漏欄位或超過 500 人。</p>
                )}
                <table>
                  <thead>
                    <tr>
                      <th>學號</th>
                      <th>姓名</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(page * 6, page * 6 + 6).map(([id, n], i) => (
                      <tr key={i}>
                        <td>{id}</td>
                        <td>{n}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!rows.length && <p>匯入或貼上名單後，即可在這裡核對。</p>}
                <div className="line">
                  第 {page + 1} 頁 / 共 {pages} 頁
                  <div>
                    <button disabled={!page} onClick={() => setPage(page - 1)}>
                      <ChevronLeft />
                      上一頁
                    </button>{" "}
                    <button
                      disabled={page + 1 >= pages}
                      onClick={() => setPage(page + 1)}
                    >
                      下一頁
                      <ChevronRight />
                    </button>
                  </div>
                </div>
              </section>
            </div>
            <div className="line save">
              <span>變更僅適用於之後的點名</span>
              <div>
                <button onClick={back}>取消</button>{" "}
                <button
                  className="primary"
                  disabled={busy || !name.trim() || !valid}
                  onClick={() => {
                    if (
                      c &&
                      JSON.parse(c.roster).length &&
                      !rows.length &&
                      !confirm("確定清空本課程的名單？")
                    )
                      return;
                    run(async () =>
                      load(await api("save", { id: cid, name, rows })),
                    );
                  }}
                >
                  <Check />
                  儲存課程
                </button>
              </div>
            </div>
            {c && (
              <div className="line delete-box">
                <span>
                  永久刪除此課程及其 {sessions.length} 次點名紀錄，刪除後無法復原。
                </span>
                <button
                  type="button"
                  className="danger"
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        `確定要永久刪除「${c.name}」嗎？\n將一併刪除 ${sessions.length} 次點名場次與所有出席紀錄，且無法復原。\n（建議先匯出學期表或下載資料備份。）`,
                      )
                    )
                      run(async () =>
                        load(await api("deleteCourse", { id: c.id })),
                      );
                  }}
                >
                  <Trash2 />
                  刪除課程
                </button>
              </div>
            )}
          </>
        )}
        {mode === "start" && (() => {
          const todayKey = ymd(d.now || Date.now());
          const sameDayRound = sessions.find(
            (r) => ymd(r.start) === todayKey && r.end <= (d.now || Date.now()),
          );
          const hasActive = sessions.some(
            (r) => r.end > (d.now || Date.now()),
          );
          return (
          <section>
            <small>設定點名時間</small>
            <h1>{c?.name}</h1>
            <p>學生掃描投影的 QR Code 即可報到，無須登入。</p>
            {sameDayRound && !hasActive && (
              <div className="same-day-box">
                <div className="badge-row">
                  <small className="tag-warn">同日已有點名紀錄</small>
                  <strong>{date(sameDayRound.start)}</strong>
                </div>
                <p>
                  如果是同一堂課的中間下課開放補登，建議改用「重開點名」，避免在學期出席表分成兩堂課。
                </p>
                <button
                  type="button"
                  onClick={() => {
                    open(sameDayRound, "detail");
                    setReopenId(sameDayRound.id);
                    setReopenMins(5);
                    setKeepLate(sameDayRound.late_at != null);
                    setReopenAllowOpen(Number(sameDayRound.allow_open) === 1);
                  }}
                >
                  <RotateCcw />
                  改用重開 {hhmm(sameDayRound.start)} 場次
                </button>
              </div>
            )}
            <div className="preset-row">
            {[5, 15, 30, 60].map((n) => (
              <button
                key={n}
                className={mins === n ? "primary" : ""}
                onClick={() => duration(n)}
              >
                {n} 分
              </button>
            ))}
            </div>
            <label>
              有效分鐘數
              <input
                type="number"
                min="1"
                max="120"
                value={mins}
                onChange={(e) => duration(+e.target.value)}
              />
            </label>
            <label>
              上課開始時間（選填，臺北時間）
              <input
                type="time"
                value={lateTime}
                onChange={(e) => setLateTime(e.target.value)}
              />
            </label>
            <p className="hint" style={{ marginTop: "-10px", paddingTop: 0, borderTop: 0 }}>
              {lateTime ? (
                <>
                  將於 {nextMinute(lateTime)}:00 起自動記為遲到（遲到仍計入到課 100%）。{" "}
                  <button
                    type="button"
                    className="link"
                    style={{ minHeight: "auto", padding: 0 }}
                    onClick={() => setLateTime("")}
                  >
                    清除
                  </button>
                </>
              ) : (
                "留空則不自動判斷遲到，截止前報到一律記為出席。"
              )}
            </p>
            <label className="check-card">
              <input
                type="checkbox"
                checked={allowOpen || officialRoster.length === 0}
                disabled={officialRoster.length === 0}
                onChange={(e) => setAllowOpen(e.target.checked)}
              />
              <div>
                <strong>加退選開放簽到模式</strong>
                <span>
                  {officialRoster.length === 0
                    ? "目前尚無名單，將自動開啟開放簽到：學生填寫學號與姓名即可報到，之後匯入正式名單時會以學號自動核對。"
                    : "允許尚未列入初選名單的學生掃碼填寫學號與姓名暫時報到。之後更新正式名單時會以學號自動核對；未在名單的紀錄會集中列出並可改掛到正確學號。"}
                </span>
              </div>
            </label>
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const a = await api("start", {
                    id: cid,
                    minutes: mins,
                    lateTime: lateTime || undefined,
                    allowOpen: allowOpen || officialRoster.length === 0,
                  });
                  round(a.sid);
                  update(null);
                  load(await api("list"), "live");
                })
              }
            >
              開始點名
            </button>
          </section>
          );
        })()}

        {mode === "history" && (
          <div className="history">
            <div className="line">
              <h1>{c?.name}</h1>
              {sessions.length > 0 && (
                <div>
                  <button
                    onClick={() =>
                      run(() => excel(c!.name + "明細", report().details))
                    }
                  >
                    <FileSpreadsheet />
                    匯出明細
                  </button>{" "}
                  <button
                    className="primary"
                    onClick={() =>
                      run(() => excel(c!.name + "出席率", report().matrix))
                    }
                  >
                    <Download />
                    匯出學期表
                  </button>
                </div>
              )}
            </div>
            {sessions.length ? (
              <>
                <div className="tabs">
                  <button
                    className={!matrix ? "active" : ""}
                    onClick={() => showMatrix(false)}
                  >
                    歷史紀錄
                  </button>
                  <button
                    className={matrix ? "active" : ""}
                    onClick={() => showMatrix(true)}
                  >
                    學期出席表
                  </button>
                </div>
                {matrix ? (
                  <>
                    {!rep?.hasOfficial && (
                      <p role="alert">
                        此課程尚未設定正式名單，目前暫列所有簽到紀錄。匯入正式名單後將自動對齊並分離名單外紀錄。
                      </p>
                    )}
                    <div className="line legend">
                      <div>
                        {["出席", "缺席", "遲到", "請假", "補登", "未報到"].map(
                          (v) => (
                            <span data-state={v} key={v}>
                              {v}
                            </span>
                          ),
                        )}
                      </div>
                      <div className="row-actions" style={{ alignItems: "center" }}>
                        <div className="seg" role="group" aria-label="欄位顯示方式">
                          <button
                            type="button"
                            className={groupByDay ? "active" : ""}
                            onClick={() => setGroupByDay(true)}
                          >
                            依日期合併
                          </button>
                          <button
                            type="button"
                            className={!groupByDay ? "active" : ""}
                            onClick={() => setGroupByDay(false)}
                          >
                            逐場顯示
                          </button>
                        </div>
                        <span>點選狀態（含「—」）可補登或修正</span>
                      </div>
                    </div>
                    <div className="scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>學號</th>
                            <th>姓名</th>
                            {rep?.cols.map((col) => (
                              <th
                                key={col.key}
                                title={
                                  col.rounds.length > 1
                                    ? `本日共 ${col.rounds.length} 次點名：${col.rounds.map((r) => hhmm(r.start)).join("、")}`
                                    : undefined
                                }
                              >
                                {col.label}
                                {(col.anyOpen || col.rounds.length > 1) && (
                                  <>
                                    <br />
                                    <span className="badge-row" style={{ justifyContent: "center", margin: "4px 0 0" }}>
                                      {col.rounds.length > 1 && (
                                        <small className="tag-muted">
                                          {col.rounds.length} 次
                                        </small>
                                      )}
                                      {col.anyOpen && (
                                        <small className="tag-warn">開放</small>
                                      )}
                                    </span>
                                  </>
                                )}
                              </th>
                            ))}
                            <th>出席率</th>
                          </tr>
                        </thead>
                        <tbody>
                          {table.map(([num, n, rate, ...states]) => (
                            <tr key={num}>
                              <td>{num}</td>
                              <td>{n}</td>
                              {states.map((v, i) => {
                                const col = rep!.cols[i];
                                const mismatch = rep?.mismatchMap.get(
                                  `${col.key}:${num}`,
                                );
                                const targetRound =
                                  rep?.colTargets.get(`${col.key}:${num}`) ||
                                  col.rounds[0];
                                return (
                                  <td key={col.key}>
                                    <button
                                      data-state={v}
                                      data-mismatch={mismatch ? "1" : undefined}
                                      title={
                                        mismatch
                                          ? `自填姓名：${mismatch}（與正式名單不同）`
                                          : v === "—"
                                            ? "未列入該日名單，預設排除計算（點選可補登）"
                                            : col.rounds.length > 1
                                              ? `本日共 ${col.rounds.length} 次點名（已取最優狀態），點選查看 ${hhmm(targetRound.start)}`
                                              : undefined
                                      }
                                      aria-label={
                                        n + " " + col.label + " " + v
                                      }
                                      onClick={() => {
                                        open(targetRound, "detail");
                                        select(num);
                                        change(
                                          v === "未報到" || v === "—"
                                            ? "補登"
                                            : v,
                                        );
                                        reason("");
                                        setTimeout(
                                          () =>
                                            document
                                              .getElementById("edit-mark")
                                              ?.scrollIntoView({
                                                block: "center",
                                              }),
                                          100,
                                        );
                                      }}
                                    >
                                      {v === "出席"
                                        ? "✓"
                                        : v === "缺席"
                                          ? "✕"
                                          : v}
                                      {mismatch ? "*" : ""}
                                    </button>
                                  </td>
                                );
                              })}
                              <td>
                                <strong>{rate}</strong>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p>
                      {groupByDay
                        ? "目前為「依日期合併」：同一天多次點名會合併成一堂課計算（取最優狀態：出席 > 補登 > 遲到 > 請假 > 缺席）。"
                        : "目前為「逐場顯示」：每次開放點名皆獨立計算。"}
                      出席、補登及遲到計為到課；請假計入總次數；未列入名單且無簽到紀錄者以「—」預設排除計算。
                      {!!rep?.mismatchMap.size && (
                        <>
                          {" "}
                          黃框「*」表示學生自填姓名與正式名單不同，可點選查看核對。
                        </>
                      )}
                    </p>
                    {rep && rep.unlisted.length > 0 && (
                      <section className="unlisted-box">
                        <div className="line">
                          <h2>
                            名單外紀錄（{rep.unlisted.length} 人）
                          </h2>
                          <button
                            onClick={() =>
                              run(() =>
                                excel(
                                  c!.name + "名單外紀錄",
                                  rep.unlistedDetails,
                                ),
                              )
                            }
                          >
                            <Download />
                            匯出名單外紀錄
                          </button>
                        </div>
                        <p>
                          以下簽到紀錄不在目前正式名單內（可能為退選、旁聽或打錯學號），不會計入上方正式學期表與正式匯出檔。若為打錯學號，可一鍵改掛到正確學號。
                        </p>
                        {rep.unlisted.map((u) => (
                          <div className="row" key={u.num}>
                            <div>
                              <div className="badge-row">
                                <strong>
                                  {Array.from(u.names).join(" / ")}　{u.num}
                                </strong>
                                <small
                                  className={
                                    u.inPastRoster ? "tag-muted" : "tag-warn"
                                  }
                                >
                                  {u.inPastRoster
                                    ? "曾在初選名單"
                                    : "名單外簽到"}
                                </small>
                              </div>
                              <p>
                                已簽到 {u.items.length} 次：
                                {u.items
                                  .map(
                                    ({ r, m }) =>
                                      `${date(r.start)}（${m.status}）`,
                                  )
                                  .join("、")}
                              </p>
                            </div>
                            {relink !== u.num ? (
                              <div className="row-actions">
                                <button
                                  onClick={() => {
                                    setRelink(u.num);
                                    setTargetNum("");
                                    setRelinkNote("");
                                  }}
                                >
                                  <ArrowRightLeft />
                                  改掛正式學號
                                </button>
                                <button
                                  onClick={() =>
                                    open(u.items[0].r, "detail")
                                  }
                                >
                                  查看場次
                                </button>
                              </div>
                            ) : (
                              <form
                                className="relink-form"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  if (!targetNum) return;
                                  run(async () => {
                                    load(
                                      await api("reassign", {
                                        scope: "course",
                                        id: cid,
                                        fromNum: u.num,
                                        toNum: targetNum,
                                        note: relinkNote || undefined,
                                      }),
                                      "history",
                                    );
                                    showMatrix(true);
                                  });
                                }}
                              >
                                <select
                                  required
                                  aria-label="選擇正式學號"
                                  value={targetNum}
                                  onChange={(e) => setTargetNum(e.target.value)}
                                >
                                  <option value="">
                                    請選擇要改掛的正式學號
                                  </option>
                                  {officialRoster.map(([rn, ra]) => (
                                    <option key={rn} value={rn}>
                                      {rn}　{ra}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  placeholder="備註（選填，預設記錄原學號）"
                                  maxLength={40}
                                  value={relinkNote}
                                  onChange={(e) =>
                                    setRelinkNote(e.target.value)
                                  }
                                />
                                <div className="row-actions">
                                  <button
                                    className="primary"
                                    disabled={busy || !targetNum}
                                  >
                                    <Check />
                                    確認改掛全部 {u.items.length} 筆
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRelink("")}
                                  >
                                    取消
                                  </button>
                                </div>
                              </form>
                            )}
                          </div>
                        ))}
                      </section>
                    )}
                  </>
                ) : (
                  sessions.map((r, idx) => {
                    const rr = JSON.parse(r.roster) as Pair[];
                    const rrIds = new Set(rr.map(([n]) => n));
                    const rMarks = d.marks.filter(
                      (m) => m.sid === r.id && present(m),
                    );
                    const inCnt = rMarks.filter((m) => rrIds.has(m.num)).length;
                    const outCnt = rMarks.filter(
                      (m) => !rrIds.has(m.num),
                    ).length;
                    const unlinkedCnt = officialRoster.length
                      ? d.marks.filter(
                          (m) => m.sid === r.id && !officialIds.has(m.num),
                        ).length
                      : 0;
                    const isActive = r.end > d.now;
                    const prevRound = sessions[idx + 1];
                    const canMergePrev =
                      !isActive &&
                      prevRound &&
                      prevRound.end <= d.now;
                    const anyActive = sessions.some((x) => x.end > d.now);
                    return (
                      <div className="row" key={r.id}>
                        <div>
                          {date(r.start)}
                          {Number(r.allow_open) === 1 && (
                            <>
                              {" "}
                              <small className="tag-warn">開放簽到</small>
                            </>
                          )}
                          {r.late_at != null && (
                            <>
                              {" "}
                              <small>上課 {hhmm(r.late_at - 60000)}</small>
                            </>
                          )}
                          <p>
                            {rr.length
                              ? `名單內 ${inCnt}/${rr.length} 人`
                              : `已簽到 ${inCnt + outCnt} 人`}
                            {rr.length > 0 && outCnt > 0
                              ? `　·　名單外 ${outCnt} 人`
                              : ""}
                            {unlinkedCnt > 0
                              ? `　·　${unlinkedCnt} 筆不在目前正式名單`
                              : ""}
                          </p>
                        </div>
                        <div className="row-actions">
                          {!isActive && !anyActive && (
                            <button
                              onClick={() => {
                                open(r, "detail");
                                setReopenId(r.id);
                                setReopenMins(5);
                                setKeepLate(r.late_at != null);
                                setReopenAllowOpen(Number(r.allow_open) === 1);
                              }}
                            >
                              <RotateCcw />
                              重開點名
                            </button>
                          )}
                          {canMergePrev && (
                            <button
                              disabled={busy}
                              onClick={() => {
                                if (
                                  confirm(
                                    `確定將「${date(r.start)}」合併至前一場「${date(prevRound.start)}」嗎？\n相同學生會保留較佳／較早的紀錄，且合併後無法復原。`,
                                  )
                                )
                                  run(async () => {
                                    load(
                                      await api("mergeRounds", {
                                        fromId: r.id,
                                        toId: prevRound.id,
                                      }),
                                      "history",
                                    );
                                  });
                              }}
                            >
                              <GitMerge />
                              併入前一場
                            </button>
                          )}
                          <button
                            onClick={() => open(r, isActive ? "live" : "detail")}
                          >
                            {isActive ? "進行中" : "查看與補登"}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </>
            ) : (
              <p>尚無點名紀錄</p>
            )}
          </div>
        )}
        {mode === "live" && (
          <section>
            {qr}
            <div className="line">
              <a
                className="primary"
                target="_blank"
                rel="noreferrer"
                href={"/?display=" + sid}
              >
                <Maximize />
                開啟投影
              </a>
              {scanUrl && (
                <a target="_blank" rel="noreferrer" href={scanUrl}>
                  <ScanLine />
                  開啟報到頁
                </a>
              )}
              {left > 0 ? (
                <>
                  <button
                    onClick={() =>
                      run(async () => {
                        await api("extend", { id: sid });
                      })
                    }
                  >
                    加 1 分鐘
                  </button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      confirm("確定結束點名？") &&
                      run(async () =>
                        load(await api("stop", { id: sid }), "detail"),
                      )
                    }
                  >
                    結束點名
                  </button>
                </>
              ) : (
                <button onClick={back}>回到課程</button>
              )}
            </div>
          </section>
        )}
        {["live", "detail"].includes(mode) && s && (() => {
          const primaryList: Pair[] =
            mode === "detail" && officialRoster.length > 0
              ? officialRoster
              : list;
          const primaryIds = new Set(primaryList.map(([n]) => n));
          const extraMarks = marks.filter((m) => !primaryIds.has(m.num));
          const primaryPresent = marks.filter(
            (m) => primaryIds.has(m.num) && present(m),
          ).length;
          const extraPresent = extraMarks.filter(present).length;
          const canRelink = officialRoster.length > 0;
          const renderMarkForm = (num: string, defaultStatus = "補登") => (
            <form
              id="edit-mark"
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  const v = await api("mark", {
                    id: sid,
                    num,
                    status,
                    note,
                  });
                  if (mode === "live")
                    update({
                      ...live,
                      marks: v.marks.filter((x: Mark) => x.sid === sid),
                    });
                  load(v, mode);
                });
              }}
            >
              <select
                aria-label="狀態"
                value={status || defaultStatus}
                onChange={(e) => change(e.target.value)}
              >
                {["補登", "出席", "遲到", "請假", "缺席"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <input
                required
                placeholder="修正原因"
                value={note}
                onChange={(e) => reason(e.target.value)}
              />
              <button disabled={busy}>
                <Check />
                確認
              </button>
              <button type="button" onClick={() => select("")}>
                取消
              </button>
            </form>
          );
          return (
            <>
              <section>
                <div className="badge-row">
                  <small>
                    {c?.name} · {date(s.start)}
                    {s.late_at != null && ` · ${lateNote(s.late_at)}`}
                  </small>
                  {Number(s.allow_open) === 1 && (
                    <small className="tag-warn">開放簽到</small>
                  )}
                </div>
                <h2>
                  {primaryList.length > 0
                    ? `已到 ${primaryPresent} 人 · 其餘 ${primaryList.length - primaryPresent} 人`
                    : `已簽到 ${extraPresent} 人`}
                  {primaryList.length > 0 && extraMarks.length > 0
                    ? `（另有名單外 ${extraMarks.length} 人）`
                    : ""}
                </h2>
                {mode === "detail" && (
                  <div className="row-actions">
                    <button onClick={() => go("history")}>歷史紀錄</button>
                    {!sessions.some((x) => x.end > d.now) && (
                      <button
                        className="primary"
                        onClick={() => {
                          if (reopenId === s.id) {
                            setReopenId("");
                          } else {
                            setReopenId(s.id);
                            setReopenMins(5);
                            setKeepLate(s.late_at != null);
                            setReopenAllowOpen(Number(s.allow_open) === 1);
                          }
                        }}
                      >
                        <RotateCcw />
                        重開此場點名
                      </button>
                    )}
                  </div>
                )}
                {mode === "detail" && reopenId === s.id && (
                  <div className="reopen-panel">
                    <strong>重開「{date(s.start)}」點名（同堂課補登）</strong>
                    <p style={{ margin: "4px 0 8px", fontSize: "14px" }}>
                      保留既有已簽到紀錄並產生新 QR Code，晚到學生補登會併入同一堂課。
                    </p>
                    <div className="preset-row">
                      {[3, 5, 10, 15].map((n) => (
                        <button
                          key={n}
                          type="button"
                          className={reopenMins === n ? "primary" : ""}
                          onClick={() => setReopenMins(n)}
                        >
                          {n} 分
                        </button>
                      ))}
                      <input
                        type="number"
                        aria-label="重開分鐘數"
                        min="1"
                        max="120"
                        value={reopenMins}
                        onChange={(e) => setReopenMins(+e.target.value)}
                      />
                    </div>
                    {s.late_at != null && (
                      <label className="check-card">
                        <input
                          type="checkbox"
                          checked={keepLate}
                          onChange={(e) => setKeepLate(e.target.checked)}
                        />
                        <div>
                          <strong>保留原遲到門檻</strong>
                          <span>
                            {lateNote(s.late_at)}（取消勾選則補登一律記為出席）
                          </span>
                        </div>
                      </label>
                    )}
                    <label className="check-card">
                      <input
                        type="checkbox"
                        checked={reopenAllowOpen || list.length === 0}
                        disabled={list.length === 0}
                        onChange={(e) => setReopenAllowOpen(e.target.checked)}
                      />
                      <div>
                        <strong>加退選開放簽到模式</strong>
                        <span>
                          允許未列入本場名單的學生暫時填寫學號與姓名補登。
                        </span>
                      </div>
                    </label>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="primary"
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            await api("reopen", {
                              id: s.id,
                              minutes: reopenMins,
                              keepLate: s.late_at != null ? keepLate : false,
                              allowOpen: reopenAllowOpen || list.length === 0,
                            });
                            setReopenId("");
                            update(null);
                            load(await api("list"), "live");
                          })
                        }
                      >
                        <ScanLine />
                        立即重開點名
                      </button>
                      <button
                        type="button"
                        onClick={() => setReopenId("")}
                      >
                        取消
                      </button>
                    </div>
                  </div>
                )}
                {primaryList.map(([num, a]) => {
                  const m = marks.find((x) => x.num === num);
                  const inRound = listIds.has(num);
                  const mismatch =
                    m?.name && normName(m.name) !== normName(a)
                      ? m.name
                      : "";
                  return (
                    <div key={num} className="row">
                      <div>
                        <div className="badge-row">
                          <span>
                            {a}　{num}
                          </span>
                          {mismatch && (
                            <small className="tag-warn">
                              自填姓名：{mismatch}
                            </small>
                          )}
                          {!m && !inRound && (
                            <small className="tag-muted">預設排除</small>
                          )}
                        </div>
                        <p>
                          {m
                            ? m.status + " · " + date(m.time) + " " + m.note
                            : inRound
                              ? "未報到"
                              : "未列入該場初選名單（出席率預設排除）"}
                        </p>
                      </div>
                      {edit !== num ? (
                        <button
                          onClick={() => {
                            select(num);
                            setRelink("");
                            change(m ? m.status : "補登");
                            reason("");
                          }}
                        >
                          登記 / 修正
                        </button>
                      ) : (
                        renderMarkForm(num)
                      )}
                    </div>
                  );
                })}
                {primaryList.length === 0 && extraMarks.length === 0 && (
                  <p>尚無學生簽到紀錄。</p>
                )}
              </section>
              {extraMarks.length > 0 && (
                <section className="unlisted-box">
                  <h2>
                    {mode === "detail" && officialRoster.length > 0
                      ? `名單外紀錄（${extraMarks.length} 人）`
                      : `暫時簽到 / 名單外（${extraMarks.length} 人）`}
                  </h2>
                  <p>
                    {officialRoster.length > 0
                      ? "以下簽到不在目前正式名單內（可能為退選、旁聽或打錯學號）。若為打錯學號，可直接改掛至正確學號。"
                      : "此課程尚未匯入正式名單，以下紀錄將在匯入正式名單後以學號自動核對。"}
                  </p>
                  {extraMarks.map((m) => {
                    const pairName = list.find(([n]) => n === m.num)?.[1];
                    const showName = m.name || pairName || "(未填姓名)";
                    const wasInRound = listIds.has(m.num);
                    const isOfficial = officialIds.has(m.num);
                    return (
                      <div key={m.num} className="row">
                        <div>
                          <div className="badge-row">
                            <strong>
                              {showName}　{m.num}
                            </strong>
                            <small
                              className={
                                wasInRound ? "tag-muted" : "tag-warn"
                              }
                            >
                              {wasInRound ? "曾在初選名單" : "名單外簽到"}
                            </small>
                          </div>
                          <p>
                            {m.status} · {date(m.time)} {m.note}
                          </p>
                        </div>
                        {edit === m.num ? (
                          renderMarkForm(m.num, m.status)
                        ) : relink === m.num ? (
                          <form
                            className="relink-form"
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (!targetNum) return;
                              run(async () => {
                                const v = await api("reassign", {
                                  scope: "round",
                                  id: sid,
                                  fromNum: m.num,
                                  toNum: targetNum,
                                  note: relinkNote || undefined,
                                });
                                if (mode === "live")
                                  update({
                                    ...live,
                                    marks: v.marks.filter(
                                      (x: Mark) => x.sid === sid,
                                    ),
                                  });
                                load(v, mode);
                              });
                            }}
                          >
                            <select
                              required
                              aria-label="選擇正式學號"
                              value={targetNum}
                              onChange={(e) => setTargetNum(e.target.value)}
                            >
                              <option value="">
                                請選擇要改掛的正式學號
                              </option>
                              {officialRoster.map(([rn, ra]) => (
                                <option key={rn} value={rn}>
                                  {rn}　{ra}
                                </option>
                              ))}
                            </select>
                            <input
                              placeholder="備註（選填，預設記錄原學號）"
                              maxLength={40}
                              value={relinkNote}
                              onChange={(e) => setRelinkNote(e.target.value)}
                            />
                            <div className="row-actions">
                              <button
                                className="primary"
                                disabled={busy || !targetNum}
                              >
                                <Check />
                                確認改掛
                              </button>
                              <button
                                type="button"
                                onClick={() => setRelink("")}
                              >
                                取消
                              </button>
                            </div>
                          </form>
                        ) : (
                          <div className="row-actions">
                            {canRelink && !isOfficial && (
                              <button
                                onClick={() => {
                                  select("");
                                  setRelink(m.num);
                                  setTargetNum("");
                                  setRelinkNote("");
                                }}
                              >
                                <ArrowRightLeft />
                                改掛學號
                              </button>
                            )}
                            <button
                              onClick={() => {
                                setRelink("");
                                select(m.num);
                                change(m.status);
                                reason("");
                              }}
                            >
                              登記 / 修正
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </section>
              )}
            </>
          );
        })()}
        {mode === "backup" && (
          <section>
            <h1>資料備份</h1>
            <p>
              包含所有課程、學生名單與歷次出席紀錄。檔案含個人資料，請妥善保管。
            </p>
            <button
              className="primary"
              onClick={() =>
                run(async () => {
                  const a = await api("list");
                  const url = URL.createObjectURL(
                    new Blob([JSON.stringify(a)], { type: "application/json" }),
                  );
                  const el = document.createElement("a");
                  el.download = "SOIL-" + Date.now() + ".json";
                  el.href = url;
                  el.click();
                  setTimeout(() => URL.revokeObjectURL(url), 5000);
                })
              }
            >
              <Download />
              下載完整備份
            </button>
            <label>
              從 JSON 還原成新課程，保留現有資料
              <input
                type="file"
                accept=".json"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (
                    f &&
                    confirm("還原成新的課程副本？進行中的點名將標為截止。")
                  )
                    run(async () =>
                      load(
                        await api("restore", {
                          backup: JSON.parse(await f.text()),
                        }),
                      ),
                    );
                }}
              />
            </label>
          </section>
        )}
      </main>
    </>
  );
}
