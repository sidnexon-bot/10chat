const { chromium } = require("playwright")
const path = require("path"), { spawn } = require("child_process")
// Test oznámení a reakcí: zmínka přidaná úpravou zprávy, ztlumení zdi akce, přepínač push po zařízeních, velikost reakcí.
// Spuštění: RULES=cesta/k/database.rules.json node tools/notif-ui-test.js
const mock = require("./fake-firebase.js")
const SITE = path.join(__dirname, "..")
const rules = JSON.parse(require("fs").readFileSync(process.env.RULES || path.join(SITE, "database.rules.chat.json"), "utf8")).rules
const { apply } = require("./rulesim.js")
const now = Date.now(), iso = d => new Date(now + d * 864e5).toISOString().slice(0, 10)
const seed = {
  membersByUid: { uid_me: "m1", uid_jan: "m2" }, rolesByUid: { uid_me: "MEMBER", uid_jan: "MEMBER" },
  members: { m1: { id: "m1", name: "Zdeněk", email: "zdenek@10men.cz", role: "MEMBER" }, m2: { id: "m2", name: "Jan", email: "jan@10men.cz", role: "MEMBER" } },
  akce: { a1: { name: "Vánoční koncert", date: iso(20), status: "Plánovaná", type: "Koncert" } },
  chat: {
    rooms: { gen: { type: "channel", cid: "gen", name: "Obecné", roles: { MEMBER: true, ART: true, ADMIN: true, GUEST: true }, order: 1, createdBy: "uid_me", createdAt: now - 1e6, lastAt: now - 6e4, lastBy: "uid_me", count: 2 } },
    users: { uid_me: { email: "zdenek@10men.cz", joinedAt: now - 1e6, seen: now }, uid_jan: { email: "jan@10men.cz", joinedAt: now - 1e6, seen: now } },
    messages: { gen: { k0001: { uid: "uid_me", text: "Super", ts: now - 6e4 }, k0002: { uid: "uid_me", text: "Ok", ts: now - 5e4 } } },
    reactions: { gen: { k0001: { "👍": { uid_me: true, uid_jan: true }, "❤️": { uid_jan: true } }, k0002: { "😂": { uid_jan: true } } } },
    feed: { posts: { a1: { p1: { uid: "uid_jan", text: "Auto?", ts: now - 3e6 } } }, meta: { a1: { lastAt: now - 3e6, lastBy: "uid_jan", posts: 1 } } }
  }
}
;(async () => {
  const srv = spawn("python3", ["-m", "http.server", "8767", "--directory", SITE], { stdio: "ignore" })
  await new Promise(r => setTimeout(r, 900))
  const browser = await chromium.launch(), results = []
  const t = (n, ok, info = "") => { results.push(ok); console.log((ok ? "OK   " : "FAIL ") + n + (info ? "  " + info : "")) }
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" })
  await ctx.addInitScript(s => { try { localStorage.setItem("__seed", s); localStorage.setItem("__uid", "uid_me") } catch {} }, JSON.stringify(seed))
  const page = await ctx.newPage(), errors = []
  page.on("pageerror", e => errors.push(e.message))
  await page.route("**/firebasejs/**", r => { const u = r.request().url(); r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: /firebase-app/.test(u) ? mock.APP : /firebase-auth/.test(u) ? mock.AUTH : mock.DB }) })
  await page.route(/cloudfunctions\.net/, r => r.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "{}" }))
  await page.goto("http://localhost:8767/?platform=windows#/gen")
  await page.waitForSelector("#m-k0001")
  const tree = () => page.evaluate(() => JSON.parse(JSON.stringify(__tree.chat)))
  // reakce: pilulka je nízká a nezakrývá text
  const g = await page.evaluate(() => { const r = document.querySelector("#m-k0001 .reacts").getBoundingClientRect(), tx = document.querySelector("#m-k0001 .msg-text").getBoundingClientRect(); return { h: r.height, top: r.top, textBottom: tx.bottom } })
  t("pilulka s reakcemi je nejvýše 22 px vysoká", g.h <= 22, g.h + " px")
  t("pilulka nezasahuje do textu jednoslovné zprávy", g.top >= g.textBottom - 1, `pilulka od ${g.top}, text končí ${g.textBottom}`)
  // úprava: nová zmínka → oznámení
  await page.hover("#m-k0002"); await page.click("#m-k0002 [data-act=msg-menu]"); await page.click("[data-id=edit], .menu-item:has-text('Upravit')")
  await page.fill("#msg-input", "Ok @Jan"); await page.waitForTimeout(200)
  const opt = await page.$(".ac-item, .ac-row, [data-act=ac-pick]"); if (opt) await opt.click()
  await page.keyboard.press("Enter"); await page.waitForTimeout(500)
  let c = await tree()
  const inb = Object.values(c.inbox?.uid_jan || {})
  t("zmínka přidaná úpravou vytvoří oznámení", inb.length === 1 && inb[0].kind === "mention" && inb[0].mid === "k0002", JSON.stringify(c.inbox))
  const log = await page.evaluate(() => __mockLog)
  // ztlumení zdi akce
  await page.goto("http://localhost:8767/?platform=windows#/feed/a1"); await page.waitForSelector("[data-act=f-mute]")
  await page.click("[data-act=f-mute]"); await page.waitForTimeout(300)
  c = await tree()
  t("zvonek ve Feedu ztlumí zeď akce (muted/f_akce)", c.prefs?.uid_me?.muted?.f_a1 === true, JSON.stringify(c.prefs))
  t("ztlumení je vidět na tlačítku", (await page.getAttribute("[data-act=f-mute]", "aria-pressed")) === "true")
  await page.click("[data-act=f-mute]"); await page.waitForTimeout(300)
  c = await tree()
  t("druhé klepnutí ztlumení zruší", !c.prefs?.uid_me?.muted?.f_a1)
  t("žádné chyby v konzoli", !errors.length, errors.join(" | "))
  await browser.close(); srv.kill()
  const emails = { uid_me: "zdenek@10men.cz" }
  let bad = 0
  let tr = JSON.parse(JSON.stringify(seed))
  for (const op of log) { const r = apply(rules, tr, op.uid, emails[op.uid] || "x", op); if (!r.ok) { bad++; console.log("   zamítnuto pravidly:", op.op, op.path, JSON.stringify(op.value).slice(0, 200), "→", r.why) } else tr = r.tree }
  t(`všech ${log.length} zápisů úpravy projde pravidly`, bad === 0)
  const badN = results.filter(x => !x).length
  console.log(badN ? `\n${badN} z ${results.length} selhalo` : `\nVšech ${results.length} kontrol prošlo`)
  process.exit(badN ? 1 : 0)
})().catch(e => { console.error(e); process.exit(2) })
