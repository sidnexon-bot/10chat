const { webkit } = require("playwright")
const fs = require("fs"), path = require("path"), os = require("os"), { spawn } = require("child_process")
// Test stránky Nastavení (rozcestník, podstránky, počítač, profilová fotka místo iniciál). Spuštění: node tools/settings-ui-test.js
const mock = require("./fake-firebase.js")
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "10chat-settings-"))
const now = Date.now()
// 1×1 průhledný PNG jako „fotka“ (data URL), aby test nepotřeboval síť
const PHOTO = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#e0662f"/><circle cx="32" cy="26" r="12" fill="#fff"/></svg>')
const U = { uid_me: ["Zdeněk Včelařík", "me@x.cz", "ADMIN"], uid_jan: ["Jan Novák", "jan@x.cz", "MEMBER"] }
const key = e => e.replace(/\./g, "_").replace(/@/g, "_")
const seed = {
  membersByUid: { uid_me: "m0", uid_jan: "m1" }, rolesByUid: { uid_me: "ADMIN", uid_jan: "MEMBER" },
  members: Object.fromEntries(Object.entries(U).map(([u, v], i) => ["m" + i, { id: "m" + i, name: v[0], email: v[1], role: v[2], voice: i ? "1. tenor" : "2. bas" }])),
  memberPhotos: { [key("me@x.cz")]: PHOTO },
  chat: {
    rooms: { gen: { type: "channel", cid: "gen", name: "Obecné", roles: { MEMBER: "w", ADMIN: true }, order: 1, createdBy: "uid_me", createdAt: now - 1e6, lastAt: now - 6e4, lastBy: "uid_jan", count: 1 } },
    users: Object.fromEntries(Object.entries(U).map(([u, v]) => [u, { email: v[1], joinedAt: now - 1e6, seen: now }])),
    messages: { gen: { k1: { uid: "uid_jan", text: "Ahoj", ts: now - 6e4 } } }
  }
}
;(async () => {
  const srv = spawn("python3", ["-m", "http.server", "8776", "--directory", path.join(__dirname, "..")], { stdio: "ignore" })
  await new Promise(r => setTimeout(r, 900))
  const browser = await webkit.launch()
  const results = []
  const t = (n, ok, info = "") => { results.push(ok); console.log((ok ? "OK   " : "FAIL ") + n + (info ? "  " + info : "")) }
  async function open(plat, vp, uid = "uid_me", dark = false) {
    const mobile = vp.width < 600
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: mobile, isMobile: mobile, serviceWorkers: "block", colorScheme: dark ? "dark" : "light" })
    await ctx.addInitScript(([s, u]) => { localStorage.setItem("__seed", s); localStorage.setItem("__uid", u) }, [JSON.stringify(seed), uid])
    const page = await ctx.newPage(), errors = []
    page.on("pageerror", e => errors.push(e.message))
    await page.route("**/firebasejs/**", r => { const u = r.request().url(); r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: /firebase-app/.test(u) ? mock.APP : /firebase-auth/.test(u) ? mock.AUTH : mock.DB }) })
    await page.route(/cloudfunctions\.net|fn\.test/, r => r.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "{}" }))
    await page.goto(`http://localhost:8776/?platform=${plat}#/`)
    await page.waitForSelector("#app:not(.hidden) #panel-rooms .room", { timeout: 8000 }); await page.waitForTimeout(1100)
    return { ctx, page, errors }
  }
  const hash = p => p.evaluate(() => location.hash)

  for (const [plat, dark] of [["ios", false], ["ios", true], ["android", false]]) {
    const L = plat + (dark ? " tmavý" : "")
    const { ctx, page: p, errors } = await open(plat, { width: 393, height: 852 }, "uid_me", dark)
    // profilové kolečko v záhlaví: fotka místo iniciál
    t(`${L}: kolečko profilu v záhlaví má fotku, ne iniciály`, await p.evaluate(() => { const b = document.querySelector(".m-profile"); const i = b.querySelector("img"); return !!i && i.getAttribute("src").startsWith("data:") && b.textContent.trim() === "" }))
    await p.click(".m-profile:visible"); await p.waitForSelector(".pop.profile"); await p.click(".pop.profile [data-do=settings]"); await p.waitForSelector(".st-wrap")
    await p.waitForTimeout(500)
    t(`${L}: Nastavení je stránka (adresa #/settings), ne okno`, (await hash(p)) === "#/settings" && !(await p.$(".modal.in")) && (await p.evaluate(() => document.querySelector("#app").dataset.view)) === "settings")
    const hub = await p.evaluate(() => ({
      title: document.querySelector(".st-title")?.textContent, sec: [...document.querySelectorAll("h3.st-sec")].map(e => e.textContent),
      rows: [...document.querySelectorAll(".st-nav .st-nl")].map(e => e.firstChild.textContent.trim()),
      prof: { name: document.querySelector(".st-prof .st-nl b")?.textContent, sub: document.querySelector(".st-prof .st-nsub")?.textContent, img: !!document.querySelector(".st-prof .av img"), ini: document.querySelector(".st-prof .av b")?.textContent, w: Math.round(document.querySelector(".st-prof .av")?.getBoundingClientRect().width) },
      icons: document.querySelectorAll(".st-nic").length, tabbar: getComputedStyle(document.querySelector("#tabbar")).display, ver: document.querySelector(".st-static .st-nl")?.textContent
    }))
    t(`${L}: rozcestník: nadpis, profil se jménem, rolí a hlasem, fotka v kolečku`, hub.title === "Nastavení" && hub.prof.name === "Zdeněk Včelařík" && /Správce/.test(hub.prof.sub) && /2\. bas/.test(hub.prof.sub) && hub.prof.img && hub.prof.w === 56, JSON.stringify(hub.prof))
    t(`${L}: skupiny Přizpůsobit, Správa, Účet, Další aplikace 10men, O aplikaci`, ["Přizpůsobit", "Správa", "Účet", "Další aplikace 10men", "O aplikaci"].every(x => hub.sec.some(s => s.toLowerCase() === x.toLowerCase())), JSON.stringify(hub.sec))
    t(`${L}: řádky s ikonami a šipkami (Vzhled, Oznámení, Ztlumené, Kanály a role, Osobní údaje, Ladění, aplikace)`, ["Vzhled", "Oznámení", "Ztlumené místnosti", "Kanály a role", "Osobní údaje", "Ladění", "10base", "10space", "10korun", "Marek"].every(x => hub.rows.includes(x)) && hub.icons >= 10, JSON.stringify(hub.rows))
    t(`${L}: ve stránce není spodní lišta; je tam verze aplikace`, hub.tabbar === "none" && /10chat \d+\.\d+\.\d+/.test(hub.ver), hub.ver)
    await p.screenshot({ path: `${OUT}/${plat}${dark ? "-dark" : ""}-hub.png`, fullPage: true })
    // podstránka Vzhled
    await p.click("[data-go=vzhled]"); await p.waitForSelector("h2.st-ptitle"); await p.waitForTimeout(400)
    t(`${L}: podstránka Vzhled má adresu #/settings/vzhled, nadpis a tlačítko Nastavení`, (await hash(p)) === "#/settings/vzhled" && (await p.textContent("h2.st-ptitle")) === "Vzhled" && /Nastavení/.test(await p.textContent(".st-back")))
    const segRow = await p.evaluate(() => { const bs = [...document.querySelectorAll("#settings .seg.wide button")].map(b => b.getBoundingClientRect()), s = document.querySelector("#settings .seg.wide").getBoundingClientRect(); return { n: bs.length, sameRow: bs.every(b => Math.abs(b.top - bs[0].top) < 1), h: Math.round(s.height) } })
    t(`${L}: volby Motivu leží vedle sebe v jedné řadě (ne pod sebou)`, segRow.n === 3 && segRow.sameRow && segRow.h <= 44, JSON.stringify(segRow))
    await p.click("[data-act=theme][data-t=dark]"); await p.waitForTimeout(250)
    t(`${L}: přepnutí na tmavý motiv platí hned`, await p.evaluate(() => document.documentElement.classList.contains("dark") && document.querySelector("[data-act=theme][data-t=dark]").classList.contains("on")))
    await p.screenshot({ path: `${OUT}/${plat}${dark ? "-dark" : ""}-vzhled.png` })
    await p.click("[data-act=theme][data-t=" + (dark ? "dark" : "light") + "]"); await p.waitForTimeout(200)
    // zpět tlačítkem aplikace i tlačítkem prohlížeče
    await p.click(".st-back"); await p.waitForSelector(".st-title")
    t(`${L}: Zpět z podstránky vrátí rozcestník`, (await hash(p)) === "#/settings")
    await p.click("[data-go=osobni]"); await p.waitForSelector("h2.st-ptitle"); await p.waitForTimeout(300)
    t(`${L}: Osobní údaje: jméno, e-mail, hlas, role (jen ke čtení)`, await p.evaluate(() => { const x = document.querySelector(".st-card").textContent; return /Zdeněk Včelařík/.test(x) && /me@x\.cz/.test(x) && /2\. bas/.test(x) && /Správce/.test(x) && !document.querySelector(".st-card input") }))
    await p.screenshot({ path: `${OUT}/${plat}${dark ? "-dark" : ""}-osobni.png` })
    await p.goBack(); await p.waitForSelector(".st-title"); await p.waitForTimeout(300)
    t(`${L}: tlačítko Zpět v prohlížeči vrátí z podstránky na rozcestník`, (await hash(p)) === "#/settings")
    for (const [go, sel] of [["oznameni", "[data-act=push-toggle]"], ["ztlumene", ".st-card"], ["sprava", "[data-act=manage-roles]"], ["ladeni", "[data-act=debug-toggle]"]]) {
      await p.click(`[data-go=${go}]`); await p.waitForSelector(sel); await p.waitForTimeout(250)
      t(`${L}: podstránka ${go} se otevře`, (await hash(p)) === "#/settings/" + go)
      await p.click(".st-back"); await p.waitForSelector(".st-title")
    }
    // zpět z rozcestníku na seznam
    await p.click(".st-back"); await p.waitForSelector("#panel-rooms .room")
    t(`${L}: Zpět z rozcestníku vrátí na seznam kanálů`, (await hash(p)) === "#/" && (await p.evaluate(() => document.querySelector("#app").dataset.view)) === "list")
    t(`${L}: bez chyb v konzoli`, !errors.length, errors.join(" | "))
    await ctx.close()
  }
  // člen bez práv správy: skupina Správa chybí
  { const { ctx, page: p } = await open("ios", { width: 393, height: 852 }, "uid_jan")
    await p.evaluate(() => { location.hash = "#/settings" }); await p.waitForSelector(".st-wrap")
    t("člen: bez skupiny Správa", await p.evaluate(() => ![...document.querySelectorAll("h3.st-sec")].some(e => /Správa/i.test(e.textContent)) && !document.querySelector("[data-go=sprava]")))
    t("člen bez fotky: v kolečku zůstanou iniciály JN", await p.evaluate(() => { const a = document.querySelector(".st-prof .av"); return !a.querySelector("img") && a.textContent.trim() === "JN" }))
    await ctx.close() }
  // počítač: dva sloupce
  for (const plat of ["android", "ios"]) {
    const { ctx, page: p, errors } = await open(plat, { width: 1280, height: 800 })
    await p.click(".side-me"); await p.waitForSelector(".st-two"); await p.waitForTimeout(400)
    const d = await p.evaluate(() => { const n = document.querySelector(".st-two-nav").getBoundingClientRect(), pn = document.querySelector(".st-two-pane").getBoundingClientRect(); return { nw: Math.round(n.width), pl: Math.round(pn.left), title: document.querySelector(".st-ptitle").textContent, sel: document.querySelector("[data-sel]")?.dataset.go, side: getComputedStyle(document.querySelector(".side")).display, main: getComputedStyle(document.querySelector("#main")).display } })
    t(`počítač (${plat}): kategorie vlevo, obsah vpravo, vybraný Vzhled, seznam kanálů zůstává`, d.nw >= 300 && d.pl >= d.nw && d.title === "Vzhled" && d.sel === "vzhled" && d.side === "flex" && d.main === "none", JSON.stringify(d))
    await p.click("[data-go=osobni]"); await p.waitForTimeout(300)
    t(`počítač (${plat}): klepnutí na kategorii mění obsah vpravo`, (await p.textContent(".st-ptitle")) === "Osobní údaje" && (await hash(p)) === "#/settings/osobni" && await p.evaluate(() => document.querySelector("[data-sel]").dataset.go === "osobni"))
    await p.screenshot({ path: `${OUT}/desktop-${plat}.png` })
    await p.click("#panel-rooms .room:not(.feed-row) >> nth=0"); await p.waitForSelector("#msg-input"); await p.waitForTimeout(300)
    t(`počítač (${plat}): klepnutí na kanál zavře Nastavení a otevře konverzaci`, await p.evaluate(() => document.querySelector("#app").dataset.view === "room"))
    t(`počítač (${plat}): bez chyb v konzoli`, !errors.length, errors.join(" | "))
    await ctx.close()
  }
  console.log("Snímky: " + OUT)
  await browser.close(); srv.kill()
  const bad = results.filter(x => !x).length
  console.log(`\n${results.length - bad}/${results.length} v pořádku`); process.exit(bad ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
