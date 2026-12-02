const { webkit } = require("playwright")
const fs = require("fs"), path = require("path"), os = require("os"), { spawn } = require("child_process")
// Test přepočtu okna na iPhonu v aplikaci na ploše (zkrácené okno po klávesnici). Spuštění: node tools/viewport-kick-test.js
// Skutečné chování iOS se odtud nedá vyvolat; test ověřuje logiku (rozpoznání zkráceného okna, pokusy o přepočet, obnovu meta viewport,
// ticho při psaní a ve správném okně) v WebKitu, s napodobenou aplikací na ploše (navigator.standalone, screen.height, bezpečné oblasti).
const mock = require("./fake-firebase.js")
const now = Date.now()
const U = { uid_me: ["Zdeněk Včelařík", "me@x.cz", "ADMIN"] }
const seed = {
  membersByUid: { uid_me: "m0" }, rolesByUid: { uid_me: "ADMIN" },
  members: { m0: { id: "m0", name: U.uid_me[0], email: U.uid_me[1], role: "ADMIN" } },
  chat: {
    rooms: { gen: { type: "channel", cid: "gen", name: "Obecné", roles: { ADMIN: true }, order: 1, createdBy: "uid_me", createdAt: now - 1e6, lastAt: now - 6e4, lastBy: "uid_me", count: 1 } },
    users: { uid_me: { email: U.uid_me[1], joinedAt: now - 1e6, seen: now } },
    messages: { gen: { k1: { uid: "uid_me", text: "Ahoj", ts: now - 6e4 } } }
  }
}
;(async () => {
  const srv = spawn("python3", ["-m", "http.server", "8774", "--directory", path.join(__dirname, "..")], { stdio: "ignore" })
  await new Promise(r => setTimeout(r, 900))
  const browser = await webkit.launch()
  const results = []
  const t = (n, ok, info = "") => { results.push(ok); console.log((ok ? "OK   " : "FAIL ") + n + (info ? "  " + info : "")) }
  async function open(standalone, h) {
    const ctx = await browser.newContext({ viewport: { width: 393, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: "block" })
    await ctx.addInitScript(([s, u, sa]) => {
      localStorage.setItem("__seed", s); localStorage.setItem("__uid", u)
      if (sa) {
        Object.defineProperty(navigator, "standalone", { value: true })
        Object.defineProperty(Screen.prototype, "height", { get: () => 852 })
        const gcs = window.getComputedStyle.bind(window)
        window.getComputedStyle = (el, ps) => el && el.id === "safe-probe" ? { paddingTop: "59px", paddingBottom: "34px" } : gcs(el, ps)   // bezpečné oblasti iPhonu 15 Pro
      }
      window.__metaLog = []
      new MutationObserver(ms => { for (const x of ms) if (x.target.name === "viewport") window.__metaLog.push(x.target.getAttribute("content")) }).observe(document, { subtree: true, attributes: true, attributeFilter: ["content"] })
    }, [JSON.stringify(seed), "uid_me", standalone])
    const page = await ctx.newPage(), errors = []
    page.on("pageerror", e => errors.push(e.message))
    await page.route("**/firebasejs/**", r => { const u = r.request().url(); r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: /firebase-app/.test(u) ? mock.APP : /firebase-auth/.test(u) ? mock.AUTH : mock.DB }) })
    await page.route(/cloudfunctions\.net|fn\.test/, r => r.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "{}" }))
    await page.goto("http://localhost:8774/?platform=ios#/")
    await page.waitForSelector("#app:not(.hidden) #panel-rooms .room", { timeout: 8000 })
    return { ctx, page, errors }
  }
  const st = p => p.evaluate(() => ({ short: document.documentElement.classList.contains("vp-short"), kick: window.__kick || 0, meta: document.querySelector('meta[name="viewport"]').getAttribute("content"), log: window.__metaLog.slice(), ih: innerHeight }))
  const ORIG = "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover"

  // 1) zkrácené okno (793 místo 852): rozpozná se, zkusí se čtyři přepočty, meta viewport se vždy vrátí
  let { ctx, page: p, errors } = await open(true, 793)
  await p.waitForTimeout(2600)
  let s = await st(p)
  t("zkrácené okno: rozpoznáno (vp-short)", s.short, JSON.stringify({ ih: s.ih }))
  t("zkrácené okno: provedeny čtyři pokusy o přepočet a ne víc", s.kick === 4, "kick " + s.kick)
  t("zkrácené okno: meta viewport je po pokusech původní", s.meta === ORIG, s.meta)
  t("zkrácené okno: každý pokus přepne viewport-fit a změní měřítko, mezi pokusy je původní hodnota", s.log.length >= 8 && s.log.every((x, i) => i % 2 ? x === ORIG : /viewport-fit=auto/.test(x) && /minimum-scale/.test(x)), "záznamů " + s.log.length)
  // 2) psaní: při zaměřeném poli se nic nemění
  await p.click("#panel-rooms .room:not(.feed-row) >> nth=0"); await p.waitForSelector("#msg-input"); await p.waitForTimeout(400)
  const geo = await p.evaluate(() => { const a = getComputedStyle(document.querySelector(".app")), c = document.querySelector("#composer").getBoundingClientRect(); return { pos: a.position, gap: Math.round(innerHeight - c.bottom) } })
  t("chat v konverzaci je absolutní vrstva a pole pro zprávu leží u dolního okraje okna", geo.pos === "absolute" && geo.gap >= 0 && geo.gap <= 12, JSON.stringify(geo))
  await p.focus("#msg-input")
  const before = (await st(p)).log.length
  await p.evaluate(() => dispatchEvent(new Event("pageshow"))); await p.waitForTimeout(900)
  t("při psaní (pole má fokus) se meta viewport nemění", (await st(p)).log.length === before)
  // 3) po odchodu z pole se pokusy znovu spustí (počítadlo se vynuluje)
  await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(2600)
  s = await st(p)
  t("po odchodu z pole se okno znovu zkusí přepočítat (4 nové pokusy)", s.log.length === before + 8 && s.kick === 4, `log ${s.log.length - before}`)
  t("po pokusech je meta viewport zase původní", s.meta === ORIG)
  // 4) okno se opraví (852): vp-short zmizí, žádné další pokusy
  await p.setViewportSize({ width: 393, height: 852 }); await p.waitForTimeout(500)
  const b2 = (await st(p)).log.length
  await p.evaluate(() => dispatchEvent(new Event("pageshow"))); await p.waitForTimeout(1200)
  s = await st(p)
  t("opravené okno: vp-short zmizí", !s.short)
  t("opravené okno: žádné další zásahy do meta viewport", s.log.length === b2 && s.meta === ORIG)
  t("bez chyb v konzoli", !errors.length, errors.join(" | "))
  await ctx.close()

  // 5) správné okno od začátku (852) a běžný prohlížeč (ne aplikace na ploše): nikdy se nic nemění
  for (const [label, sa, h] of [["správné okno 852", true, 852], ["běžný Safari (ne aplikace na ploše)", false, 793]]) {
    const o = await open(sa, h); await o.page.waitForTimeout(2600)
    s = await st(o.page)
    t(`${label}: bez vp-short, bez pokusů, meta beze změny`, !s.short && s.kick === 0 && s.log.length === 0 && s.meta === ORIG, JSON.stringify({ short: s.short, kick: s.kick, n: s.log.length }))
    await o.ctx.close()
  }
  // 6) vypnutý přepočet (Nastavení, Ladění): zkrácené okno se rozpozná, ale do meta viewport se nesahá; diagnostika ukáže, kdy se okno zkrátilo
  {
    const o = await open(true, 793); await o.page.evaluate(() => localStorage.setItem("10chat_nokick", "1")); await o.page.reload(); await o.page.waitForSelector("#panel-rooms .room"); await o.page.waitForTimeout(2200)
    s = await st(o.page); const T = await o.page.evaluate(() => window.__shortT)
    t("přepočet vypnutý: okno rozpoznáno, žádný zásah do meta viewport", s.short && s.kick === 0 && s.log.length === 0, JSON.stringify(s.log.length))
    t("měření: zaznamenán okamžik zkrácení okna", typeof T?.on === "number" && T.off == null, JSON.stringify(T))
    await o.ctx.close()
  }
  await browser.close(); srv.kill()
  const bad = results.filter(x => !x).length
  console.log(`\n${results.length - bad}/${results.length} v pořádku`); process.exit(bad ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
