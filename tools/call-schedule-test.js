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
  const put = (path, v) => { const parts = path.split("/").filter(Boolean); let c = tree; for (const x of parts.slice(0, -1)) { if (v === null && c[x] == null) return; c = c[x] ??= {} } if (v === null) delete c[parts.at(-1)]; else c[parts.at(-1)] = v }
  let n = 0
  return { ref: p => ({
    get: async () => ({ val: () => get(p) }),
    push: () => ({ key: "k" + (++n) }),
    remove: async () => put(String(p), null),
    update: async o => { for (const [k, v] of Object.entries(o)) put(String(p) + "/" + k, v) }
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
  // ── úprava, přesun a zrušení ──
  const act = async (fn, uid, b, tree) => { try { return { ok: true, tree, ...(await call[fn]({ db: dbOf(tree), user: { uid }, body: b }, b)) } } catch (e) { return { ok: false, code: e.code, msg: e.message, tree } } }
  const withBoth = async () => { const tree = mk(); const c1 = await call.schedule({ db: dbOf(tree), user: { uid: "adm" } }, body()); const c2 = await call.schedule({ db: dbOf(tree), user: { uid: "me" } }, body({ akce: false, name: "Jen kanál" })); tree.dochazka.extra = { id: "extra", id_akce: "jiná", email: "x@x.cz" }; tree.program = { p1: { id: "p1", id_akce: c1.id }, p2: { id: "p2", id_akce: "jiná" } }; tree.grilovacka_items = { [c1.id]: { a: 1 } }; tree.akce[c1.id].google_event_id = "gcal123"; return { tree, a: c1.id, p: c2.id } }
  const day2 = new Date(now + 864e5 * 2).toLocaleDateString("sv-SE", { timeZone: "Europe/Prague" })
  let w = await withBoth()
  let u = await act("updatePlan", "adm", { rid: "gen", id: w.a, name: "Přejmenováno", date: day2, start: "17:00", end: "18:00" }, w.tree)
  ok("úprava plánu propsaného do 10base změní název, den a čas v plánu i v akci", u.ok && w.tree.akce[w.a].name === "Přejmenováno" && w.tree.akce[w.a].date === day2 && w.tree.akce[w.a].start === "17:00" && w.tree.akce[w.a].end === "18:00" && w.tree.chat.plan.gen[w.a].date === day2 && w.tree.chat.plan.gen[w.a].name === "Přejmenováno", u.msg)
  ok("akce po úpravě dál nese odkaz na hovor, typ i značku kanálu", w.tree.akce[w.a].call_url.endsWith("/call/gen") && w.tree.akce[w.a].type === "Schůzka" && w.tree.akce[w.a].chat_rid === "gen")
  const qs = Object.values(w.tree.calendar_sync_queue)
  ok("do fronty kalendáře přijde úprava s novým časem", qs.some(x => x.action === "update" && x.event_id === w.a && x.event_data.start === "17:00" && x.event_data.date === day2))
  ok("docházka ani zbytek akce se úpravou nezmění", Object.values(w.tree.dochazka).filter(d => d.id_akce === w.a).length === 4)
  u = await act("updatePlan", "adm", { rid: "gen", id: w.a, name: "Bez konce", date: day2, start: "17:00", end: "" }, w.tree)
  ok("odstranění konce vymaže konec v plánu i v akci", u.ok && w.tree.akce[w.a].end === "" && !("end" in w.tree.chat.plan.gen[w.a]))
  u = await act("updatePlan", "me", { rid: "gen", id: w.p, name: "Můj plán", date: day2, start: "10:00", end: "" }, w.tree)
  ok("autor upraví plán bez akce (akce se nezakládá)", u.ok && w.tree.chat.plan.gen[w.p].name === "Můj plán" && u.akce === false && Object.keys(w.tree.akce).length === 1, u.msg)
  ok("člen nesmí upravit hovor propsaný do 10base", (await act("updatePlan", "me", { rid: "gen", id: w.a, name: "X", date: day2, start: "10:00" }, w.tree)).code === 403)
  ok("cizí plán bez akce člen neupraví", (await act("updatePlan", "ro", { rid: "gen", id: w.p, name: "X", date: day2, start: "10:00" }, w.tree)).code === 403)
  ok("správce upraví cizí plán bez akce", (await act("updatePlan", "adm", { rid: "gen", id: w.p, name: "Správcem", date: day2, start: "11:00" }, w.tree)).ok)
  ok("úprava do minulosti se zamítne a nic se nezmění", (await act("updatePlan", "adm", { rid: "gen", id: w.a, name: "Minulost", date: "2020-01-01", start: "10:00" }, w.tree)).code === 400 && w.tree.akce[w.a].name === "Bez konce")
  ok("úprava neexistujícího plánu vrátí 404", (await act("updatePlan", "adm", { rid: "gen", id: "nic", name: "X", date: day2, start: "10:00" }, w.tree)).code === 404)
  ok("plán z jiné místnosti jde upravit jen s přístupem k té místnosti", (await act("updatePlan", "adm", { rid: "old", id: w.a, name: "X", date: day2, start: "10:00" }, w.tree)).code === 403)
  // zrušení
  const dp = await act("deletePlan", "me", { rid: "gen", id: w.a }, w.tree)
  ok("člen nesmí zrušit hovor propsaný do 10base", dp.code === 403 && w.tree.akce[w.a])
  ok("autor zruší plán bez akce, akce ani docházka zůstanou", (await act("deletePlan", "me", { rid: "gen", id: w.p }, w.tree)).ok && !w.tree.chat.plan.gen[w.p] && w.tree.akce[w.a] && Object.keys(w.tree.dochazka).length === 5)
  const del = await act("deletePlan", "adm", { rid: "gen", id: w.a }, w.tree)
  ok("správce zruší propsaný hovor: plán i akce jsou pryč", del.ok && !w.tree.akce[w.a] && !w.tree.chat.plan?.gen?.[w.a], del.msg)
  ok("zruší se i docházka, program a položky grilovačky jen té akce", Object.keys(w.tree.dochazka).join() === "extra" && Object.keys(w.tree.program).join() === "p2" && !w.tree.grilovacka_items?.[w.a])
  const dq = Object.values(w.tree.calendar_sync_queue).filter(x => x.action === "delete")
  ok("do fronty kalendáře přijde smazání se zápisem Google události", dq.length === 1 && dq[0].event_id === w.a && dq[0].event_data.google_event_id === "gcal123")
  ok("opakované zrušení vrátí 404", (await act("deletePlan", "adm", { rid: "gen", id: w.a }, w.tree)).code === 404)
  // akce změněná nebo smazaná jako první v 10base
  w = await withBoth(); delete w.tree.akce[w.a]
  u = await act("updatePlan", "adm", { rid: "gen", id: w.a, name: "X", date: day2, start: "10:00" }, w.tree)
  ok("úprava plánu, jehož akce byla smazána v 10base, vrátí 410 a plán odstraní", u.code === 410 && !w.tree.chat.plan.gen[w.a])
  w = await withBoth(); delete w.tree.akce[w.a]
  ok("zrušení plánu, jehož akce už v 10base není, smaže jen plán", (await act("deletePlan", "adm", { rid: "gen", id: w.a }, w.tree)).ok && !w.tree.chat.plan.gen[w.a] && !Object.values(w.tree.calendar_sync_queue || {}).some(x => x.action === "delete"))
  // úklid plánu po smazání akce v 10base (spouštěč)
  w = await withBoth(); const gone = w.tree.akce[w.a]; delete w.tree.akce[w.a]
  ok("smazání akce v 10base odstraní plán z kanálu", await call.cleanupPlan(dbOf(w.tree), w.a, gone) && !w.tree.chat.plan.gen[w.a] && w.tree.chat.plan.gen[w.p])
  ok("úklid ignoruje akce bez značky kanálu a nic nesmaže", (await call.cleanupPlan(dbOf(w.tree), w.p, { id: w.p, name: "bez značky" })) === false && w.tree.chat.plan.gen[w.p])
  console.log(fails ? `\n${fails} selhalo` : "\nVšechny kontroly prošly"); process.exit(fails ? 1 : 0)
})()
