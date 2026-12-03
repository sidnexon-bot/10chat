const { chromium } = require("playwright")
const fs = require("fs"), path = require("path"), os = require("os"), { spawn } = require("child_process")
// Test hlavičky stránek na telefonu (Apple i Android) a nabídky profilu; na počítači se nic nemění. Spuštění: node tools/mobile-head-test.js
const mock = require("./fake-firebase.js")
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "10chat-mh-"))
const now = Date.now()
const U = { uid_me: ["Zdeněk Včelařík", "me@x.cz", "ADMIN"], uid_jan: ["Jan Novák", "jan@x.cz", "MEMBER"] }
const seed = {
  membersByUid: Object.fromEntries(Object.keys(U).map((u, i) => [u, "m" + i])), rolesByUid: Object.fromEntries(Object.entries(U).map(([u, v]) => [u, v[2]])),
  members: Object.fromEntries(Object.entries(U).map(([u, v], i) => ["m" + i, { id: "m" + i, name: v[0], email: v[1], role: v[2] }])),
  akce: { a1: { id: "a1", name: "Koncert Vánoce", date: "2026-12-20", start: "18:00", type: "Koncert", status: "Plánovaná" } },
  chat: {
    rooms: { gen: { type: "channel", cid: "gen", name: "Obecné", roles: { MEMBER: "w", ADMIN: true }, order: 1, createdBy: "uid_me", createdAt: now - 1e6, lastAt: now - 6e4, lastBy: "uid_jan", count: 1 } },
    users: Object.fromEntries(Object.entries(U).map(([u, v]) => [u, { email: v[1], joinedAt: now - 1e6, seen: now }])),
    messages: { gen: { k1: { uid: "uid_jan", text: "Ahoj", ts: now - 6e4 } } }
  }
}
;(async () => {
  const srv = spawn("python3", ["-m", "http.server", "8773", "--directory", path.join(__dirname, "..")], { stdio: "ignore" })
  await new Promise(r => setTimeout(r, 900))
  const browser = await chromium.launch()
  const results = []
  const t = (n, ok, info = "") => { results.push(ok); console.log((ok ? "OK   " : "FAIL ") + n + (info ? "  " + info : "")) }
  async function open(plat, vp, mobile) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: mobile, isMobile: mobile, serviceWorkers: "block" })
    await ctx.addInitScript(([s, u]) => { localStorage.setItem("__seed", s); localStorage.setItem("__uid", u) }, [JSON.stringify(seed), "uid_me"])
    const page = await ctx.newPage(), errors = []
    page.on("pageerror", e => errors.push(e.message))
    await page.route("**/firebasejs/**", r => { const u = r.request().url(); r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: /firebase-app/.test(u) ? mock.APP : /firebase-auth/.test(u) ? mock.AUTH : mock.DB }) })
    await page.route(/cloudfunctions\.net|fn\.test/, r => r.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "{}" }))
    await page.goto(`http://localhost:8773/?platform=${plat}#/`)
    await page.waitForSelector("#app:not(.hidden) #panel-rooms .room", { timeout: 8000 }); await page.waitForTimeout(500)
    return { ctx, page, errors }
  }
  const head = p => p.evaluate(() => {
    const vis = [...document.querySelectorAll(".m-head")].filter(e => e.offsetParent !== null)
    const h = vis[0]; if (!h) return null
    const c = s => { const e = h.querySelector(s); if (!e) return null; const k = getComputedStyle(e), r = e.getBoundingClientRect(); return { fs: k.fontSize, fw: k.fontWeight, col: k.color, bg: k.backgroundColor, w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y), br: k.borderRadius, txt: e.textContent.trim() } }
    return { n: vis.length, title: c("h1"), sub: c(".m-sub"), chat: c(".m-sub span"), profile: c(".m-profile"), search: !!h.querySelector("[data-act=quick]"), accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() }
  })
  for (const plat of ["ios", "android"]) {
    const { ctx, page: p, errors } = await open(plat, { width: 390, height: 844 }, true)
    const A = plat === "ios" ? "Apple" : "Android"
    let h = await head(p)
    t(`${A}: Kanály mají nadpis „Kanály“, pod ním „10chat“ (ne jen velké logo)`, h?.title.txt === "Kanály" && h.sub.txt === "10chat" && h.n === 1, JSON.stringify(h?.title))
    t(`${A}: nadpis 22 px, ${plat === "ios" ? "tučný 700" : "běžný 400"}, podtitul 13 px / 600 (jako v 10base)`, h.title.fs === "22px" && h.title.fw === (plat === "ios" ? "700" : "400") && h.sub.fs === "13px" && h.sub.fw === "600", `${h.title.fs}/${h.title.fw} ${h.sub.fs}/${h.sub.fw}`)
    t(`${A}: „chat“ v podtitulu má barvu akcentu`, !!h.chat && h.chat.col !== h.sub.col)
    t(`${A}: profil je kruh 40 px s iniciálami v akcentu vpravo nahoře`, h.profile.w === 40 && h.profile.h === 40 && h.profile.br === "50%" && h.profile.txt === "ZV" && h.profile.x + h.profile.w === 390 - 16 && h.profile.y >= 24 && h.profile.y <= 36, JSON.stringify(h.profile))
    t(`${A}: na Kanálech je vedle profilu hledání`, h.search)
    t(`${A}: spodní lišta má čtyři záložky a žádné Nastavení`, await p.evaluate(() => { const b = [...document.querySelectorAll("#tabbar > button")]; return b.length === 4 && !b.some(x => /Nastavení/.test(x.textContent)) }))
    t(`${A}: staré logo a řádek s ikonami nejsou vidět`, await p.evaluate(() => !document.querySelector(".side-head").offsetParent && ![...document.querySelectorAll(".side-head .logo, .side-head .icon-btn")].some(e => e.offsetParent)))
    await p.screenshot({ path: `${OUT}/${plat}-rooms.png` })
    for (const [tab, title, sel] of [["feed", "Feed", ".feed-list-head"], ["inbox", "Oznámení", ""], ["members", "Členové", ""]]) {
      await p.click(`#tabbar [data-tab=${tab}]`); await p.waitForTimeout(400)
      h = await head(p)
      t(`${A}: stránka „${title}“ má nadpis „${title}“, podtitul 10chat a profil, bez hledání`, h?.title.txt === title && h.sub.txt === "10chat" && h.profile.txt === "ZV" && !h.search && h.n === 1, JSON.stringify(h?.title))
      t(`${A}: stránka „${title}“ nemá druhý, původní nadpis`, await p.evaluate(() => ![...document.querySelectorAll(".panel-head h2, .feed-list-head h2")].some(e => e.offsetParent !== null)))
      await p.screenshot({ path: `${OUT}/${plat}-${tab}.png` })
    }
    await p.click("#tabbar [data-tab=rooms]"); await p.waitForTimeout(300)
    await p.click(".m-profile:visible"); await p.waitForSelector(".pop.profile"); await p.waitForTimeout(500)
    const pm = await p.evaluate(() => { const e = document.querySelector(".pop.profile"), r = e.getBoundingClientRect(), b = document.querySelector(".m-profile:not([hidden])"); return { txt: e.textContent.replace(/\s+/g, " "), items: [...e.querySelectorAll(".pm-item")].map(x => x.textContent.trim()), right: Math.round(r.right), left: Math.round(r.left), top: Math.round(r.top), exp: [...document.querySelectorAll(".m-profile")].some(x => x.getAttribute("aria-expanded") === "true"), itemH: Math.round(e.querySelector(".pm-item").getBoundingClientRect().height), itemX: Math.round(e.querySelector(".pm-item").getBoundingClientRect().x), popX: Math.round(r.x) } })
    t(`${A}: profil otevře nabídku se jménem, e-mailem a rolí`, /Zdeněk Včelařík/.test(pm.txt) && /me@x\.cz/.test(pm.txt) && /Správce/.test(pm.txt), pm.txt)
    t(`${A}: v nabídce je Nastavení a Odhlásit se, položky vlevo a vysoké 46 px`, pm.items.join() === "Nastavení,Odhlásit se" && pm.itemH === 46 && pm.itemX - pm.popX <= 10, JSON.stringify(pm))
    t(`${A}: nabídka je pod tlačítkem, zarovnaná vpravo a vejde se na obrazovku`, pm.right <= 390 && pm.left >= 0 && pm.top > 60 && pm.exp)
    await p.screenshot({ path: `${OUT}/${plat}-menu.png` })
    await p.click(".pop-bg", { position: { x: 20, y: 600 } }); await p.waitForTimeout(200)
    t(`${A}: klepnutí mimo nabídku zavře a vrátí aria-expanded`, !(await p.$(".pop.profile")) && await p.evaluate(() => ![...document.querySelectorAll(".m-profile")].some(x => x.getAttribute("aria-expanded") === "true")))
    await p.click(".m-profile:visible"); await p.waitForSelector(".pop.profile"); await p.click('.pop.profile [data-do=settings]'); await p.waitForSelector(".settings .st-title", { timeout: 3000 })
    t(`${A}: Nastavení z nabídky otevře stránku nastavení a nabídka se zavře`, /Nastavení/.test(await p.textContent(".settings .st-title")) && (await p.evaluate(() => location.hash)) === "#/settings" && !(await p.$(".pop.profile")))
    t(`${A}: bez chyb v konzoli`, !errors.length, errors.join(" | "))
    await ctx.close()
  }
  // tmavý režim a počítač
  const dk = await open("ios", { width: 390, height: 844 }, true)
  await dk.page.evaluate(() => document.documentElement.classList.add("dark")); await dk.page.waitForTimeout(200)
  await dk.page.screenshot({ path: `${OUT}/ios-dark-rooms.png` })
  t("tmavý režim: profil a nadpis mají čitelné barvy", await dk.page.evaluate(() => { const c = e => getComputedStyle(document.querySelector(e)).color, bg = getComputedStyle(document.querySelector(".m-profile")).backgroundColor; return c(".m-title h1") !== bg && /\d/.test(bg) }))
  await dk.ctx.close()
  const dsk = await open("ios", { width: 1100, height: 760 }, false)
  t("počítač: hlavička telefonu se nezobrazí, zůstává logo, hledání a dole profil s nastavením", await dsk.page.evaluate(() => ![...document.querySelectorAll(".m-head")].some(e => e.offsetParent !== null) && !!document.querySelector(".side-head .logo").offsetParent && !!document.querySelector(".side-head [data-act=quick]").offsetParent && !!document.querySelector(".side-me[data-act=settings]").offsetParent))
  t("počítač: Nastavení je dál v postranním panelu (tlačítko se jménem) a nic nepřibylo", await dsk.page.evaluate(() => !!document.querySelector("#side-me").offsetParent))
  await dsk.page.screenshot({ path: `${OUT}/desktop.png` })
  await dsk.ctx.close()
  await browser.close(); srv.kill()
  console.log("Snímky obrazovky:", OUT)
  const bad = results.filter(x => !x).length
  console.log(bad ? `\n${bad} z ${results.length} selhalo` : `\nVšech ${results.length} kontrol prošlo`)
  process.exit(bad ? 1 : 0)
})().catch(e => { console.error(e); process.exit(2) })
