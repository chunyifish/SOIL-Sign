import { env } from "cloudflare:workers";
import { z } from "zod";
import {
  clearSessionCookie,
  createSessionCookie,
  isTeacherAuthenticated,
  verifyTeacherPassword,
} from "../../lib/auth";
const txt = z.string().trim().min(1).max(80);
const normId = (s: string) => s.replace(/[\s\u3000]+/g, "").toUpperCase();
const normName = (s: string) => s.trim().replace(/[\s\u3000]+/g, " ");
const roster = z
  .array(z.tuple([txt, txt]))
  .max(500)
  .refine((r) => new Set(r.map((x) => normId(x[0]))).size === r.length);
const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const fail = (error: string) => reply({ error }, 400);
async function hash(s: string) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
}
function parseTaipeiLateAt(lateTime: unknown, now: number): number | null {
  if (lateTime == null || lateTime === "") return null;
  const value = z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/)
    .parse(lateTime);
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now));
  // 教師指定 HH:mm 時，該分鐘內（HH:mm:00–59）仍算出席，下一分鐘 HH:(mm+1):00 起算遲到。
  return Date.parse(`${date}T${value}:00+08:00`) + 60000;
}
export async function POST(req: Request) {
  if (
    req.headers.get("x-soil") !== "1" ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return fail("請從本站操作");
  try {
    const db = env.DB!,
      q = (sql: string, ...values: any[]) =>
        values.length ? db.prepare(sql).bind(...values) : db.prepare(sql);
    const p = (await req.json()) as any,
      now = Date.now(),
      tick = Math.floor(now / 15000);
    const { op, id } = p;
    if (op === "scan" || op === "join") {
      const s = await q(
        "SELECT r.*, c.name FROM rounds r JOIN courses c ON c.id=r.course WHERE r.id=?",
        txt.parse(id),
      ).first<any>();
      if (!s || s.end <= now)
        return fail("點名已截止或場次不存在，請聯絡老師。");
      const t = z.number().int().parse(p.tick);
      if (
        t > tick ||
        tick - t > 4 ||
        p.token !== (await hash(s.secret + ":" + t))
      )
        return fail("連結已過期，請重新掃描投影畫面。");
      if (op === "scan")
        return reply({
          name: s.name,
          late_at: s.late_at ?? null,
          allow_open: Number(s.allow_open) === 1,
        });
      const rawNum = normName(txt.parse(p.num)).replace(/\s+/g, "");
      const submittedName = normName(txt.parse(p.name));
      const sessionRoster = JSON.parse(s.roster) as [string, string][];
      const matchedPair = sessionRoster.find(
        ([n]) => normId(n) === normId(rawNum),
      );
      const allowOpen = Number(s.allow_open) === 1;
      if (!allowOpen) {
        if (!matchedPair || normName(matchedPair[1]) !== submittedName)
          return fail("學號或姓名不符，請確認課程和資料。");
      }
      const canonicalNum = matchedPair ? matchedPair[0] : rawNum.toUpperCase();
      if (!canonicalNum) return fail("請輸入學號。");
      if (!matchedPair) {
        const cnt = await q(
          "SELECT COUNT(*) AS total FROM marks WHERE sid=?",
          id,
        ).first<{ total: number }>();
        if ((cnt?.total ?? 0) >= 500)
          return fail("本場報到人數已達上限（500 人），請聯絡老師。");
      }
      const storedName =
        matchedPair && normName(matchedPair[1]) === submittedName
          ? null
          : submittedName;
      const markStatus =
        s.late_at != null && now >= s.late_at ? "遲到" : "出席";
      const ins = await q(
        "INSERT OR IGNORE INTO marks(sid,num,status,time,note,name) SELECT id,?,?,?,'',? FROM rounds WHERE id=? AND end>?",
        canonicalNum,
        markStatus,
        now,
        storedName,
        id,
        Date.now(),
      ).run();
      const m = await q(
        "SELECT num,time,status,name FROM marks WHERE sid=? AND num=?",
        id,
        canonicalNum,
      ).first<any>();
      if (!m) return fail("點名已截止");
      return reply({
        num: m.num,
        name: m.name || matchedPair?.[1] || submittedName,
        time: m.time,
        status: m.status,
        already: !ins.meta.changes,
        unlisted: !matchedPair,
        name_mismatch:
          !!matchedPair &&
          !!m.name &&
          normName(m.name) !== normName(matchedPair[1]),
      });
    }
    if (op === "logout") {
      return Response.json(
        { ok: true },
        {
          status: 200,
          headers: {
            "Cache-Control": "private, no-store",
            "Set-Cookie": clearSessionCookie(req),
          },
        },
      );
    }
    if (op === "login") {
      const expected = env.TEACHER_PASSWORD;
      const secret = env.SESSION_SECRET;
      if (!expected || !secret)
        return reply(
          { error: "尚未設定教師管理密碼（TEACHER_PASSWORD / SESSION_SECRET）。" },
          500,
        );
      const submitted = typeof p.password === "string" ? p.password : "";
      if (!submitted || !(await verifyTeacherPassword(submitted, expected)))
        return reply({ error: "密碼錯誤，請再試一次。" }, 401);
      return Response.json(
        { ok: true },
        {
          status: 200,
          headers: {
            "Cache-Control": "private, no-store",
            "Set-Cookie": await createSessionCookie(req, secret, now),
          },
        },
      );
    }
    if (!(await isTeacherAuthenticated(req, env.SESSION_SECRET, now)))
      return reply({ login: true }, 401);
    if (op === "restore") {
      const timestamp = z.number().int().nonnegative();
      const b = z
        .object({
          courses: z
            .array(z.object({ id: txt, name: txt, roster: z.string() }))
            .min(1),
          rounds: z.array(
            z.object({
              id: txt,
              course: txt,
              start: timestamp,
              end: timestamp,
              roster: z.string(),
              late_at: timestamp.nullable().optional(),
              allow_open: z.number().int().min(0).max(1).optional(),
            }),
          ),
          marks: z.array(
            z.object({
              sid: txt,
              num: txt,
              status: z.enum(["遲到", "出席", "補登", "請假", "缺席"]),
              time: timestamp,
              note: z.string().max(80),
              name: z.string().max(80).nullable().optional(),
            }),
          ),
        })
        .parse(p.backup);
      const ids = new Map<string, string>(),
        jobs = [];
      const clean = (r: string) => JSON.stringify(roster.parse(JSON.parse(r)));
      for (const c of b.courses) {
        const key = crypto.randomUUID();
        ids.set(c.id, key);
        jobs.push(
          q(
            "INSERT INTO courses VALUES(?,?,?)",
            key,
            ("還原 " + c.name).slice(0, 80),
            clean(c.roster),
          ),
        );
      }
      const rounds = new Map<string, string>();
      for (const r of b.rounds) {
        const key = crypto.randomUUID();
        rounds.set(r.id, key);
        jobs.push(
          q(
            "INSERT INTO rounds(id,course,roster,start,end,secret,late_at,allow_open) VALUES(?,?,?,?,?,?,?,?)",
            key,
            ids.get(r.course),
            clean(r.roster),
            r.start,
            Math.min(now, r.end),
            crypto.randomUUID(),
            r.late_at ?? null,
            r.allow_open ?? 0,
          ),
        );
      }
      for (let i = 0; i < b.marks.length; i += 16) {
        const group = b.marks.slice(i, i + 16);
        jobs.push(
          q(
            "INSERT INTO marks(sid,num,status,time,note,name) VALUES " +
              group.map(() => "(?,?,?,?,?,?)").join(","),
            ...group.flatMap((m) => [
              rounds.get(m.sid),
              m.num,
              m.status,
              m.time,
              m.note,
              m.name ?? null,
            ]),
          ),
        );
      }
      await db.batch(jobs);
    }
    if (op === "save") {
      const data = JSON.stringify(roster.parse(p.rows)),
        name = txt.parse(p.name);
      if (id)
        await q(
          "UPDATE courses SET name=?,roster=? WHERE id=?",
          name,
          data,
          id,
        ).run();
      else
        await q(
          "INSERT INTO courses VALUES(?,?,?)",
          crypto.randomUUID(),
          name,
          data,
        ).run();
    }
    if (op === "deleteCourse") {
      const courseId = txt.parse(id);
      const target = await q(
        "SELECT id FROM courses WHERE id=?",
        courseId,
      ).first();
      if (!target) return fail("找不到課程。");
      const active = await q(
        "SELECT 1 FROM rounds WHERE course=? AND end>? LIMIT 1",
        courseId,
        now,
      ).first();
      if (active) return fail("此課程尚有進行中的點名，請先結束點名再刪除。");
      await db.batch([
        q(
          "DELETE FROM marks WHERE sid IN (SELECT id FROM rounds WHERE course=?)",
          courseId,
        ),
        q("DELETE FROM rounds WHERE course=?", courseId),
        q("DELETE FROM courses WHERE id=?", courseId),
      ]);
    }
    if (op === "start") {
      const sid = crypto.randomUUID();
      const lateAt = parseTaipeiLateAt(p.lateTime, now);
      const allowOpen = p.allowOpen === true || p.allowOpen === 1 ? 1 : 0;
      const result = await q(
        allowOpen
          ? "INSERT INTO rounds(id,course,roster,start,end,secret,late_at,allow_open) SELECT ?,id,roster,?,?,?,?,1 FROM courses WHERE id=? AND NOT EXISTS(SELECT 1 FROM rounds WHERE course=? AND end>?)"
          : "INSERT INTO rounds(id,course,roster,start,end,secret,late_at,allow_open) SELECT ?,id,roster,?,?,?,?,0 FROM courses WHERE id=? AND roster!='[]' AND NOT EXISTS(SELECT 1 FROM rounds WHERE course=? AND end>?)",
        sid,
        now,
        now + z.number().int().min(1).max(120).parse(p.minutes) * 60000,
        crypto.randomUUID(),
        lateAt,
        id,
        id,
        now,
      ).run();
      return result.meta.changes
        ? reply({ sid })
        : fail("請確認名單（或勾選加退選開放簽到），或重新整理查看進行中的場次。");
    }
    if (op === "reopen") {
      const targetId = txt.parse(id);
      const minutes = z.number().int().min(1).max(120).parse(p.minutes);
      const s = await q(
        "SELECT id,course,end,late_at,allow_open FROM rounds WHERE id=?",
        targetId,
      ).first<any>();
      if (!s) return fail("找不到場次。");
      if (s.end > now) return fail("此場次仍在進行中，可直接使用「加 1 分鐘」。");
      const nextLateAt =
        p.keepLate === false ? null : (s.late_at ?? null);
      const nextAllowOpen =
        typeof p.allowOpen === "boolean"
          ? p.allowOpen
            ? 1
            : 0
          : Number(s.allow_open) === 1
            ? 1
            : 0;
      const result = await q(
        "UPDATE rounds SET end=?, secret=?, late_at=?, allow_open=? WHERE id=? AND end<=? AND NOT EXISTS(SELECT 1 FROM rounds r2 WHERE r2.course=rounds.course AND r2.id!=rounds.id AND r2.end>?)",
        now + minutes * 60000,
        crypto.randomUUID(),
        nextLateAt,
        nextAllowOpen,
        targetId,
        now,
        now,
      ).run();
      return result.meta.changes
        ? reply({ sid: targetId })
        : fail("同課程已有其他進行中的點名，請先結束後再重開此場次。");
    }
    if (op === "mergeRounds") {
      const fromId = txt.parse(p.fromId);
      const toId = txt.parse(p.toId);
      if (fromId === toId) return fail("來源與目標場次不可相同。");
      const [src, dst] = await Promise.all([
        q(
          "SELECT id,course,roster,start,end,late_at,allow_open FROM rounds WHERE id=?",
          fromId,
        ).first<any>(),
        q(
          "SELECT id,course,roster,start,end,late_at,allow_open FROM rounds WHERE id=?",
          toId,
        ).first<any>(),
      ]);
      if (!src || !dst) return fail("找不到要合併的場次。");
      if (src.course !== dst.course) return fail("僅可合併同一課程的場次。");
      if (src.end > now || dst.end > now)
        return fail("請先結束進行中的點名，再進行合併。");
      const dstRoster = JSON.parse(dst.roster) as [string, string][];
      const srcRoster = JSON.parse(src.roster) as [string, string][];
      const seen = new Set(dstRoster.map(([n]) => normId(n)));
      const mergedRoster = [...dstRoster];
      for (const pair of srcRoster) {
        const key = normId(pair[0]);
        if (!seen.has(key)) {
          seen.add(key);
          mergedRoster.push(pair);
        }
      }
      if (mergedRoster.length > 500)
        return fail("合併後名單超過 500 人上限。");
      const [srcMarksRes, dstMarksRes] = await Promise.all([
        q(
          "SELECT sid,num,status,time,note,name FROM marks WHERE sid=?",
          fromId,
        ).all(),
        q(
          "SELECT sid,num,status,time,note,name FROM marks WHERE sid=?",
          toId,
        ).all(),
      ]);
      const rank: Record<string, number> = {
        出席: 5,
        補登: 4,
        遲到: 3,
        請假: 2,
        缺席: 1,
      };
      const dstMap = new Map<string, any>();
      for (const m of dstMarksRes.results as any[]) {
        dstMap.set(m.num, m);
      }
      const jobs = [
        q(
          "UPDATE rounds SET roster=?, allow_open=? WHERE id=?",
          JSON.stringify(mergedRoster),
          Number(dst.allow_open) === 1 || Number(src.allow_open) === 1 ? 1 : 0,
          toId,
        ),
      ];
      for (const m of srcMarksRes.results as any[]) {
        const prev = dstMap.get(m.num);
        if (!prev) {
          jobs.push(
            q(
              "INSERT INTO marks(sid,num,status,time,note,name) VALUES(?,?,?,?,?,?)",
              toId,
              m.num,
              m.status,
              m.time,
              m.note,
              m.name ?? null,
            ),
          );
        } else {
          const rNew = rank[m.status] ?? 0;
          const rOld = rank[prev.status] ?? 0;
          if (rNew > rOld || (rNew === rOld && m.time < prev.time)) {
            jobs.push(
              q(
                "INSERT OR REPLACE INTO marks(sid,num,status,time,note,name) VALUES(?,?,?,?,?,?)",
                toId,
                m.num,
                m.status,
                m.time,
                m.note || prev.note || "",
                m.name ?? prev.name ?? null,
              ),
            );
          }
        }
      }
      jobs.push(
        q("DELETE FROM marks WHERE sid=?", fromId),
        q("DELETE FROM rounds WHERE id=?", fromId),
      );
      await db.batch(jobs);
    }
    if (op === "stop" || op === "extend")
      await q(
        "UPDATE rounds SET end=" +
          (op === "stop" ? "?" : "end+60000") +
          " WHERE id=? AND end>?",
        ...(op === "stop" ? [now] : []),
        id,
        now,
      ).run();
    if (op === "mark") {
      const s = await q(
        "SELECT r.roster, c.roster AS course_roster FROM rounds r JOIN courses c ON c.id=r.course WHERE r.id=?",
        txt.parse(id),
      ).first<any>();
      if (!s) return fail("找不到場次");
      const num = txt.parse(p.num);
      const existing = await q(
        "SELECT name FROM marks WHERE sid=? AND num=?",
        id,
        num,
      ).first<{ name: string | null }>();
      const inRound = (JSON.parse(s.roster) as string[][]).some(
        (x) => x[0] === num,
      );
      const inCourse = (JSON.parse(s.course_roster) as string[][]).some(
        (x) => x[0] === num,
      );
      if (!inRound && !inCourse && !existing) return fail("不在本場或正式名單");
      await q(
        "INSERT OR REPLACE INTO marks(sid,num,status,time,note,name) VALUES(?,?,?,?,?,?)",
        id,
        num,
        z.enum(["補登", "遲到", "請假", "缺席", "出席"]).parse(p.status),
        now,
        txt.parse(p.note),
        existing?.name ?? null,
      ).run();
    }
    if (op === "reassign") {
      const scope = z.enum(["round", "course"]).parse(p.scope);
      const targetId = txt.parse(id);
      const fromNum = txt.parse(p.fromNum);
      const toNum = txt.parse(p.toNum);
      const extraNote =
        p.note == null || String(p.note).trim() === ""
          ? ""
          : z.string().trim().max(40).parse(p.note);
      if (fromNum === toNum) return fail("目標學號不可與原學號相同。");
      let courseRow: { id: string; roster: string } | null = null;
      let sourceMarks: any[] = [];
      if (scope === "round") {
        const s = await q(
          "SELECT r.id, c.id AS course_id, c.roster FROM rounds r JOIN courses c ON c.id=r.course WHERE r.id=?",
          targetId,
        ).first<any>();
        if (!s) return fail("找不到場次。");
        courseRow = { id: s.course_id, roster: s.roster };
        sourceMarks = (
          await q(
            "SELECT sid,num,status,time,note,name FROM marks WHERE sid=? AND num=?",
            targetId,
            fromNum,
          ).all()
        ).results as any[];
      } else {
        courseRow = await q(
          "SELECT id,roster FROM courses WHERE id=?",
          targetId,
        ).first<{ id: string; roster: string }>();
        if (!courseRow) return fail("找不到課程。");
        sourceMarks = (
          await q(
            "SELECT m.sid,m.num,m.status,m.time,m.note,m.name FROM marks m JOIN rounds r ON r.id=m.sid WHERE r.course=? AND m.num=?",
            targetId,
            fromNum,
          ).all()
        ).results as any[];
      }
      const official = JSON.parse(courseRow.roster) as [string, string][];
      if (!official.length) return fail("請先匯入正式名單再改掛學號。");
      if (official.some(([n]) => n === fromNum))
        return fail("此學號已在正式名單中，無須改掛。");
      if (!official.some(([n]) => n === toNum))
        return fail("目標學號不在正式名單中。");
      if (!sourceMarks.length) return fail("找不到可改掛的簽到紀錄。");
      for (const m of sourceMarks) {
        const clash = await q(
          "SELECT 1 FROM marks WHERE sid=? AND num=?",
          m.sid,
          toNum,
        ).first();
        if (clash)
          return fail(
            scope === "round"
              ? "目標學號在此場次已有紀錄，請先確認或直接修正。"
              : "目標學號在部分場次已有紀錄，請進入該場次個別處理。",
          );
      }
      const jobs = [];
      for (const m of sourceMarks) {
        const base =
          extraNote ||
          `由 ${fromNum}${m.name ? `（${m.name}）` : ""} 改掛`;
        const mergedNote = (m.note ? `${m.note}；${base}` : base).slice(0, 80);
        jobs.push(
          q(
            "INSERT INTO marks(sid,num,status,time,note,name) VALUES(?,?,?,?,?,?)",
            m.sid,
            toNum,
            m.status,
            m.time,
            mergedNote,
            m.name ?? null,
          ),
          q("DELETE FROM marks WHERE sid=? AND num=?", m.sid, fromNum),
        );
      }
      await db.batch(jobs);
    }
    if (op === "live") {
      const s = await q("SELECT * FROM rounds WHERE id=?", id).first<any>();
      if (!s) return fail("找不到場次");
      return reply({
        end: s.end,
        now,
        tick,
        late_at: s.late_at ?? null,
        allow_open: Number(s.allow_open) === 1,
        token: await hash(s.secret + ":" + tick),
        marks: (await q("SELECT * FROM marks WHERE sid=?", id).all()).results,
      });
    }
    const [courses, rounds, marks] = await db.batch([
      q("SELECT * FROM courses ORDER BY rowid DESC"),
      q(
        "SELECT id,course,start,end,roster,late_at,allow_open FROM rounds ORDER BY start DESC",
      ),
      q("SELECT * FROM marks"),
    ]);
    return reply({
      courses: courses.results,
      rounds: rounds.results,
      marks: marks.results,
      now,
    });
  } catch (e) {
    return fail(
      e instanceof z.ZodError
        ? "請檢查欄位、重複學號或名單上限（500 人）。"
        : "資料處理失敗，請重新整理後再試。",
    );
  }
}
