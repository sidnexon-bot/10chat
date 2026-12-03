const { chromium } = require("playwright")
const path = require("path"), fs = require("fs"), os = require("os"), { spawn } = require("child_process")
// Test oznámení z 10base v záložce Oznámení: zprávy, které 10base posílá do Discordu (server je ukládá do /chat/notices), se mísí s osobními oznámeními.
// Spuštění: node tools/notices-ui-test.js   (snímky do $OUT nebo do dočasné složky)
const mock = require("./fake-firebase.js")
const SITE = path.join(__dirname, "..")
const OUT = process.env.OUT || fs.mkdtempSync(path.join(os.tmpdir(), "10chat-notices-"))
const now = Date.now(), h = n => now - n * 36e5
const seed = {
  membersByUid: { uid_me: "m1", uid_jan: "m2" }, rolesByUid: { uid_me: "MEMBER", uid_jan: "MEMBER" },
  members: { m1: { id: "m1", name: "Zdeněk Včelařík", email: "zdenek@10men.cz", role: "MEMBER" }, m2: { id: "m2", name: "Jan Novák", email: "jan@10men.cz", role: "MEMBER" } },
  akce: { a1: { name: "Vánoční koncert", date: "2026-12-20", status: "Plánovaná", type: "Koncert" } },
  chat: {
    rooms: { gen: { type: "channel", cid: "gen", name: "Obecné", roles: { MEMBER: true }, order: 1, createdBy: "uid_me", createdAt: now - 1e6, lastAt: now - 6e4, lastBy: "uid_me", count: 1 } },
    users: { uid_me: { email: "zdenek@10men.cz", joinedAt: now - 20 * 36e5, seen: now }, uid_jan: { email: "jan@10men.cz", joinedAt: now - 1e6, seen: now } },
    messages: { gen: { k1: { uid: "uid_me", text: "Ahoj", ts: now - 6e4 } } },
    inbox: { uid_me: { n1: { kind: "mention", from: "uid_jan", rid: "gen", mid: "k1", ts: h(1), s: "Přijdeš na zkoušku?", rn: "Obecné" } } },
    notices: {
      n1: { ts: h(30), kind: "event_new", title: "Nová akce", text: "- **Vánoční koncert**\n- **Kdy:** 20. prosince 2026\n- **Slot:** 18:00 – 21:00\n- **Místo:** Kostel\n\nProsím, potvrďte účast v docházce. 🙏", src: "backfill", aid: "a1" },
      n2: { ts: h(5), kind: "event_update", title: "Změna akce", text: "**Aktualizované info k akci: Zkouška** (9. prosince 2026)\n\n- **Místo:** ~~Sál A~~ → Sál B", src: "10base", by: "Jan Novák" },
      n3: { ts: h(3), kind: "transport", title: "Doprava", text: "**Jan Novák** bere na akci **Koncert** (20. prosince 2026) auto, 3 volná místa.", src: "10base", by: "Jan Novák" },
      n4: { ts: h(2), kind: "event_cancel", title: "Akce se ruší", text: "- **Zkouška**\n- **Kdy:** 16. prosince 2026\n\nAkce byla zrušena.", src: "10base", by: "Zdeněk Včelařík" },
      n5: { ts: h(40), kind: "program", title: "Program doplněn", text: "- **Vánoční koncert**\n\nPodívej se, co budeme zpívat. 🎵", src: "backfill", aid: "a1" },
      n7: { ts: h(1.5), kind: "weekly", title: "Přehled týdne", text: "**Zkouška**\n📅 Pondělí 7. prosince\n🕓 18:45 - 21:00\n📍 Sál\n\n**Program:**\n1. Píseň", src: "10base" },
      n8: { ts: h(1.4), kind: "reminder_missing", title: "Chybí docházka", text: "Zítra je **Zkouška**!\n\n@Karel Novák @Jan Dvořák ještě jste nevyplnili docházku.", src: "10base" },
      n6: { ts: h(60), kind: "recurring", title: "Opakující se akce", text: "**Nové opakující se akce: Zkouška**\nVytvořeno 42 akcí", src: "backfill" }
    }
  }
}
;(async () => {
  const srv = spawn("python3", ["-m", "http.server", "8785", "--directory", SITE], { stdio: "ignore" })
  await new Promise(r => setTimeout(r, 900))
  const browser = await chromium.launch(), results = []
  const t = (n, ok, info = "") => { results.push(ok); console.log((ok ? "OK   " : "FAIL ") + n + (info ? "  " + info : "")) }
  async function open(w, hgt, plat, mob, noticesSeed = true) {
    const ctx = await browser.newContext({ viewport: { width: w, height: hgt }, deviceScaleFactor: 2, isMobile: mob, hasTouch: mob, serviceWorkers: "block" })
    const sd = JSON.parse(JSON.stringify(seed)); if (!noticesSeed) delete sd.chat.notices
    await ctx.addInitScript(s => { try { localStorage.setItem("__seed", s); localStorage.setItem("__uid", "uid_me") } catch {} }, JSON.stringify(sd))
    const page = await ctx.newPage(), errors = []
    page.on("pageerror", e => errors.push(e.message))
    await page.route("**/firebasejs/**", r => { const u = r.request().url(); r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: /firebase-app/.test(u) ? mock.APP : /firebase-auth/.test(u) ? mock.AUTH : mock.DB }) })
    await page.route(/cloudfunctions\.net/, r => r.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "{}" }))
    await page.goto(`http://localhost:8785/?platform=${plat}#/`)
    await page.waitForSelector("#app:not(.hidden) #panel-rooms .room", { timeout: 8000 })
    return { ctx, page, errors }
  }
  const items = p => p.evaluate(() => [...document.querySelectorAll("#panel-inbox .inb")].map(e => ({ nt: e.classList.contains("nt"), t: e.querySelector(".nt-h b")?.textContent || "", txt: e.textContent.replace(/\s+/g, " ").trim() })))
  for (const [L, w, hg, plat, mob] of [["iPhone", 393, 852, "ios", true], ["Android", 412, 915, "android", true], ["počítač", 1280, 800, "windows", false]]) {
    const { ctx, page: p, errors } = await open(w, hg, plat, mob)
    const BADGE = "[data-act=tab][data-tab=inbox] .tb-badge, [data-act=panel][data-panel=inbox] .tb-badge"
    const b0 = await p.evaluate(sel => document.querySelector(sel)?.textContent || "", BADGE)
    t(`${L}: odznáček Oznámení před otevřením = 5 nových z 10base + 1 osobní`, b0 === "6", "odznáček " + b0)
    if (mob) await p.click("[data-act=tab][data-tab=inbox]"); else await p.click("[data-act=panel][data-panel=inbox]")
    await p.waitForSelector("#panel-inbox .nt"); await p.waitForTimeout(300)
    const fresh = await p.evaluate(() => document.querySelectorAll("#panel-inbox .nt.unread").length)
    t(`${L}: nová oznámení z 10base jsou zvýrazněná (zpětně složená ne)`, fresh === 5, "zvýrazněno " + fresh)
    await p.waitForTimeout(500)
    const b1 = await p.evaluate(sel => document.querySelector(sel)?.textContent || "", BADGE)
    t(`${L}: po otevření záložky se oznámení z 10base započítají jako přečtená (zbývá nejvýš osobní)`, b1 === "1" || (!mob && b1 === ""), "odznáček " + b1)
    t(`${L}: po přečtení zůstávají zvýrazněná, dokud záložku neopustíte`, (await p.evaluate(() => document.querySelectorAll("#panel-inbox .nt.unread").length)) === 5)
    let it = await items(p)
    t(`${L}: záložka Oznámení ukazuje osobní oznámení i 8 oznámení z 10base`, it.length === 9 && it.filter(x => x.nt).length === 8, `celkem ${it.length}`)
    t(`${L}: nejnovější nahoře (zmínka, docházka, přehled týdne, zrušení)`, !it[0].nt && it[1].t === "Chybí docházka" && it[2].t === "Přehled týdne" && it[3].t === "Akce se ruší", it.slice(0, 4).map(x => x.t || "zmínka").join(" > "))
    const d = await p.evaluate(() => { const c = document.querySelector("#panel-inbox .nt:nth-child(6)"); return { strong: !!c.querySelector("strong"), s: !!c.querySelector("s"), br: !!c.querySelector("br"), ping: /<@|@everyone/.test(document.querySelector("#panel-inbox").innerHTML), src: c.querySelector(".nt-src")?.textContent, by: c.querySelector(".when")?.textContent } })
    t(`${L}: text z Discordu se vykreslí (tučné, přeškrtnuté, řádky), bez pingu`, d.strong && d.s && d.br && !d.ping, JSON.stringify(d))
    t(`${L}: štítek 10base a u zpětně složených „zpětně“`, d.src === "10base" && (await p.evaluate(() => [...document.querySelectorAll("#panel-inbox .nt-src.back")].length)) === 3 && /Jan Novák/.test(d.by))
    const g = await p.evaluate(() => { const i = document.querySelector("#panel-inbox .nt-ic"), b = i.getBoundingClientRect(), pn = document.querySelector("#panel-inbox"); return { ic: Math.round(b.width) + "×" + Math.round(b.height), svg: !!i.querySelector("svg path, svg rect, svg circle"), over: pn.scrollWidth - pn.clientWidth } })
    t(`${L}: ikona druhu je kolečko 36 px s kresbou, nic nepřetéká`, g.ic === "36×36" && g.svg && g.over <= 0, JSON.stringify(g))
    const noIc = await p.evaluate(() => [...document.querySelectorAll("#panel-inbox .nt-ic")].filter(e => !e.querySelector("svg path, svg rect, svg circle")).length)
    t(`${L}: každý druh oznámení má ikonu`, noIc === 0, "bez ikony: " + noIc)
    await p.screenshot({ path: `${OUT}/${plat}-all.png` })
    // filtry
    await p.click("[data-act=inbox-filter][data-f='10base']"); await p.waitForTimeout(150)
    it = await items(p); t(`${L}: filtr 10base ukáže jen oznámení z 10base`, it.length === 8 && it.every(x => x.nt))
    await p.click("[data-act=inbox-filter][data-f='me']"); await p.waitForTimeout(150)
    it = await items(p); t(`${L}: filtr Pro mě ukáže jen osobní oznámení`, it.length === 1 && !it[0].nt)
    await p.click("[data-act=inbox-filter][data-f='all']"); await p.waitForTimeout(150)
    const seg = await p.evaluate(() => { const bs = [...document.querySelectorAll(".inbox-seg button")].map(b => b.getBoundingClientRect()); return { n: bs.length, one: bs.every(b => Math.abs(b.top - bs[0].top) < 1), on: document.querySelector(".inbox-seg .on")?.dataset.f } })
    t(`${L}: filtr je jedna lišta se třemi volbami, vybráno Vše`, seg.n === 3 && seg.one && seg.on === "all", JSON.stringify(seg))
    // otevření akce (zpětně složené oznámení má odkaz na akci)
    const link = await p.evaluate(() => document.querySelectorAll("#panel-inbox .nt[data-aid]").length)
    t(`${L}: oznámení s akcí je odkaz, bez akce ne`, link === 2)
    await p.click("#panel-inbox .nt[data-aid]"); await p.waitForTimeout(500)
    t(`${L}: klepnutí na oznámení otevře zeď akce (#/feed/a1)`, (await p.evaluate(() => location.hash)) === "#/feed/a1", await p.evaluate(() => location.hash))
    t(`${L}: bez chyb v konzoli`, !errors.length, errors.join(" | "))
    await ctx.close()
  }
  { // odkaz z push oznámení (#/inbox) otevře záložku Oznámení
    const { ctx, page: p, errors } = await open(393, 852, "ios", true)
    await p.evaluate(() => { location.hash = "#/inbox" }); await p.waitForTimeout(600)
    t("#/inbox otevře záložku Oznámení a nepokouší se otevřít místnost", (await p.evaluate(() => document.querySelector("#app").dataset.panel)) === "inbox" && !errors.length && (await p.$$("#panel-inbox .nt")).length === 8, errors.join(" | "))
    await ctx.close()
  }
  { // tmavý režim + prázdný stav
    const { ctx, page: p } = await open(393, 852, "ios", true)
    await p.evaluate(() => localStorage.setItem("10chat_theme", "dark")); await p.reload(); await p.waitForSelector("#panel-rooms .room")
    await p.click("[data-act=tab][data-tab=inbox]"); await p.waitForSelector("#panel-inbox .nt"); await p.waitForTimeout(300)
    await p.screenshot({ path: `${OUT}/ios-dark.png` })
    const c = await p.evaluate(() => ({ bg: getComputedStyle(document.querySelector("#panel-inbox .nt-ic")).backgroundColor, tx: getComputedStyle(document.querySelector("#panel-inbox .nt-text")).color }))
    t("tmavý režim: kolečko v akcentu a čitelný text", /rgba?\(/.test(c.bg) && c.tx !== c.bg, JSON.stringify(c))
    await ctx.close()
    const e = await open(393, 852, "ios", true, false)
    await e.page.click("[data-act=tab][data-tab=inbox]"); await e.page.click("[data-act=inbox-filter][data-f='10base']"); await e.page.waitForTimeout(200)
    t("bez oznámení z 10base: prázdný stav s vysvětlením", /Žádná oznámení/.test(await e.page.textContent("#panel-inbox")) && /10base oznamuje/.test(await e.page.textContent("#panel-inbox")))
    await e.ctx.close()
  }
  console.log("snímky:", OUT)
  await browser.close(); srv.kill()
  const bad = results.filter(x => !x).length
  console.log(`\n${results.length - bad}/${results.length} v pořádku`); process.exit(bad ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
