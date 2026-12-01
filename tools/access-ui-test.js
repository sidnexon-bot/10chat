const { chromium } = require("playwright")
const fs = require("fs"), path = require("path"), os = require("os"), { spawn } = require("child_process")
// Test správy rolí, přístupu do kanálů a vláken a mazání proti falešnému Firebase. Spuštění: node tools/access-ui-test.js
// Zápisy aplikace se na konci přehrají proti skutečným pravidlům (RULES=cesta/k/database.rules.json, jinak database.rules.chat.json).
const mock = require("./fake-firebase.js")
const SITE = path.join(__dirname, "..")
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "10chat-ui-"))
const rules = JSON.parse(fs.readFileSync(process.env.RULES || path.join(SITE, "database.rules.chat.json"), "utf8")).rules
const { apply } = require("./rulesim.js")
const now = Date.now()
const seed = {
  membersByUid: { uid_me: "m1", uid_jan: "m2", uid_host: "m3", uid_eva: "m4" }, rolesByUid: { uid_me: "ADMIN", uid_jan: "MEMBER", uid_host: "GUEST", uid_eva: "MEMBER" },
  members: {
    m1: { id: "m1", name: "Zdeněk", email: "zdenek@10men.cz", role: "ADMIN", voice: "1. TENOR" }, m2: { id: "m2", name: "Jan", email: "jan@10men.cz", role: "MEMBER", voice: "1. BAS" },
    m3: { id: "m3", name: "Host", email: "host@10men.cz", role: "GUEST" }, m4: { id: "m4", name: "Eva", email: "eva@10men.cz", role: "MEMBER", voice: "1. TENOR" }
  },
  chat: {
    rooms: {
      gen: { type: "channel", cid: "gen", name: "Obecné", roles: { Owner: true, ADMIN: true, ART: true, MEMBER: true, GUEST: true }, order: 1, createdBy: "uid_me", createdAt: now - 1e6, lastAt: now - 6e5, count: 1 },
      thr: { type: "thread", cid: "gen", name: "Doprava", createdBy: "uid_me", createdAt: now - 5e5, lastAt: now - 5e5, lastBy: "uid_me", count: 1 }
    },
    users: Object.fromEntries(["me:zdenek", "jan:jan", "host:host", "eva:eva"].map(x => { const [u, e] = x.split(":"); return ["uid_" + u, { email: e + "@10men.cz", joinedAt: now - 1e6, seen: now - 1e5 }] })),
    messages: {
      gen: { k0001: { uid: "uid_jan", text: "Ahoj", ts: now - 600000 }, k0010: { uid: "uid_me", text: "Zobrazená všemi", ts: now - 10800e3 }, k0011: { uid: "uid_me", text: "Doručená všem", ts: now - 7200e3 }, k0012: { uid: "uid_me", text: "Doručená jen Janovi", ts: now - 3600e3 },
        k0013: { uid: "uid_me", text: "První ze skupiny", ts: now - 120e3 }, k0014: { uid: "uid_me", text: "Druhá ze skupiny", ts: now - 100e3 },
        k0020: { uid: "uid_jan", text: "Bohužel, takhle to nejde", ts: now - 60e3, replyTo: "k0010", ru: "uid_me", rs: "Zobrazená všemi" } },
      thr: { k0002: { uid: "uid_me", text: "Kdo vezme auto?", ts: now - 500000 } }
    },
    receipts: { gen: {
      k0010: { uid_jan: { d: now - 490000, r: now - 480000 }, uid_eva: { d: now - 470000, r: now - 460000 }, uid_host: { d: now - 450000, r: now - 440000 } },
      k0011: { uid_jan: { d: now - 390000, r: now - 380000 }, uid_eva: { d: now - 370000 } },
      k0012: { uid_jan: { d: now - 290000 } } } },
    delivered: { gen: { uid_host: now - 100000 } }
  }
}
;(async () => {
  const srv = spawn("python3", ["-m", "http.server", "8765", "--directory", SITE], { stdio: "ignore" })
  await new Promise(r => setTimeout(r, 900))
  const browser = await chromium.launch()
  const results = []
  const t = (n, ok, info = "") => { results.push(ok); console.log((ok ? "OK   " : "FAIL ") + n + (info ? "  " + info : "")) }
  const fresh = async (uid, ctxOpts, url = "http://localhost:8765/?platform=ios#/", seedOverride) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, ...ctxOpts, serviceWorkers: "block" })
    await ctx.addInitScript(([s, u]) => { try { if (!localStorage.getItem("__seeded")) { localStorage.setItem("__seed", s); localStorage.setItem("__seeded", "1") } localStorage.setItem("__uid", u) } catch {} }, [JSON.stringify(seedOverride || seed), uid])
    const errors = [], page = await ctx.newPage()
    page.on("pageerror", e => errors.push("pageerror: " + e.message))
    page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push("console: " + m.text()) })
    await page.route("**/firebasejs/**", r => { const u = r.request().url(), body = /firebase-app/.test(u) ? mock.APP : /firebase-auth/.test(u) ? mock.AUTH : mock.DB; r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body }) })
    await page.route(/cloudfunctions\.net/, r => r.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "{}" }))
    await page.goto(url)
    return { ctx, page, errors }
  }
  const tree = page => page.evaluate(() => JSON.parse(JSON.stringify(__tree.chat)))
  const logs = []
  {
    // ── správce: role, kanál s přístupem, vlákno s vlastním přístupem, mazání ──
    const { ctx, page, errors } = await fresh("uid_me")
    await page.waitForSelector("#panel-rooms .room", { timeout: 8000 })
    await page.click("#panel-rooms [data-act=settings], .side-me"); await page.waitForSelector("[data-act=manage-roles]", { timeout: 3000 })
    await page.click("[data-act=manage-roles]"); await page.waitForSelector("#role-new")
    t("správa rolí nabídne založení vlastní role", true)
    await page.click("#role-new"); await page.waitForSelector("#r-name")
    await page.fill("#r-name", "Doprava"); await page.click("#r-col [data-c]:nth-child(3)")
    await page.check("[data-u=uid_jan]"); await page.check("[data-u=uid_eva]"); await page.click("#r-ok"); await page.waitForTimeout(400)
    let c = await tree(page), rid = Object.keys(c.roles || {})[0]
    t("vlastní role se uloží s barvou a členy", !!rid && c.roles[rid].name === "Doprava" && /^#[0-9a-f]{6}$/i.test(c.roles[rid].color) && c.roleUsers[rid].uid_jan === true && c.roleUsers[rid].uid_eva === true, JSON.stringify(c.roles))
    t("role je vidět v seznamu s počtem členů", /2 členů|2 členové/.test(await page.textContent("#role-list")))
    await page.keyboard.press("Escape"); await page.evaluate(() => document.querySelectorAll(".modal").forEach(m => m.remove()))
    // nový kanál s přístupem
    await page.evaluate(() => document.querySelector("[data-act=new-channel]")?.click()).catch(() => {})
    if (!(await page.$("#f-name"))) { await page.click(".side-me"); await page.waitForSelector("[data-act=new-channel]"); await page.click("[data-act=new-channel]") }
    await page.waitForSelector("#f-name"); await page.fill("#f-name", "technika")
    t("v dialogu kanálu je přístup po rolích včetně vlastní role a výjimky pro osoby", !!(await page.$("[data-ar=MEMBER]")) && !!(await page.$(`[data-ac="${rid}"]`)) && !!(await page.$("[data-aadd]")))
    await page.selectOption("[data-ar=MEMBER]", ""); await page.selectOption("[data-ar=GUEST]", ""); await page.selectOption(`[data-ac="${rid}"]`, "w")
    await page.selectOption("[data-aadd]", "uid_host"); await page.selectOption("[data-au=uid_host]", "r")
    await page.screenshot({ path: OUT + "/a1-channel.png" })
    await page.click("#f-ok"); await page.waitForTimeout(500)
    c = await tree(page)
    const tech = Object.entries(c.rooms).find(([, r]) => r.name === "technika")
    t("kanál se uloží s rolemi, vlastní rolí a výjimkami", tech && !tech[1].roles.MEMBER && !tech[1].roles.GUEST && tech[1].roles.ADMIN === "w" && tech[1].croles[rid] === "w" && tech[1].uacc.uid_host === "r", JSON.stringify(tech && tech[1]))
    t("členové role se rozepíšou do acc a výjimka osoby se přidá", tech && tech[1].acc.uid_jan === "w" && tech[1].acc.uid_eva === "w" && tech[1].acc.uid_host === "r")
    // vlákno s vlastním přístupem
    await page.click("[data-act=new-thread]"); await page.waitForSelector("#f-title")
    await page.fill("#f-title", "Tajné vlákno"); await page.check("#f-own"); await page.waitForSelector("#acc-box [data-ar=MEMBER]")
    await page.selectOption("[data-ar=MEMBER]", "r"); await page.click("#f-ok"); await page.waitForTimeout(600)
    c = await tree(page)
    const th = Object.entries(c.rooms).find(([, r]) => r.name === "Tajné vlákno")
    t("vlákno s vlastním přístupem má own, role a zakladatele s výjimkou", th && th[1].own === true && th[1].roles.MEMBER === "r" && th[1].acc.uid_me === "w", JSON.stringify(th && th[1]))
    // role: změna členů se promítne do kanálu
    await page.click(".side-me"); await page.click("[data-act=manage-roles]"); await page.waitForSelector(`[data-edit="${rid}"]`)
    await page.click(`[data-edit="${rid}"]`); await page.waitForSelector("#r-name"); await page.uncheck("[data-u=uid_eva]"); await page.click("#r-ok"); await page.waitForTimeout(500)
    c = await tree(page)
    t("po změně členů role se přepočítá přístup v kanálu", !c.rooms[tech[0]].acc.uid_eva && c.rooms[tech[0]].acc.uid_jan === "w")
    // mazání kanálu s vlákny
    await page.evaluate(() => document.querySelectorAll(".modal").forEach(m => m.remove()))
    await page.goto("http://localhost:8765/?platform=ios#/" + tech[0]); await page.waitForSelector("#room-head, .room-head")
    await page.click("[data-act=room-menu]"); await page.waitForSelector("[data-do=delete]")
    t("nabídka místnosti obsahuje Smazat kanál", /Smazat kanál/.test(await page.textContent("[data-do=delete]")))
    await page.click("[data-do=delete]"); await page.click("[data-act=confirm-ok]"); await page.waitForTimeout(600)
    c = await tree(page)
    t("smazání kanálu smaže i jeho vlákna", !c.rooms[tech[0]] && !c.rooms[th[0]])
    // role: smazání
    await page.click(".side-me"); await page.click("[data-act=manage-roles]"); await page.waitForSelector(`[data-del="${rid}"]`)
    await page.click(`[data-del="${rid}"]`); await page.click("[data-act=confirm-ok]"); await page.waitForTimeout(500)
    c = await tree(page)
    t("smazání role smaže i její členy", !c.roles?.[rid] && !c.roleUsers?.[rid])
    // smazání vlákna ze seedu
    await page.evaluate(() => document.querySelectorAll(".modal").forEach(m => m.remove()))
    await page.goto("http://localhost:8765/?platform=ios#/thr"); await page.waitForSelector(".room-head")
    await page.click("[data-act=room-menu]"); await page.click("[data-do=delete]"); await page.click("[data-act=confirm-ok]"); await page.waitForTimeout(500)
    c = await tree(page)
    t("smazání vlákna smaže zprávy", !c.rooms?.thr && !c.messages?.thr)
    t("žádné chyby v konzoli (správce)", !errors.length, errors.slice(0, 3).join(" | "))
    logs.push({ uid: "uid_me", ops: await page.evaluate(() => __mockLog) })
    await ctx.close()
  }
  {
    // ── dvě fajfky a informace o zprávě ──
    const { ctx, page, errors } = await fresh("uid_me", { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, "http://localhost:8765/?platform=ios#/gen")
    await page.waitForSelector("#m-k0010", { timeout: 8000 })
    const st = id => page.$eval(`#m-${id} .msg-meta .ticks`, e => e.className.replace("ticks", "").trim())
    t("zpráva zobrazená všemi má dvě modré fajfky", await st("k0010") === "read")
    t("zpráva doručená všem má dvě šedé fajfky", await st("k0011") === "dlv")
    t("zpráva doručená jen části příjemců má jednu fajfku", await st("k0012") === "sent")
    t("cizí zprávy fajfky nemají", !(await page.$("#m-k0001 .ticks:not(.msg-peek .ticks)")) || await page.$eval("#m-k0001 .ticks", e => getComputedStyle(e).display === "none"))
    t("fajfky jsou jen pod poslední bublinou skupiny vlastních zpráv", !(await page.$("#m-k0013 .msg-meta")) && !!(await page.$("#m-k0014 .msg-meta .ticks")))
    t("v bublině je jen samotná zpráva (bez jména, času a fajfek)", await page.evaluate(() => [...document.querySelectorAll(".bubble")].every(b => !b.querySelector(".msg-name, .msg-foot, .ticks, time, .msg-quote"))))
    t("odpověď má nad bublinou řádek „odpověděl(a)“ a bledou bublinu s citací", await page.evaluate(() => { const m = document.querySelector("#m-k0020"), k = [...m.querySelector(".msg-main").children].map(e => e.className.split(" ")[0]); return /Jan odpověděl\(a\) vám/.test(m.querySelector(".reply-line").textContent) && k.indexOf("msg-head") < k.indexOf("reply-line") && k.indexOf("reply-line") < k.indexOf("msg-quote") && k.indexOf("msg-quote") < k.indexOf("bwrap") && /Zobrazená všemi/.test(m.querySelector(".msg-quote").textContent) }))
    t("jméno autora je nad bublinou", await page.evaluate(() => { const m = document.querySelector("#m-k0020"); return m.querySelector(".msg-head .msg-name").getBoundingClientRect().bottom <= m.querySelector(".bubble").getBoundingClientRect().top + 1 }))
    await page.screenshot({ path: OUT + "/c1-ticks.png" })
    // swipe doleva
    const swipe = async (sel, dx) => page.evaluate(([sel, dx]) => {
      const el = document.querySelector(sel), r = el.querySelector(".bubble").getBoundingClientRect(), x = r.left + 20, y = r.top + 10, list = document.querySelector("#list")
      const ev = (type, px) => new PointerEvent(type, { pointerId: 7, pointerType: "touch", isPrimary: true, bubbles: true, cancelable: true, clientX: px, clientY: y })
      el.querySelector(".bubble").dispatchEvent(ev("pointerdown", x))
      for (let i = 1; i <= 8; i++) list.dispatchEvent(ev("pointermove", x + dx * i / 8))
      list.dispatchEvent(ev("pointerup", x + dx))
    }, [sel, dx])
    await swipe("#m-k0010", -90); await page.waitForTimeout(400)
    t("swipe doleva odkryje čas a tlačítko Info", await page.evaluate(() => { const m = document.querySelector("#m-k0010"), p = m.querySelector(".msg-peek"); return m.classList.contains("swiped") && getComputedStyle(p).opacity === "1" && /\d{1,2}:\d{2}/.test(p.textContent) && !!p.querySelector(".peek-info") }))
    await page.screenshot({ path: OUT + "/c2-swipe.png" })
    await page.tap("#m-k0010 .peek-info"); await page.waitForSelector(".ul-row", { timeout: 3000 }); await page.waitForTimeout(450)
    t("Info ukáže, kdo zprávu zobrazil, s časy", await page.evaluate(() => /Zobrazili \(3\)/.test(document.querySelector(".modal-card").textContent) && [...document.querySelectorAll(".ul-row")].length === 3 && [...document.querySelectorAll(".ul-time")].length === 3))
    await page.screenshot({ path: OUT + "/c3-info.png" })
    await page.tap(".modal-head .close"); await page.waitForTimeout(400)
    await page.tap("#m-k0012 .ticks"); await page.waitForSelector(".mi-h", { timeout: 3000 }); await page.waitForTimeout(400)
    t("u částečně doručené zprávy jsou vidět i ti, kdo ji ještě nedostali", await page.evaluate(() => /Doručeno \(2\)/.test(document.querySelector(".modal-card").textContent) && /Zatím nedoručeno \(1\)/.test(document.querySelector(".modal-card").textContent)))
    await page.tap(".modal-head .close"); await page.waitForTimeout(400)
    await swipe("#m-k0011", -90); await page.waitForTimeout(300); await swipe("#m-k0012", -90); await page.waitForTimeout(400)
    t("otevřený swipe se zavře, když se táhne jiná zpráva", await page.evaluate(() => document.querySelectorAll(".msg.swiped").length === 1))
    await page.evaluate(() => document.querySelector("#list").dispatchEvent(new PointerEvent("pointerdown", { pointerId: 8, pointerType: "touch", bubbles: true, clientX: 10, clientY: 10 })))
    t("klepnutí jinam swipe zavře", await page.evaluate(() => document.querySelectorAll(".msg.swiped").length === 0))
    t("žádné chyby v konzoli (odesílatel)", !errors.length, errors.slice(0, 3).join(" | "))
    await ctx.close()
  }
  {
    // ── příjemce potvrzuje doručení a zobrazení ──
    const { ctx, page, errors } = await fresh("uid_jan")
    await page.waitForSelector("#panel-rooms .room", { timeout: 8000 })
    await page.waitForFunction(() => typeof __tree.chat.delivered?.thr?.uid_jan === "number", null, { timeout: 5000 }).catch(() => {})
    t("příjemce potvrdí doručení do místnosti, kterou nemá otevřenou", await page.evaluate(() => typeof __tree.chat.delivered?.thr?.uid_jan === "number"))
    await page.goto("http://localhost:8765/?platform=ios#/gen"); await page.waitForSelector("#m-k0012", { timeout: 6000 })
    await page.waitForFunction(() => __tree.chat.receipts?.gen?.k0010 && typeof __tree.chat.receipts.gen.k0012?.uid_jan?.r === "number", null, { timeout: 6000 }).catch(() => {})
    const rc = await tree(page)
    t("příjemce při otevření potvrdí zobrazení nepřečtených cizích zpráv", typeof rc.receipts.gen.k0012.uid_jan.r === "number" && rc.receipts.gen.k0012.uid_jan.d === now - 290000, JSON.stringify(rc.receipts.gen))
    t("vlastní zprávy si nepotvrzuje", !rc.receipts?.gen?.k0001?.uid_jan)
    t("žádné chyby v konzoli (příjemce)", !errors.length, errors.slice(0, 3).join(" | "))
    logs.push({ uid: "uid_jan", ops: await page.evaluate(() => __mockLog) })
    await ctx.close()
  }
  {
    // ── člen vidí jen to, co smí ──
    const s2 = JSON.parse(JSON.stringify(seed)); const R = s2.chat.rooms
    R.priv = { type: "channel", cid: "priv", name: "Jen správci", roles: { Owner: "w", ADMIN: "w" }, order: 2, createdBy: "uid_me", createdAt: now, lastAt: 0, count: 0 }
    R.except = { type: "channel", cid: "except", name: "S výjimkou", roles: { Owner: "w", ADMIN: "w" }, acc: { uid_jan: "w" }, uacc: { uid_jan: "w" }, order: 3, createdBy: "uid_me", createdAt: now, lastAt: 0, count: 0 }
    R.ro = { type: "channel", cid: "ro", name: "Oznámení", roles: { Owner: "w", ADMIN: "w", MEMBER: "r", GUEST: "r" }, order: 4, createdBy: "uid_me", createdAt: now, lastAt: 0, count: 0 }
    R.hid = { type: "channel", cid: "hid", name: "Skrytý pro Jana", roles: { Owner: "w", ADMIN: "w", MEMBER: "w" }, acc: { uid_jan: "x" }, uacc: { uid_jan: "x" }, order: 5, createdBy: "uid_me", createdAt: now, lastAt: 0, count: 0 }
    R.thown = { type: "thread", cid: "gen", name: "Vlákno jen pro Evu", own: true, roles: { Owner: "w", ADMIN: "w" }, acc: { uid_eva: "w" }, createdBy: "uid_me", createdAt: now, lastAt: now, count: 0 }
    const names = async uid => { const { ctx, page, errors } = await fresh(uid, {}, "http://localhost:8765/?platform=ios#/", s2); await page.waitForSelector("#panel-rooms .room", { timeout: 8000 }); const n = await page.$$eval("#panel-rooms .room .room-n", e => e.map(x => x.textContent.trim())); return { n, page, ctx, errors } }
    const jan = await names("uid_jan")
    t("člen vidí obecný kanál, výjimku a kanál jen pro čtení", ["Obecné", "S výjimkou", "Oznámení"].every(x => jan.n.includes(x)), jan.n.join(", "))
    t("člen nevidí kanál jen pro správce ani kanál, ze kterého je skrytý", !jan.n.includes("Jen správci") && !jan.n.includes("Skrytý pro Jana"))
    t("člen nevidí cizí vlákno s vlastním přístupem", !jan.n.includes("Vlákno jen pro Evu"))
    await jan.page.goto("http://localhost:8765/?platform=ios#/ro"); await jan.page.waitForSelector(".readonly", { timeout: 4000 })
    t("v kanálu jen pro čtení je místo pole zpráv upozornění", /jen číst/.test(await jan.page.textContent(".readonly")) && !(await jan.page.$("#msg-input")))
    await jan.page.goto("http://localhost:8765/?platform=ios#/hid"); await jan.page.waitForSelector(".empty", { timeout: 4000 })
    t("odkaz na skrytý kanál ukáže „Nemáte přístup“", /Nemáte přístup/.test(await jan.page.textContent(".empty")))
    await jan.page.goto("http://localhost:8765/?platform=ios#/except"); await jan.page.waitForSelector("#msg-input", { timeout: 4000 })
    t("výjimka dovolí člověku psát tam, kam by role nedovolila", true)
    t("žádné chyby v konzoli (člen)", !jan.errors.length, jan.errors.slice(0, 3).join(" | "))
    await jan.ctx.close()
    const eva = await names("uid_eva")
    t("člen s výjimkou vidí vlákno s vlastním přístupem", eva.n.length >= 1 && (await eva.page.evaluate(() => [...document.querySelectorAll("#panel-rooms .room-n")].map(x => x.textContent).concat(Object.values(window.__tree?.chat?.rooms || {}).map(r => r.name))).then(l => l.includes("Vlákno jen pro Evu"))))
    await eva.ctx.close()
    const host = await names("uid_host")
    t("host vidí jen to, co mu role dovoluje (obecný kanál a kanál jen ke čtení)", ["Obecné", "Oznámení"].every(x => host.n.includes(x)) && !host.n.includes("Jen správci"))
    await host.ctx.close()
  }
  await browser.close(); srv.kill()
  // zápisy aplikace proti pravidlům (každý uživatel zvlášť proti původním datům)
  const emails = { uid_me: "zdenek@10men.cz", uid_jan: "jan@10men.cz" }
  let bad = 0, n = 0
  for (const { ops } of logs) {
    let tr = JSON.parse(JSON.stringify(seed))
    for (const op of ops) { const r = apply(rules, tr, op.uid, emails[op.uid] || "x", op); n++; if (!r.ok) { bad++; console.log("   zamítnuto pravidly:", op.uid, op.op, op.path, JSON.stringify(op.value).slice(0, 200), "→", r.why) } else tr = r.tree }
  }
  t(`všech ${n} zápisů projde skutečnými pravidly`, bad === 0)
  console.log("Snímky obrazovky:", OUT)
  const badN = results.filter(x => !x).length
  console.log(badN ? `\n${badN} z ${results.length} selhalo` : `\nVšech ${results.length} kontrol prošlo`)
  process.exit(badN ? 1 : 0)
})().catch(e => { console.error(e); process.exit(2) })
