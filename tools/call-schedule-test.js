// Test serverové části plánování hovoru (functions/chatCall.js → schedule) proti paměťové databázi.
// Spuštění: [CALL_FN_DIR=cesta/k/functions] node tools/call-schedule-test.js
const path = require("path")
const FN_DIR = process.env.CALL_FN_DIR || path.join(__dirname, "..", "..", "dataroom-10men", "functions")
const call = require(path.join(FN_DIR, "chatCall.js"))
const now = Date.now()
const U = { adm: "ADMIN", own: "Owner", me: "MEMBER", host: "GUEST", ro: "MEMBER" }
const mk = () => ({
  rolesByUid: U,
  members: Object.fromEntries(Object.entries(U).map(([u, r], i) => ["m" + i, { id: "m" + i, name: u, email: u + "@x.cz", role: r }])),
  config: { discord_role_id: '"123456"' },
  chat: { rooms: {
    gen: { type: "channel", cid: "gen", name: "Obecné", roles: { MEMBER: "w", GUEST: "r" }, acc: { ro: "r" } },
    thr: { type: "thread", cid: "gen", name: "Doprava" },
    old: { type: "channel", cid: "old", name: "Starý", archived: true, roles: { MEMBER: "w" } }
  } }
})
const dbOf = tree => {
  const get = p => String(p).split("/").filter(Boolean).reduce((c, k) => c == null ? undefined : c[k], tree) ?? null
  let n = 0
  return { ref: p => ({
    get: async () => ({ val: () => get(p) }),
    push: () => ({ key: "k" + (++n) }),
    update: async o => { for (const [k, v] of Object.entries(o)) { const parts = (String(p) + "/" + k).split("/").filter(Boolean); let c = tree; parts.slice(0, -1).forEach(x => c = c[x] ??= {}); c[parts.at(-1)] = v } }
  }) }
}
let fails = 0
const ok = (n, g, info = "") => { console.log((g ? "OK   " : "FAIL ") + n + (g ? "" : "  " + info)); if (!g) fails++ }
const tomorrow = new Date(now + 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Prague" })
const body = (o = {}) => ({ rid: "gen", name: "Online porada", date: tomorrow, start: "18:00", end: "19:30", akce: true, ...o })
const run = async (uid, b, tree = mk()) => { try { return { ok: true, tree, ...(await call.schedule({ db: dbOf(tree), user: { uid } }, b)) } } catch (e) { return { ok: false, code: e.code, msg: e.message, tree } } }
;(async () => {
  let r = await run("adm", body())
  ok("správce hovor naplánuje i s propsáním do 10base", r.ok && r.akce === true, r.msg)
  const a = r.ok && r.tree.akce[r.id]
  ok("akce má název, datum, čas, typ Schůzka a stav Plánovaná", a && a.name === "Online porada" && a.date === tomorrow && a.start === "18:00" && a.end === "19:30" && a.type === "Schůzka" && a.status === "Plánovaná" && a.requires_program === false && a.id === r.id)
  ok("odkaz na hovor je v call_url (10base z něj dělá tlačítko Připojit se) a vede do kanálu", a?.call_url === "https://sidnexon-bot.github.io/10chat/#/call/gen" && a.place === "")
  ok("akce nese značku chat_rid (aby se k ní nezakládal projekt na Drivu)", a?.chat_rid === "gen")
  ok("akce má všechna pole jako akce založená v 10base", ["sraz", "obleceni", "doprava", "harmonogram", "rider", "doc_url", "template_id", "recurrence_type"].every(k => k in a) && a.is_template === false)
  const doch = Object.values(r.tree.dochazka || {})
  ok("docházka vznikne všem členům kromě hostů (4 z 5)", doch.length === 4 && doch.every(d => d.id_akce === r.id && d.status === "" && !/host/.test(d.email)) && r.attendance === 4)
  const q = Object.values(r.tree.calendar_sync_queue || {})
  ok("do fronty kalendáře přijde založení akce", q.length === 1 && q[0].action === "create" && q[0].event_id === r.id && q[0].processed === false && q[0].event_data.start === "18:00")
  const plan = r.tree.chat.plan?.gen?.[r.id]
  ok("plán v kanálu nese název, termín, autora a odkaz na akci", plan && plan.name === "Online porada" && plan.date === tomorrow && plan.start === "18:00" && plan.end === "19:30" && plan.uid === "adm" && typeof plan.ts === "number" && plan.akceId === r.id, JSON.stringify(plan))
  ok("nikam se nic neoznamuje (žádný Discord ani konfigurace)", !JSON.stringify(r.tree).includes("discord_webhook"))
  const off = await run("adm", body({ akce: false }))
  ok("bez propsání jde jen plán: žádná akce, docházka ani kalendář", off.ok && off.akce === false && !off.tree.akce && !off.tree.dochazka && !off.tree.calendar_sync_queue && off.tree.chat.plan.gen[off.id] && !off.tree.chat.plan.gen[off.id].akceId)
  const none = await run("adm", { ...body(), akce: undefined })
  ok("bez volby se akce nezakládá", none.ok && none.akce === false && !none.tree.akce)
  const mem = await run("me", body({ akce: false }))
  ok("běžný člen s právem psát hovor naplánuje (jen plán)", mem.ok && mem.tree.chat.plan.gen[mem.id].uid === "me", mem.msg)
  ok("běžný člen ho ale do 10base nepropíše", (await run("me", body())).code === 403)
  const own = await run("own", body({ rid: "thr" }))
  ok("vlastník naplánuje hovor ve vláknu s propsáním", own.ok && own.tree.akce[own.id].call_url.endsWith("/call/thr") && own.tree.chat.plan.thr[own.id], own.msg)
  const noEnd = await run("adm", body({ end: "" }))
  ok("konec je nepovinný", noEnd.ok && noEnd.tree.akce[noEnd.id].end === "" && !("end" in noEnd.tree.chat.plan.gen[noEnd.id]))
  for (const [n, uid, b, code] of [
    ["host", "host", body({ akce: false }), 403],
    ["člen jen ke čtení", "ro", body({ akce: false }), 403],
    ["neexistující místnost", "adm", body({ rid: "nope" }), 403],
    ["archivovaný kanál", "adm", body({ rid: "old" }), 403],
    ["prázdný název", "adm", body({ name: "   " }), 400],
    ["příliš dlouhý název", "adm", body({ name: "x".repeat(121) }), 400],
    ["neplatné datum", "adm", body({ date: "2026-02-30" }), 400],
    ["datum v minulosti", "adm", body({ date: "2020-01-01" }), 400],
    ["chybí začátek", "adm", body({ start: "" }), 400],
    ["neplatný čas", "adm", body({ start: "25:00" }), 400],
    ["konec před začátkem", "adm", body({ end: "17:00" }), 400],
    ["konec stejný jako začátek", "adm", body({ end: "18:00" }), 400]
  ]) { const x = await run(uid, b); ok(n + " se zamítne", !x.ok && x.code === code, x.ok ? "prošlo" : x.code + " " + x.msg); if (!x.ok) ok("  a nic se nezapsalo", !x.tree.akce && !x.tree.dochazka && !x.tree.chat.plan) }
  const today = await run("adm", body({ date: new Date(now).toLocaleDateString("sv-SE", { timeZone: "Europe/Prague" }) }))
  ok("dnešní den je povolený", today.ok, today.msg)
  console.log(fails ? `\n${fails} selhalo` : "\nVšechny kontroly prošly"); process.exit(fails ? 1 : 0)
})()
