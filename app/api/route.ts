import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../chatgpt-auth";
import { z } from "zod";
const txt = z.string().trim().min(1).max(80);
const roster = z
  .array(z.tuple([txt, txt]))
  .max(500)
  .refine((r) => new Set(r.map((x) => x[0])).size === r.length);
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
        return reply({ name: s.name, late_at: s.late_at ?? null });
      const num = txt.parse(p.num);
      if (
        !JSON.parse(s.roster).some(
          ([n, a]: string[]) => n === num && a === txt.parse(p.name),
        )
      )
        return fail("學號或姓名不符，請確認課程和資料。");
      const markStatus = s.late_at != null && now >= s.late_at ? "遲到" : "出席";
      await q(
        "INSERT OR IGNORE INTO marks SELECT id,?,?,?,'' FROM rounds WHERE id=? AND end>?",
        num,
        markStatus,
        now,
        id,
        Date.now(),
      ).run();
      const m = await q(
        "SELECT time,status FROM marks WHERE sid=? AND num=?",
        id,
        num,
      ).first();
      return m ? reply(m) : fail("點名已截止");
    }
    const u = await getChatGPTUser();
    if (!u) return reply({ login: true }, 401);
    let owner = await q("SELECT uid FROM owner WHERE id=1").first<any>();
    // Only the verified Sites owner email can bootstrap the site-scoped ID.
    if (
      !owner &&
      op === "list" &&
      (await hash(u.email.trim().toLowerCase())) ===
        "bbc18209ae69f737cbc961e5ee9dd489fa92b0fda35bd37a6674170933e8d6c4"
    ) {
      await q("INSERT OR IGNORE INTO owner VALUES(1,?)", u.userId).run();
      owner = await q("SELECT uid FROM owner WHERE id=1").first<any>();
    }
    if (!owner || owner.uid !== u.userId)
      return reply(
        { error: "僅限指定教師使用，學生請掃描課堂 QR Code。" },
        403,
      );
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
            }),
          ),
          marks: z.array(
            z.object({
              sid: txt,
              num: txt,
              status: z.enum(["遲到", "出席", "補登", "請假", "缺席"]),
              time: timestamp,
              note: z.string().max(80),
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
            "INSERT INTO rounds(id,course,roster,start,end,secret,late_at) VALUES(?,?,?,?,?,?,?)",
            key,
            ids.get(r.course),
            clean(r.roster),
            r.start,
            Math.min(now, r.end),
            crypto.randomUUID(),
            r.late_at ?? null,
          ),
        );
      }
      for (let i = 0; i < b.marks.length; i += 16) {
        const group = b.marks.slice(i, i + 16);
        jobs.push(
          q(
            "INSERT INTO marks VALUES " +
              group.map(() => "(?,?,?,?,?)").join(","),
            ...group.flatMap((m) => [
              rounds.get(m.sid),
              m.num,
              m.status,
              m.time,
              m.note,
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
      const result = await q(
        "INSERT INTO rounds(id,course,roster,start,end,secret,late_at) SELECT ?,id,roster,?,?,?,? FROM courses WHERE id=? AND roster!='[]' AND NOT EXISTS(SELECT 1 FROM rounds WHERE course=? AND end>?)",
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
        : fail("請確認名單，或重新整理查看進行中的場次。");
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
        "SELECT roster FROM rounds WHERE id=?",
        id,
      ).first<any>();
      if (!JSON.parse(s.roster).some((x: string[]) => x[0] === p.num))
        return fail("不在本場名單");
      await q(
        "INSERT OR REPLACE INTO marks VALUES(?,?,?,?,?)",
        id,
        p.num,
        z.enum(["補登", "遲到", "請假", "缺席", "出席"]).parse(p.status),
        now,
        txt.parse(p.note),
      ).run();
    }
    if (op === "live") {
      const s = await q("SELECT * FROM rounds WHERE id=?", id).first<any>();
      if (!s) return fail("找不到場次");
      return reply({
        end: s.end,
        now,
        tick,
        late_at: s.late_at ?? null,
        token: await hash(s.secret + ":" + tick),
        marks: (await q("SELECT * FROM marks WHERE sid=?", id).all()).results,
      });
    }
    const [courses, rounds, marks] = await db.batch([
      q("SELECT * FROM courses ORDER BY rowid DESC"),
      q(
        "SELECT id,course,start,end,roster,late_at FROM rounds ORDER BY start DESC",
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
