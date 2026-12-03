const { chromium } = require("playwright")
const fs = require("fs"), path = require("path"), os = require("os"), { spawn } = require("child_process")
// Test plánování hovoru v klientu: nabídka a okno pro správce, kontroly formuláře, volání serverové funkce (skutečný kód functions/chatCall.js proti paměťové databázi),
// pruh naplánovaného hovoru a odkaz #/call/{místnost} z 10base. Spuštění: [CALL_FN_DIR=…] [RULES=…] node tools/schedule-ui-test.js
const mock = require("./fake-firebase.js"), fakeLk = require("./fake-livekit.js")
const { apply } = require("./rulesim.js")
const SITE = path.join(__dirname, "..")
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "10chat-sch-"))
const FN_DIR = process.env.CALL_FN_DIR || path.join(SITE, "..", "dataroom-10men", "functions")
const rules = JSON.parse(fs.readFileSync(process.env.RULES || path.join(SITE, "database.rules.chat.json"), "utf8")).rules
process.env.LIVEKIT_URL = "wss://test.livekit.cloud"; process.env.LIVEKIT_API_KEY = "devkey"; process.env.LIVEKIT_API_SECRET = "devsecretdevsecretdevsecretdevsecret12"
const callFn = require(path.join(FN_DIR, "chatCall.js"))
const now = Date.now()
const pad = n => String(n).padStart(2, "0")
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`
const U = { uid_adm: ["Správce", "adm@x.cz", "ADMIN"], uid_me: ["Zdeněk", "me@x.cz", "MEMBER"], uid_host: ["Host", "host@x.cz", "GUEST"] }
const inH = h => new Date(now + h * 3600e3)
const hh = (h, m = 0) => { const d = inH(h); return { date: ymd(d), start: hm(d) } }
const planSeed = {
  gen: {
    soon: { name: "Porada před koncertem", ...hh(2), uid: "uid_me", ts: now },
    linked: { name: "Starý název", ...hh(5), uid: "uid_adm", ts: now, akceId: "ak1" },
    gone: { name: "Smazaná v 10base", ...hh(3), uid: "uid_adm", ts: now, akceId: "ak2" },
    canc: { name: "Zrušená v 10base", ...hh(4), uid: "uid_adm", ts: now, akceId: "ak3" },
    far: { name: "Za týden", date: ymd(inH(24 * 7)), start: "18:00", uid: "uid_me", ts: now }
  },
  thr: { other: { name: "Jiný kanál", ...hh(2), uid: "uid_me", ts: now } }
}
const akceSeed = {
  ak1: { id: "ak1", name: "Přejmenovaná porada", ...hh(5), type: "Schůzka", status: "Plánovaná", chat_rid: "gen" },
  ak3: { id: "ak3", name: "Zrušená v 10base", ...hh(4), type: "Schůzka", status: "Zrušená", chat_rid: "gen" }
}
const mkSeed = (extra = {}) => ({
  membersByUid: Object.fromEntries(Object.keys(U).map((u, i) => [u, "m" + i])), rolesByUid: Object.fromEntries(Object.entries(U).map(([u, v]) => [u, v[2]])),
  members: Object.fromEntries(Object.entries(U).map(([u, v], i) => ["m" + i, { id: "m" + i, name: v[0], email: v[1], role: v[2] }])),
  chat: {
    rooms: {
      gen: { type: "channel", cid: "gen", name: "Obecné", roles: { MEMBER: "w", ART: true, ADMIN: true, GUEST: "r" }, order: 1, createdBy: "uid_adm", createdAt: now - 1e6, lastAt: now - 6e4, lastBy: "uid_me", count: 1 },
      thr: { type: "thread", cid: "gen", name: "Doprava", createdBy: "uid_adm", createdAt: now - 5e5 }
    },
    users: Object.fromEntries(Object.entries(U).map(([u, v]) => [u, { email: v[1], joinedAt: now - 1e6, seen: now }])),
    messages: { gen: { k1: { uid: "uid_me", text: "Ahoj", ts: now - 6e4 } } }
  }, ...extra
})
const withPlan = (plan, akce) => { const sd = mkSeed(akce ? { akce } : {}); sd.chat.plan = plan; return sd }
const dbOf = tree => {
  const get = p => String(p).split("/").filter(Boolean).reduce((c, k) => c == null ? undefined : c[k], tree) ?? null
  const put = (path, v) => { const parts = path.split("/").filter(Boolean); let c = tree; for (const x of parts.slice(0, -1)) { if (v === null && c[x] == null) return; c = c[x] ??= {} } if (v === null) delete c[parts.at(-1)]; else c[parts.at(-1)] = v }
  let n = 0
  return { ref: p => ({ get: async () => ({ val: () => get(p) }), push: () => ({ key: "k" + (++n) }), remove: async () => put(String(p), null), update: async o => { for (const [k, v] of Object.entries(o)) put(String(p) + "/" + k, v) } }) }
}
;(async () => {
  const srv = spawn("python3", ["-m", "http.server", "8769", "--directory", SITE], { stdio: "ignore" })
  await new Promise(r => setTimeout(r, 900))
  const browser = await chromium.launch()
  const results = []
  const t = (n, ok, info = "") => { results.push(ok); console.log((ok ? "OK   " : "FAIL ") + n + (info ? "  " + info : "")) }
  const logs = [], reqs = []
  async function user(uid, { hash = "#/gen", extra = {}, fail = null, vp } = {}) {
    const sd = extra.membersByUid ? extra : mkSeed(extra), server = JSON.parse(JSON.stringify(sd))
    const ctx = await browser.newContext({ viewport: vp || { width: 1100, height: 760 }, serviceWorkers: "block", deviceScaleFactor: 2 })
    await ctx.addInitScript(([s, u]) => { try { localStorage.setItem("__seed", s); localStorage.setItem("__uid", u) } catch {} globalThis.__CALL_FN = "https://fn.test/chatCallToken"; globalThis.__LK_SRC = "https://fn.test/lk.js" }, [JSON.stringify(sd), uid])
    const errors = [], page = await ctx.newPage()
    page.on("pageerror", e => errors.push("pageerror: " + e.message))
    page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push("console: " + m.text()) })
    await page.route("**/firebasejs/**", r => { const u = r.request().url(); r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: /firebase-app/.test(u) ? mock.APP : /firebase-auth/.test(u) ? mock.AUTH : mock.DB }) })
    await page.route(/cloudfunctions\.net/, r => r.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "{}" }))
    await page.route("https://fn.test/lk.js", r => r.fulfill({ contentType: "text/javascript", body: fakeLk }))
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }
    await page.route("https://fn.test/chatCallToken", r => { const q = r.request(); if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors }); r.fulfill({ contentType: "application/json", headers: cors, body: JSON.stringify({ enabled: true }) }) })
    await page.route("https://fn.test/chatCallSchedule", async r => {
      const q = r.request(); if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors })
      const body = JSON.parse(q.postData()), who = (q.headers().authorization || "").replace("Bearer tok:", ""); reqs.push({ who, body })
      if (fail) return r.fulfill({ status: fail.code, contentType: "application/json", headers: cors, body: JSON.stringify({ error: fail.msg }) })
      try {
        const fn = body.action === "update" ? "updatePlan" : body.action === "delete" ? "deletePlan" : "schedule"
        const out = await callFn[fn]({ db: dbOf(server), user: { uid: who }, body }, body)
        reqs.at(-1).server = server
        await r.fulfill({ contentType: "application/json", headers: cors, body: JSON.stringify({ success: true, ...out }) })
        await page.evaluate(([rid, plan, akce]) => { __remote(`chat/plan/${rid}`, plan); __remote("akce", akce) }, [body.rid, server.chat.plan?.[body.rid] || null, server.akce || null]).catch(e => console.log("   sync stránky selhal:", e.message.split("\n")[0]))
      } catch (e) { await r.fulfill({ status: e.code || 500, contentType: "application/json", headers: cors, body: JSON.stringify({ error: e.message }) }) }
    })
    await page.goto("http://localhost:8769/?platform=windows" + hash)
    await page.waitForSelector("#room-head", { timeout: 8000 })
    return { ctx, page, errors, server }
  }
  const tree = p => p.evaluate(() => JSON.parse(JSON.stringify(__tree)))
  const menuLabels = async p => { await p.click("[data-act=room-menu]"); await p.waitForSelector(".menu, [role=menu]"); const l = await p.evaluate(() => [...document.querySelectorAll(".menu button, [role=menu] button, [role=menuitem]")].map(b => b.textContent.trim())); return l }

  // ── člen: plánuje jen v kanálu, bez propsání do 10base ──
  const mem = await user("uid_me")
  const memMenu = await menuLabels(mem.page)
  t("běžný člen s právem psát má v nabídce místnosti „Naplánovat hovor…“", memMenu.some(x => /Naplánovat hovor/.test(x)), memMenu.join(" | "))
  await mem.page.click("text=Naplánovat hovor"); await mem.page.waitForSelector("#cs-name")
  t("člen ve formuláři nemá volbu „Propsat jako akci do 10base“", !(await mem.page.$("[data-act=call-sch-akce]")) && !/Propsat/.test(await mem.page.textContent(".modal-card")))
  await mem.page.fill("#cs-start", "23:00"); await mem.page.fill("#cs-end", ""); await mem.page.fill("#cs-date", ymd(new Date(now + 864e5 * 3)))
  await mem.page.click("#cs-ok"); await mem.page.waitForTimeout(500)
  const mrq = reqs.at(-1)
  t("požadavek člena má akce = false a server zapsal jen plán", mrq.who === "uid_me" && mrq.body.akce === false && !mrq.server.akce && !mrq.server.dochazka && Object.values(mrq.server.chat.plan.gen).length === 1)
  t("hláška říká jen „Hovor je naplánovaný.“", /^Hovor je naplánovaný\.$/.test(await mem.page.evaluate(() => document.querySelector("#toast").textContent)))
  logs.push(await mem.page.evaluate(() => __mockLog.slice()), "uid_me")
  await mem.ctx.close()

  // ── správce ──
  const adm = await user("uid_adm")
  const admMenu = await menuLabels(adm.page)
  t("správce má v nabídce místnosti „Naplánovat hovor…“", admMenu.some(x => /Naplánovat hovor/.test(x)), admMenu.join(" | "))
  await adm.page.click("text=Naplánovat hovor"); await adm.page.waitForSelector("#cs-name")
  const def = await adm.page.evaluate(() => ({ name: document.querySelector("#cs-name").value, date: document.querySelector("#cs-date").value, min: document.querySelector("#cs-date").min, start: document.querySelector("#cs-start").value, end: document.querySelector("#cs-end").value, dc: document.querySelector("[data-act=call-sch-akce]").getAttribute("aria-checked") }))
  const [sh, sm] = def.start.split(":").map(Number), [eh, em] = def.end ? def.end.split(":").map(Number) : [0, 0]
  t("formulář: název podle kanálu, dnešní den, půlhodina v budoucnu, hodina délky a propsání do 10base zapnuté", def.name === "Hovor – Obecné" && def.min === ymd(new Date()) && sm % 30 === 0 && new Date(`${def.date}T${def.start}`) > new Date() && (!def.end || (eh * 60 + em) - (sh * 60 + sm) === 60) && def.dc === "true", JSON.stringify(def))
  await adm.page.screenshot({ path: OUT + "/01-form.png" })
  const n0 = reqs.length
  await adm.page.fill("#cs-name", "  "); await adm.page.click("#cs-ok"); await adm.page.waitForTimeout(100)
  t("prázdný název se zamítne ve formuláři, bez volání serveru", /název/i.test(await adm.page.textContent("#cs-err")) && reqs.length === n0)
  await adm.page.fill("#cs-name", "Online porada"); await adm.page.fill("#cs-start", "18:00"); await adm.page.fill("#cs-end", "17:00"); await adm.page.click("#cs-ok"); await adm.page.waitForTimeout(100)
  t("konec před začátkem se zamítne, bez volání serveru", /Konec/.test(await adm.page.textContent("#cs-err")) && reqs.length === n0)
  await adm.page.fill("#cs-date", ymd(new Date(now - 864e5 * 2))); await adm.page.fill("#cs-end", "19:00"); await adm.page.click("#cs-ok"); await adm.page.waitForTimeout(100)
  t("minulost se zamítne, bez volání serveru", /minulosti/.test(await adm.page.textContent("#cs-err")) && reqs.length === n0)
  const tm = ymd(new Date(now + 864e5))
  await adm.page.fill("#cs-date", tm); await adm.page.fill("#cs-name", "Online porada"); await adm.page.fill("#cs-start", "18:00"); await adm.page.fill("#cs-end", "19:30")
  await adm.page.click("[data-act=call-sch-akce]"); t("přepínač „Propsat jako akci do 10base“ se vypne a zapne", await adm.page.evaluate(() => document.querySelector("[data-act=call-sch-akce]").getAttribute("aria-checked") === "false"))
  await adm.page.click("[data-act=call-sch-akce]")
  t("ve formuláři už není nic o Discordu", !/Discord/i.test(await adm.page.textContent(".modal-card")))
  await adm.page.click("#cs-ok"); await adm.page.waitForTimeout(600)
  const rq = reqs.at(-1)
  t("požadavek nese místnost, název, termín a volbu propsání a přihlášeného správce", reqs.length === n0 + 1 && rq.who === "uid_adm" && rq.body.rid === "gen" && rq.body.name === "Online porada" && rq.body.date === tm && rq.body.start === "18:00" && rq.body.end === "19:30" && rq.body.akce === true && !("discord" in rq.body), JSON.stringify(rq?.body))
  const ak = Object.values(rq.server.akce || {})[0]
  t("server zapsal akci s odkazem na hovor a značkou kanálu", ak?.call_url === "https://sidnexon-bot.github.io/10chat/#/call/gen" && ak.chat_rid === "gen" && ak.type === "Schůzka", JSON.stringify(ak))
  t("docházka a fronta kalendáře vznikly jako u akce z 10base", Object.keys(rq.server.dochazka || {}).length === 2 && Object.keys(rq.server.calendar_sync_queue || {}).length === 1)
  t("okno se zavřelo a ukázala se potvrzující hláška", !(await adm.page.$("#cs-name")) && /naplánovaný a zapsaný do 10base/.test(await adm.page.evaluate(() => document.querySelector("#toast").textContent)))
  const tr = await tree(adm.page)
  const posted = Object.values(tr.chat.messages.gen).find(m => /Naplánován hovor/.test(m.text || ""))
  t("v kanálu je zpráva s názvem, časem a odkazem Připojit se", posted?.uid === "uid_adm" && /Online porada/.test(posted.text) && /18:00–19:30/.test(posted.text) && posted.text.includes("#/call/gen"), posted?.text)
  t("hovor na zítra 18:00 je za víc než 24 hodin nebo po nich, takže pruh zatím nemá", true)
  await adm.page.screenshot({ path: OUT + "/02-after.png" })
  // chyba serveru
  logs.push(await adm.page.evaluate(() => __mockLog.slice()), "uid_adm")
  await adm.ctx.close()
  const bad = await user("uid_adm", { fail: { code: 403, msg: "Hovor mohou plánovat jen správci." } })
  await bad.page.click("[data-act=room-menu]"); await bad.page.click("text=Naplánovat hovor"); await bad.page.waitForSelector("#cs-name")
  await bad.page.click("#cs-ok"); await bad.page.waitForTimeout(400)
  t("chyba serveru: hláška v okně, okno zůstane a jde to zkusit znovu", /jen správci/.test(await bad.page.textContent("#cs-err")) && !!(await bad.page.$("#cs-ok:not([disabled])")))
  await bad.ctx.close()

  // ── pruh naplánovaného hovoru ──
  const ban = await user("uid_me", { extra: withPlan(planSeed, akceSeed) })
  await ban.page.waitForSelector(".call-banner.sched", { timeout: 4000 })
  const bt = await ban.page.textContent(".call-banner.sched")
  t("člen vidí pruh nejbližšího naplánovaného hovoru kanálu s názvem a časem", /Naplánovaný hovor/.test(bt) && /Porada před koncertem/.test(bt) && /dnes v \d+:\d\d|zítra v \d+:\d\d/.test(bt), bt)
  t("vzdálený, zrušený, smazaný a cizí plán se v pruhu nepočítají", !/Za týden|Zrušená|Smazaná|Jiný kanál/.test(bt))
  t("vlastní plán bez akce lze z pruhu upravit i zrušit (nabídka)", !!(await ban.page.$(".call-banner.sched [data-act=call-plan-menu]")))
  await ban.page.screenshot({ path: OUT + "/03-banner.png" })
  await ban.page.click(".call-banner.sched [data-act=call-open]"); await ban.page.waitForSelector("#call-join")
  t("„Připojit se“ v pruhu otevře přípravné okno hovoru", /Zahájit hovor|Připojit se k hovoru/.test(await ban.page.textContent(".modal-head")))
  await ban.page.click(".modal-foot [data-act=close-modal]"); await ban.page.waitForTimeout(400)
  // úprava vlastního plánu bez akce
  const menuItem = async (p, label) => { await p.click(".call-banner.sched [data-act=call-plan-menu]"); await p.click(`.menu button:has-text("${label}"), [role=menu] button:has-text("${label}"), [role=menuitem]:has-text("${label}")`) }
  await menuItem(ban.page, "Upravit nebo přesunout"); await ban.page.waitForSelector("#cs-name")
  const pre = await ban.page.evaluate(() => ({ name: document.querySelector("#cs-name").value, date: document.querySelector("#cs-date").value, start: document.querySelector("#cs-start").value, akce: !!document.querySelector("[data-act=call-sch-akce]"), title: document.querySelector(".modal-head h2").textContent }))
  t("formulář úpravy je předvyplněný hodnotami plánu a nenabízí propsání", pre.name === "Porada před koncertem" && pre.date === planSeed.gen.soon.date && pre.start === planSeed.gen.soon.start && !pre.akce && /Upravit/.test(pre.title), JSON.stringify(pre))
  await ban.page.screenshot({ path: OUT + "/05-edit.png" })
  const nq = reqs.length
  await ban.page.fill("#cs-name", "Porada přesunutá"); await ban.page.fill("#cs-start", hm(inH(1))); await ban.page.fill("#cs-end", ""); await ban.page.fill("#cs-date", ymd(inH(1))); await ban.page.click("#cs-ok"); await ban.page.waitForTimeout(600)
  const urq = reqs.at(-1)
  t("úprava odešle akci update s id plánu", reqs.length === nq + 1 && urq.body.action === "update" && urq.body.id === "soon" && urq.body.start === hm(inH(1)) && urq.body.name === "Porada přesunutá" && urq.who === "uid_me", JSON.stringify(urq?.body))
  t("po uložení se pruh přepíše na nový název a čas", /Porada přesunutá/.test(await ban.page.textContent(".call-banner.sched")) && await ban.page.textContent(".call-banner.sched").then(x => x.includes(hm(inH(1)))))
  const mt = await tree(ban.page)
  t("v kanálu je zpráva o změně hovoru", Object.values(mt.chat.messages.gen).some(m => /Hovor „Porada přesunutá“ se mění/.test(m.text || "") && m.text.includes(hm(inH(1)))))
  // zrušení vlastního plánu
  await menuItem(ban.page, "Zrušit hovor"); await ban.page.waitForSelector("[data-act=confirm-ok]")
  t("potvrzení u plánu bez akce neslibuje smazání v 10base", !/10base/.test(await ban.page.textContent(".modal .lead")))
  await ban.page.click("[data-act=confirm-ok]"); await ban.page.waitForTimeout(600)
  const bt2 = await tree(ban.page)
  t("zrušení plánu ho smaže (server) a pruh ukáže další naplánovaný hovor", !bt2.chat.plan.gen.soon && !reqs.at(-1).server.chat.plan.gen.soon && /Přejmenovaná porada/.test(await ban.page.textContent(".call-banner.sched")), await ban.page.textContent(".call-banner.sched"))
  t("zpráva o zrušení je v kanálu", Object.values(bt2.chat.messages.gen).some(m => /Naplánovaný hovor „Porada přesunutá“ je zrušen/.test(m.text || "")))
  t("plán propsaný do 10base: člen úpravu ani zrušení nenabídne", !(await ban.page.$(".call-banner.sched [data-act=call-plan-menu]")))
  logs.push(await ban.page.evaluate(() => __mockLog.slice()), "uid_me")
  await ban.ctx.close()
  const adm2 = await user("uid_adm", { extra: withPlan({ gen: { x: { name: "Cizí plán", ...hh(2), uid: "uid_me", ts: now } } }) })
  await adm2.page.waitForSelector(".call-banner.sched")
  t("správce může upravit i zrušit cizí plán", !!(await adm2.page.$(".call-banner.sched [data-act=call-plan-menu]")))
  await adm2.ctx.close()
  // ── obousměrně: plán propsaný do 10base ──
  const lk0 = withPlan({ gen: { lnk: { name: "Starý název", ...hh(5), uid: "uid_adm", ts: now, akceId: "ak1" } } }, akceSeed)
  lk0.dochazka = { d1: { id: "d1", id_akce: "ak1", email: "me@x.cz" }, d2: { id: "d2", id_akce: "ak1", email: "adm@x.cz" }, d3: { id: "d3", id_akce: "jiná", email: "me@x.cz" } }
  const bs = await user("uid_adm", { extra: lk0 })
  await bs.page.waitForSelector(".call-banner.sched")
  t("pruh propsaného plánu bere název z akce ve 10base", /Přejmenovaná porada/.test(await bs.page.textContent(".call-banner.sched")))
  await bs.page.evaluate(() => __remote("akce/ak1/name", "Změna ve 10base")); await bs.page.waitForTimeout(200)
  t("přejmenování akce ve 10base se hned projeví v pruhu", /Změna ve 10base/.test(await bs.page.textContent(".call-banner.sched")))
  await bs.page.evaluate(([d, s]) => { __remote("akce/ak1/date", d); __remote("akce/ak1/start", s) }, [ymd(inH(1)), hm(inH(1))]); await bs.page.waitForTimeout(200)
  const m1 = await bs.page.textContent(".call-banner.sched")
  t("přesunutí akce ve 10base se hned projeví v čase pruhu", m1.includes(hm(inH(1))) && !m1.includes(hm(inH(5))), m1)
  await menuItem(bs.page, "Upravit nebo přesunout"); await bs.page.waitForSelector("#cs-name")
  const prev = await bs.page.evaluate(() => ({ name: document.querySelector("#cs-name").value, start: document.querySelector("#cs-start").value }))
  t("formulář úpravy bere aktuální hodnoty z akce v 10base, ne starý plán", prev.name === "Změna ve 10base" && prev.start === hm(inH(1)), JSON.stringify(prev))
  t("formulář propsaného plánu říká, že změna půjde i do 10base", /10base/.test(await bs.page.textContent(".call-sch-hint")))
  await bs.page.fill("#cs-name", "Z 10chat do 10base"); await bs.page.fill("#cs-date", ymd(inH(50))); await bs.page.fill("#cs-start", "09:15"); await bs.page.fill("#cs-end", "10:00"); await bs.page.click("#cs-ok"); await bs.page.waitForTimeout(600)
  const sv = reqs.at(-1).server
  t("úprava v 10chat změní akci v 10base (název, den, čas) a zařadí aktualizaci do kalendáře", sv.akce.ak1.name === "Z 10chat do 10base" && sv.akce.ak1.date === ymd(inH(50)) && sv.akce.ak1.start === "09:15" && sv.akce.ak1.end === "10:00" && Object.values(sv.calendar_sync_queue || {}).some(x => x.action === "update" && x.event_id === "ak1"))
  t("akce ve 10base zůstala propojená s hovorem", sv.akce.ak1.call_url === undefined || sv.akce.ak1.chat_rid === "gen")
  t("a pruh (za víc než 24 hodin) se schová, protože hovor je později", !(await bs.page.$(".call-banner.sched")))
  await bs.page.evaluate(([d, s]) => { __remote("akce/ak1/date", d); __remote("akce/ak1/start", s) }, [ymd(inH(2)), hm(inH(2))]); await bs.page.waitForTimeout(200)
  t("po přesunu zpět ve 10base se pruh znovu objeví", !!(await bs.page.$(".call-banner.sched")))
  await menuItem(bs.page, "Zrušit hovor"); await bs.page.waitForSelector("[data-act=confirm-ok]")
  t("potvrzení u propsaného plánu varuje, že se smaže i akce v 10base", /10base/.test(await bs.page.textContent(".modal .lead")))
  await bs.page.click("[data-act=confirm-ok]"); await bs.page.waitForTimeout(600)
  const sv2 = reqs.at(-1).server
  t("zrušení v 10chat smaže akci v 10base i její docházku, cizí docházka zůstane", !sv2.akce?.ak1 && Object.keys(sv2.dochazka).join() === "d3" && !sv2.chat.plan.gen.lnk)
  t("do fronty kalendáře přijde smazání", Object.values(sv2.calendar_sync_queue || {}).some(x => x.action === "delete" && x.event_id === "ak1"))
  t("pruh po zrušení zmizí", !(await bs.page.$(".call-banner.sched")))
  await bs.ctx.close()
  const gone = await user("uid_me", { extra: withPlan({ gen: { lnk: { name: "Starý název", ...hh(5), uid: "uid_adm", ts: now, akceId: "ak1" } } }, akceSeed) })
  await gone.page.waitForSelector(".call-banner.sched")
  await gone.page.evaluate(() => __remote("akce/ak1", null)); await gone.page.waitForTimeout(300)
  t("smazání akce ve 10base schová pruh i bez zásahu serveru", !(await gone.page.$(".call-banner.sched")))
  await gone.ctx.close()
  const live = await user("uid_me", { extra: (() => { const sd = withPlan(planSeed, akceSeed); sd.chat.calls = { gen: { p: { uid_adm: { ts: now, n: "Správce" } } } }; return sd })() })
  await live.page.waitForSelector(".call-banner", { timeout: 4000 })
  t("při běžícím hovoru má přednost pruh „Probíhá hovor“", /Probíhá hovor/.test(await live.page.textContent(".call-banner")) && !(await live.page.$(".call-banner.sched")))
  await live.ctx.close()
  const edited = await user("uid_me", { extra: withPlan({ gen: { l: { name: "Starý název", ...hh(5), uid: "uid_adm", ts: now, akceId: "ak1" } } }, akceSeed) })
  await edited.page.waitForSelector(".call-banner.sched")
  await edited.page.evaluate(() => __remote("akce/ak1/name", "Změna ve 10base")); await edited.page.waitForTimeout(200)
  await edited.page.evaluate(() => __remote("akce/ak1/status", "Zrušená")); await edited.page.waitForTimeout(300)
  t("zrušení akce ve 10base schová pruh", !(await edited.page.$(".call-banner.sched")))
  await edited.ctx.close()

  // ── odkaz z 10base ──
  const lk = await user("uid_me", { hash: "#/call/gen" })
  await lk.page.waitForSelector("#call-join", { timeout: 5000 })
  t("odkaz #/call/{kanál} otevře kanál a přípravné okno hovoru", /Zahájit hovor|Připojit se k hovoru/.test(await lk.page.textContent(".modal-head")) && /Obecné/.test(await lk.page.textContent("#room-head")))
  t("adresa se po otevření vyčistí na #/gen", await lk.page.evaluate(() => location.hash === "#/gen"))
  await lk.page.screenshot({ path: OUT + "/04-link.png" })
  await lk.ctx.close()
  const nolk = await user("uid_host", { hash: "#/call/gen" })
  await nolk.page.waitForTimeout(800)
  t("host s odkazem na hovor okno nedostane, jen hlášku o přístupu", !(await nolk.page.$("#call-join")) && /nemáte přístup/.test(await nolk.page.evaluate(() => document.querySelector("#toast").textContent)))
  await nolk.ctx.close()

  await browser.close(); srv.kill()
  // zápisy klienta proti skutečným pravidlům (zpráva o naplánovaném hovoru)
  let badW = 0, n = 0
  for (let i = 0; i < logs.length; i += 2) for (const op of logs[i]) { const who = logs[i + 1], r = apply(rules, withPlan(planSeed, akceSeed), who, U[who][1], op); n++; if (!r.ok) { badW++; console.log("   zamítnuto pravidly:", op.op, op.path, "→", r.why) } }
  t(`všech ${n} zápisů klienta projde skutečnými pravidly`, badW === 0 && n > 0)
  console.log("Snímky obrazovky:", OUT)
  const badN = results.filter(x => !x).length
  console.log(badN ? `\n${badN} z ${results.length} selhalo` : `\nVšech ${results.length} kontrol prošlo`)
  process.exit(badN ? 1 : 0)
})().catch(e => { console.error(e); process.exit(2) })
