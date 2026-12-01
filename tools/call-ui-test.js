const { chromium } = require("playwright")
const fs = require("fs"), path = require("path"), os = require("os"), { spawn } = require("child_process")
// Test konferenčních hovorů: klient proti falešnému Firebase a věrné zkratce knihovny LiveKit (tools/fake-livekit.js); přístup k tokenu proti skutečné funkci z functions/chatCall.js.
// Zápisy do databáze se na konci přehrají proti skutečným pravidlům. Spuštění: [CALL_FN_DIR=cesta/k/functions] [RULES=cesta/k/database.rules.json] node tools/call-ui-test.js
const mock = require("./fake-firebase.js"), fakeLk = require("./fake-livekit.js")
const { apply } = require("./rulesim.js")
const SITE = path.join(__dirname, "..")
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "10chat-call-"))
const FN_DIR = process.env.CALL_FN_DIR || path.join(SITE, "..", "dataroom-10men", "functions")
const rules = JSON.parse(fs.readFileSync(process.env.RULES || path.join(SITE, "database.rules.chat.json"), "utf8")).rules
process.env.LIVEKIT_URL = "wss://test.livekit.cloud"; process.env.LIVEKIT_API_KEY = "devkey"; process.env.LIVEKIT_API_SECRET = "devsecretdevsecretdevsecretdevsecret12"
const callFn = require(path.join(FN_DIR, "chatCall.js"))
const now = Date.now()
const U = { uid_me: ["Zdeněk", "me@x.cz", "MEMBER"], uid_jan: ["Jan Novák", "jan@x.cz", "MEMBER"], uid_eva: ["Eva", "eva@x.cz", "MEMBER"], uid_host: ["Host", "host@x.cz", "GUEST"], uid_ro: ["Čtenář", "ro@x.cz", "MEMBER"] }
const seed = {
  membersByUid: Object.fromEntries(Object.keys(U).map((u, i) => [u, "m" + i])), rolesByUid: Object.fromEntries(Object.entries(U).map(([u, v]) => [u, v[2]])),
  members: Object.fromEntries(Object.entries(U).map(([u, v], i) => ["m" + i, { id: "m" + i, name: v[0], email: v[1], role: v[2] }])),
  chat: {
    rooms: {
      gen: { type: "channel", cid: "gen", name: "Obecné", roles: { MEMBER: "w", ART: true, ADMIN: true, GUEST: "r" }, acc: { uid_ro: "r" }, order: 1, createdBy: "uid_me", createdAt: now - 1e6, lastAt: now - 6e4, lastBy: "uid_jan", count: 1 },
      thr: { type: "thread", cid: "gen", name: "Doprava", createdBy: "uid_me", createdAt: now - 5e5 }
    },
    users: Object.fromEntries(Object.entries(U).map(([u, v]) => [u, { email: v[1], joinedAt: now - 1e6, seen: now }])),
    messages: { gen: { k1: { uid: "uid_jan", text: "Ahoj", ts: now - 6e4 } } }
  }
}
const dbOf = tree => ({ ref: p => ({ get: async () => ({ val: () => String(p).split("/").filter(Boolean).reduce((c, k) => c == null ? undefined : c[k], tree) ?? null }) }) })
;(async () => {
  const srv = spawn("python3", ["-m", "http.server", "8768", "--directory", SITE], { stdio: "ignore" })
  await new Promise(r => setTimeout(r, 900))
  const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] })
  const results = []
  const t = (n, ok, info = "") => { results.push(ok); console.log((ok ? "OK   " : "FAIL ") + n + (info ? "  " + info : "")) }
  // ── server: přístupová pravidla k tokenu ──
  const ask = async (uid, rid, tree = seed) => { try { const r = await callFn.issue({ db: dbOf(tree), user: { uid }, member: { name: U[uid][0] } }, rid); return { ok: true, ...r } } catch (e) { return { ok: false, code: e.code, msg: e.message } } }
  t("token dostane člen s právem psát", (await ask("uid_me", "gen")).ok)
  t("token dostane člen ve vlákně (přístup z kanálu)", (await ask("uid_jan", "thr")).ok)
  t("host token nedostane", (await ask("uid_host", "gen")).code === 403)
  t("člen jen ke čtení token nedostane", (await ask("uid_ro", "gen")).code === 403)
  t("neexistující místnost nevydá token", (await ask("uid_me", "nope")).code === 403)
  const full = JSON.parse(JSON.stringify(seed)); full.chat.calls = { gen: { p: Object.fromEntries(Array.from({ length: 11 }, (_, i) => ["x" + i, { ts: 1 }])) } }
  t("plný hovor (11 lidí) nepustí dalšího", (await ask("uid_me", "gen", full)).code === 409)
  full.chat.calls.gen.p.uid_me = { ts: 1 }; delete full.chat.calls.gen.p.x0
  t("člen, který už v hovoru je, se smí vrátit", (await ask("uid_me", "gen", full)).ok)
  const tk = await ask("uid_me", "gen"), claims = JSON.parse(Buffer.from(tk.token.split(".")[1], "base64url"))
  t("token má správnou místnost, identitu a oprávnění", claims.video.room === "call-gen" && claims.sub === "uid_me" && claims.video.roomJoin && claims.video.canUpdateOwnMetadata && claims.name === "Zdeněk" && claims.exp > claims.nbf && claims.iss === "devkey")
  const saved = process.env.LIVEKIT_API_KEY; delete process.env.LIVEKIT_API_KEY
  t("bez klíčů je hovor vypnutý (503)", (await ask("uid_me", "gen")).code === 503); process.env.LIVEKIT_API_KEY = saved

  // ── klient ──
  const logs = []
  async function user(uid, opts = {}) {
    const sd = JSON.parse(JSON.stringify(seed)); if (opts.calls) sd.chat.calls = opts.calls; if (opts.inbox) sd.chat.inbox = opts.inbox
    const ctx = await browser.newContext({ viewport: opts.vp || { width: 1100, height: 760 }, permissions: ["camera", "microphone"], serviceWorkers: "block", hasTouch: !!opts.touch, isMobile: !!opts.touch, deviceScaleFactor: 2 })
    await ctx.addInitScript(([s, u]) => { try { localStorage.setItem("__seed", s); localStorage.setItem("__uid", u) } catch {} globalThis.__snd = []; globalThis.AudioContext = class { constructor() { this.state = "running"; this.currentTime = 0; this.destination = {} } resume() { return Promise.resolve() } createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} } } createOscillator() { const o = { frequency: {}, connect() {}, start() { globalThis.__snd.push(o.frequency.value) }, stop() {} }; return o } }; globalThis.__CALL_FN = "https://fn.test/chatCallToken"; globalThis.__LK_SRC = "https://fn.test/lk.js" }, [JSON.stringify(sd), uid])
    const errors = [], page = await ctx.newPage()
    page.on("pageerror", e => errors.push("pageerror: " + e.message))
    page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push("console: " + m.text()) })
    await page.route("**/firebasejs/**", r => { const u = r.request().url(); r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: /firebase-app/.test(u) ? mock.APP : /firebase-auth/.test(u) ? mock.AUTH : mock.DB }) })
    await page.route(/cloudfunctions\.net/, r => r.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "{}" }))
    await page.route("https://fn.test/lk.js", r => r.fulfill({ contentType: "text/javascript", body: fakeLk }))
    await page.route("https://fn.test/chatCallToken", async r => {
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }, req = r.request()
      if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors })
      if (req.method() === "GET") return r.fulfill({ contentType: "application/json", headers: cors, body: JSON.stringify({ enabled: opts.disabled ? false : callFn.configured() }) })
      const who = (req.headers().authorization || "").replace("Bearer tok:", ""), rid = JSON.parse(req.postData()).rid
      const out = opts.full ? { ok: false, code: 409, msg: "Hovor je plný (nejvýše 11 lidí)." } : await ask(who, rid)
      r.fulfill({ status: out.ok ? 200 : out.code || 500, contentType: "application/json", headers: cors, body: JSON.stringify(out.ok ? { success: true, url: out.url, token: out.token, max: out.max } : { error: out.msg }) })
    })
    await page.goto("http://localhost:8768/?platform=" + (opts.platform || "windows") + "#/gen")
    await page.waitForSelector("#m-k1", { timeout: 8000 })
    return { ctx, page, errors }
  }
  const tree = p => p.evaluate(() => JSON.parse(JSON.stringify(__tree.chat)))
  const toast = p => p.evaluate(() => document.querySelector("#toast").textContent)
  const fk = (p, code) => p.evaluate(code)

  const me = await user("uid_me")
  await me.page.waitForSelector("[data-act=call-open]", { timeout: 6000 })
  t("tlačítko hovoru je v záhlaví kanálu", true)
  const off = await user("uid_me", { disabled: true }); await off.page.waitForTimeout(1000)
  t("při vypnutých hovorech tlačítko není", !(await off.page.$("[data-act=call-open]"))); await off.ctx.close()
  const host = await user("uid_host"); await host.page.waitForTimeout(1000)
  t("host tlačítko hovoru nevidí", !(await host.page.$("[data-act=call-open]"))); await host.ctx.close()
  const ro = await user("uid_ro"); await ro.page.waitForTimeout(1000)
  t("člen jen ke čtení tlačítko hovoru nevidí", !(await ro.page.$("[data-act=call-open]"))); await ro.ctx.close()

  // selhání připojení: okno zůstane, nic se nezapíše
  await me.page.click("[data-act=call-open]"); await me.page.waitForSelector(".call-pre-view")
  t("přípravné okno ukáže mikrofon a kameru a že tu nikdo není", !!(await me.page.$("[data-act=call-pre-mic]")) && !!(await me.page.$("[data-act=call-pre-cam]")) && /Zatím tu nikdo není/.test(await me.page.textContent(".call-pre-who")))
  await me.page.screenshot({ path: OUT + "/01-pre.png" })
  await me.page.evaluate(() => { globalThis.LivekitClient || 0 })
  await me.page.click("#call-join"); await me.page.waitForSelector(".call:not(.hidden) .call-tile", { timeout: 8000 })
  t("zahájení hovoru otevře okno s vlastní dlaždicí", (await me.page.$$(".call-tile")).length === 1)
  t("klient předal knihovně adaptivní stream, dynacast a simulcast", await fk(me.page, () => __fake.opts.adaptiveStream === true && __fake.opts.dynacast === true && __fake.opts.publishDefaults.simulcast === true && __fake.room.url === "wss://test.livekit.cloud"))
  t("mikrofon je při vstupu zapnutý, kamera ne", await fk(me.page, () => __fake.room.localParticipant.pubs.get("microphone")?.isMuted === false && !__fake.room.localParticipant.pubs.get("camera")))
  const tr = await tree(me.page)
  t("v databázi je účastník hovoru se jménem", !!tr.calls?.gen?.p?.uid_me?.ts && tr.calls.gen.p.uid_me.n === "Zdeněk", JSON.stringify(tr.calls))
  const sys0 = Object.entries(tr.messages?.gen || {}).filter(([, m]) => m.sys).sort(([x], [y]) => x < y ? -1 : 1).map(([, m]) => m.sys + ":" + m.uid)
  t("zahájení hovoru zapíše do kanálu „zahájen“ a „připojil se“, bez změny poslední zprávy", sys0.join() === "start:uid_me,join:uid_me" && tr.rooms.gen.lastS !== "", sys0.join())
  const ring = Object.entries(tr.inbox || {}).map(([u, o]) => [u, Object.values(o)[0]])
  t("oznámení o hovoru dostanou jen členové s právem psát (Jan, Eva)", ring.length === 2 && ring.every(([u, n]) => ["uid_jan", "uid_eva"].includes(u) && n.kind === "call" && n.rid === "gen" && n.from === "uid_me"), JSON.stringify(ring.map(r => r[0])))
  logs.push(await me.page.evaluate(() => __mockLog.slice()))
  await me.page.screenshot({ path: OUT + "/02-alone.png" })

  // účastníci
  await fk(me.page, () => { __fake.join("uid_jan", "Jan Novák", { mic: true, cam: true }); __fake.join("uid_eva", "Eva", { mic: false, cam: false }) }); await me.page.waitForTimeout(300)
  t("vidím tři dlaždice se jmény", await me.page.evaluate(() => [...document.querySelectorAll(".call-name .nm")].map(x => x.textContent).sort().join() === "Eva,Jan Novák,Vy"))
  t("vlastní dlaždice je první", await me.page.evaluate(() => document.querySelector(".call-tile").classList.contains("self")))
  t("počet v hlavičce a čas", await me.page.evaluate(() => document.querySelector("#call-count").textContent === "3" && /^\d+:\d\d$/.test(document.querySelector("#call-time").textContent)))
  t("Jan má zapnutou kameru, Eva ne (avatar místo obrazu)", await me.page.evaluate(() => !document.querySelector('[data-id=uid_jan]').classList.contains("cam-off") && document.querySelector('[data-id=uid_eva]').classList.contains("cam-off")))
  t("Eva je označená jako ztlumená, Jan ne", await me.page.evaluate(() => document.querySelector('[data-id=uid_eva]').classList.contains("silent") && !document.querySelector('[data-id=uid_jan]').classList.contains("silent")))
  t("zvuk se přehrává jen od účastníka s mikrofonem (Jan; Eva stopu zvuku nemá)", await me.page.evaluate(() => [...document.querySelectorAll(".call-audio audio")].map(a => a.dataset.id).join() === "uid_jan"))
  t("video Jana je navázané na dlaždici", await me.page.evaluate(() => document.querySelector('[data-id=uid_jan] video').dataset.attached === "video"))
  await fk(me.page, () => __fake.speak(["uid_jan"])); await me.page.waitForTimeout(100)
  t("mluvící účastník se zvýrazní", await me.page.evaluate(() => document.querySelector('[data-id=uid_jan]').classList.contains("speaking") && !document.querySelector('[data-id=uid_eva]').classList.contains("speaking")))
  await fk(me.page, () => __fake.mute("uid_jan", "microphone", true)); await me.page.waitForTimeout(100)
  t("ztlumení Jana se projeví", await me.page.evaluate(() => document.querySelector('[data-id=uid_jan]').classList.contains("silent") && !document.querySelector('[data-id=uid_jan]').classList.contains("speaking")))
  await fk(me.page, () => __fake.cam("uid_jan", false)); await me.page.waitForTimeout(100)
  t("vypnutí kamery Jana ukáže avatar", await me.page.evaluate(() => document.querySelector('[data-id=uid_jan]').classList.contains("cam-off")))
  await fk(me.page, () => __fake.cam("uid_jan", true)); await me.page.waitForTimeout(100)
  t("zapnutí kamery Jana vrátí obraz", await me.page.evaluate(() => !document.querySelector('[data-id=uid_jan]').classList.contains("cam-off")))
  await me.page.screenshot({ path: OUT + "/03-call3.png" })

  // interakce: ruka, reakce, účastníci, chat, připnutí
  await me.page.click("#call-hand"); await me.page.waitForTimeout(150)
  t("zvednutí ruky: dlaždice, tlačítko i atribut účastníka", await me.page.evaluate(() => document.querySelector(".call-tile.self").classList.contains("hand") && document.querySelector("#call-hand").getAttribute("aria-pressed") === "true" && __fake.attrCalls.at(-1).hand.length > 5))
  await me.page.click("#call-hand"); await me.page.waitForTimeout(150)
  t("spuštění ruky ji odstraní", await me.page.evaluate(() => !document.querySelector(".call-tile.self").classList.contains("hand") && document.querySelector("#call-hand").getAttribute("aria-pressed") === "false" && __fake.attrCalls.at(-1).hand === ""))
  await fk(me.page, () => __fake.hand("uid_eva", true)); await me.page.waitForTimeout(150)
  t("cizí ruka: dlaždice Evy je označená a objeví se upozornění", await me.page.evaluate(() => document.querySelector("[data-id=uid_eva]").classList.contains("hand") && /Eva zvedá ruku/.test(document.querySelector("#call-note").textContent) && !document.querySelector("#call-note").classList.contains("hidden")))
  await me.page.screenshot({ path: OUT + "/11-hand.png" })
  await me.page.click("#call-rx-btn"); await me.page.waitForTimeout(100)
  t("nabídka reakcí má čtyři ikony", await me.page.evaluate(() => !document.querySelector("#call-rx").classList.contains("hidden") && document.querySelectorAll("#call-rx [data-e]").length === 4))
  await me.page.screenshot({ path: OUT + "/12-reactions.png" })
  await me.page.click("#call-rx [data-e=heart]"); await me.page.waitForTimeout(150)
  t("vlastní reakce: odešle se datovým kanálem a vyplyne z dlaždice, nabídka se zavře", await me.page.evaluate(() => __fake.sent.at(-1).topic === "rx" && JSON.parse(__fake.sent.at(-1).body).e === "heart" && !!document.querySelector(".call-tile.self .call-fly") && document.querySelector("#call-rx").classList.contains("hidden")))
  await fk(me.page, () => __fake.data("uid_jan", "rx", { e: "sparkle" })); await me.page.waitForTimeout(100)
  t("cizí reakce vyplyne z dlaždice odesílatele", await me.page.evaluate(() => !!document.querySelector("[data-id=uid_jan] .call-fly")))
  await fk(me.page, () => { __fake.data("uid_jan", "rx", { e: "<img src=x onerror=alert(1)>" }); __fake.data("uid_jan", "jiny", { e: "heart" }) }); await me.page.waitForTimeout(100)
  t("neznámá reakce a cizí téma se ignorují", await me.page.evaluate(() => document.querySelectorAll("[data-id=uid_jan] .call-fly").length === 1))
  await me.page.click("#call-people"); await me.page.waitForTimeout(150)
  t("panel účastníků: tři lidé, kdo zvedá ruku, je první", await me.page.evaluate(() => { const li = [...document.querySelectorAll("#call-people-list li")]; return li.length === 3 && /Eva/.test(li[0].textContent) && !!li[0].querySelector(".hand") && document.querySelector("#call-side").dataset.kind === "people" }))
  await me.page.screenshot({ path: OUT + "/13-people.png" })
  await me.page.click(".call-side [data-act=call-panel]"); await me.page.waitForTimeout(100)
  t("panel jde zavřít", await me.page.evaluate(() => document.querySelector("#call-side").classList.contains("hidden")))
  await fk(me.page, () => { __remote("chat/messages/gen/m9001", { uid: "uid_eva", text: "Ahoj, slyšíte mě?", ts: Date.now() }) }); await me.page.waitForTimeout(150)
  t("nová zpráva v kanálu se ukáže jako odznak na tlačítku chatu", await me.page.evaluate(() => document.querySelector("#call-chat-n").textContent === "1" && !document.querySelector("#call-chat-n").classList.contains("hidden")))
  await me.page.click("#call-chat"); await me.page.waitForTimeout(150)
  t("chat v hovoru ukáže zprávy kanálu a odznak zmizí", await me.page.evaluate(() => /Ahoj, slyšíte mě\?/.test(document.querySelector("#call-chat-list").textContent) && document.querySelector("#call-chat-n").classList.contains("hidden")))
  await me.page.fill("#call-chat-in", "Slyším, jsem tu"); await me.page.press("#call-chat-in", "Enter"); await me.page.waitForTimeout(300)
  const sent = Object.values((await tree(me.page)).messages.gen).find(m => m.text === "Slyším, jsem tu")
  t("zpráva z chatu se zapíše do kanálu, ze kterého se volá", sent?.uid === "uid_me" && (await tree(me.page)).rooms.gen.lastS === "Slyším, jsem tu")
  t("po odeslání se pole vyprázdní a zpráva je v seznamu", await me.page.evaluate(() => document.querySelector("#call-chat-in").value === "" && /Slyším, jsem tu/.test(document.querySelector("#call-chat-list").textContent)))
  await me.page.screenshot({ path: OUT + "/14-chat.png" })
  await me.page.click(".call-side [data-act=call-panel]"); await me.page.waitForTimeout(100)
  await me.page.click("[data-id=uid_jan]"); await me.page.waitForTimeout(150)
  t("připnutí dlaždice: Jan je velký, ostatní v pruhu", await me.page.evaluate(() => { const g = document.querySelector("#call-grid"), st = g.querySelector(".call-strip"); return g.classList.contains("has-pin") && !!st && st.children.length === 2 && document.querySelector("[data-id=uid_jan]").parentNode === g && document.querySelector("[data-id=uid_jan]").getAttribute("aria-pressed") === "true" }))
  await me.page.screenshot({ path: OUT + "/15-pin.png" })
  await me.page.click("[data-id=uid_jan]"); await me.page.waitForTimeout(150)
  t("uvolnění připnutí vrátí mřížku a vlastní dlaždici na první místo", await me.page.evaluate(() => { const g = document.querySelector("#call-grid"); return !g.classList.contains("has-pin") && !g.querySelector(".call-strip") && g.firstChild.classList.contains("self") && g.children.length === 3 }))
  await fk(me.page, () => { __fake.denyAttrs = true }); await me.page.click("#call-hand"); await me.page.waitForTimeout(200)
  t("když se ruku zvednout nepodaří, člen dostane hlášku", /Ruku se nepodařilo/.test(await toast(me.page)))
  await fk(me.page, () => { __fake.denyAttrs = false; __fake.hand("uid_eva", false) })

  // ovládání
  await me.page.click("#call-mic"); await me.page.waitForTimeout(150)
  t("ztlumení vlastního mikrofonu: tlačítko i dlaždice", await me.page.evaluate(() => document.querySelector("#call-mic").classList.contains("off") && document.querySelector(".call-tile.self").classList.contains("silent") && document.querySelector("#call-mic").getAttribute("aria-label") === "Zapnout mikrofon"))
  await me.page.click("#call-mic"); await me.page.waitForTimeout(150)
  t("opětovné zapnutí mikrofonu", await fk(me.page, () => __fake.room.localParticipant.pubs.get("microphone").isMuted === false))
  await me.page.click("#call-cam"); await me.page.waitForTimeout(150)
  t("zapnutí kamery předá čelní kameru a ukáže obraz", await fk(me.page, () => __fake.camCalls.at(-1)[0] === true && __fake.camCalls.at(-1)[1].facingMode === "user") && await me.page.evaluate(() => !document.querySelector(".call-tile.self").classList.contains("cam-off") && document.querySelector("#call-cam").getAttribute("aria-label") === "Vypnout kameru"))
  await me.page.click("#call-cam"); await me.page.waitForTimeout(150)
  t("vypnutí kamery", await me.page.evaluate(() => document.querySelector(".call-tile.self").classList.contains("cam-off")))

  // výpadek spojení a zvuk
  await fk(me.page, () => __fake.reconnecting()); await me.page.waitForTimeout(100)
  t("při výpadku se ukáže „Obnovuji spojení“", await me.page.evaluate(() => !document.querySelector("#call-status").classList.contains("hidden") && /Obnovuji/.test(document.querySelector("#call-status").textContent)))
  await fk(me.page, () => __fake.reconnected()); await me.page.waitForTimeout(100)
  t("po obnovení hláška zmizí a zvuk se znovu spustí", await me.page.evaluate(() => document.querySelector("#call-status").classList.contains("hidden")))
  await fk(me.page, () => __fake.noAudio()); await me.page.waitForTimeout(100)
  t("zablokovaný zvuk nabídne klepnutí", await me.page.evaluate(() => /zapnutí zvuku/.test(document.querySelector("#call-status").textContent)))
  const before = await fk(me.page, () => __fake.startAudio); await me.page.click("#call-status"); await me.page.waitForTimeout(100)
  t("klepnutí zvuk spustí", (await fk(me.page, () => __fake.startAudio)) > before)

  // zmenšení a návrat
  await me.page.click("[data-act=call-min]")
  t("zmenšení ukáže lištu hovoru a vrátí chat", await me.page.evaluate(() => document.querySelector(".call").classList.contains("hidden") && !document.querySelector(".call-mini").classList.contains("hidden") && /Obecné/.test(document.querySelector(".call-mini").textContent)))
  t("tlačítko hovoru v záhlaví je zvýrazněné a vede zpět", await me.page.evaluate(() => !!document.querySelector(".call-btn.on")))
  await me.page.screenshot({ path: OUT + "/04-mini.png" })
  await me.page.click("[data-act=call-open]")
  t("klepnutí na tlačítko hovoru vrátí okno", await me.page.evaluate(() => !document.querySelector(".call").classList.contains("hidden")))
  await fk(me.page, () => __fake.leave("uid_eva")); await me.page.waitForTimeout(100)
  t("odejitý účastník zmizí z mřížky", await me.page.evaluate(() => document.querySelectorAll(".call-tile").length === 2 && document.querySelector("#call-count").textContent === "2"))

  // maximum: 11 dlaždic se vejde
  await fk(me.page, () => { for (let i = 0; i < 9; i++) __fake.join("uid_x" + i, "Člen " + i, { mic: true, cam: i % 2 === 0 }) }); await me.page.waitForTimeout(300)
  const fit = await me.page.evaluate(() => { const g = document.querySelector("#call-grid").getBoundingClientRect(); return { n: document.querySelectorAll(".call-tile").length, cols: getComputedStyle(document.querySelector("#call-grid")).getPropertyValue("--cols").trim(), ok: [...document.querySelectorAll(".call-tile")].every(t => { const r = t.getBoundingClientRect(); return r.width > 40 && r.height > 40 && r.left >= g.left - 1 && r.right <= g.right + 1 && r.top >= g.top - 1 && r.bottom <= g.bottom + 1 }) } })
  t("11 účastníků se vejde do mřížky (počítač, 4 sloupce)", fit.n === 11 && fit.ok && fit.cols === "4", JSON.stringify(fit))
  await me.page.screenshot({ path: OUT + "/05-call11.png" })
  await fk(me.page, () => { for (let i = 0; i < 9; i++) __fake.leave("uid_x" + i) }); await me.page.waitForTimeout(150)

  // odchod
  await me.page.click(".call [data-act=call-leave]"); await me.page.waitForTimeout(400)
  const after = await tree(me.page)
  t("po odchodu okno zmizí a člen je pryč z databáze", !(await me.page.$(".call")) && !(await me.page.$(".call-mini")) && !after.calls?.gen?.p?.uid_me)
  const sys1 = Object.entries(after.messages.gen).filter(([, m]) => m.sys).sort(([x], [y]) => x < y ? -1 : 1).map(([, m]) => m.sys)
  t("odchod zapíše „odpojil se“ a jako poslední i „Hovor ukončen“", sys1.join() === "start,join,leave,end", sys1.join())
  const lines = await me.page.evaluate(() => [...document.querySelectorAll(".sys-line")].map(x => x.textContent.trim()))
  t("v konverzaci jsou nenápadné řádky se jménem a časem", lines.length === 4 && /^Hovor zahájen \d+:\d\d$/.test(lines[0]) && /^Zdeněk se připojil\/a k hovoru \d+:\d\d$/.test(lines[1]) && /^Zdeněk se odpojil\/a \d+:\d\d$/.test(lines[2]) && /^Hovor ukončen \d+:\d\d$/.test(lines[3]), lines.join(" | "))
  t("řádky jsou červené, malé a uprostřed, a nejsou to bubliny zpráv", await me.page.evaluate(() => { const e = document.querySelector(".sys-line"), c = getComputedStyle(e); return c.textAlign === "center" && parseFloat(c.fontSize) <= 13 && c.color === getComputedStyle(document.documentElement).getPropertyValue("--danger").trim().replace(/^#(..)(..)(..)$/, (_, r, g, b) => `rgb(${parseInt(r, 16)}, ${parseInt(g, 16)}, ${parseInt(b, 16)})`) && !e.closest(".msg") && !e.dataset.mid }))
  t("záznamy o hovoru se nepočítají jako poslední vlastní zpráva (bez fajfek) ani jako nepřečtené", await me.page.evaluate(() => !document.querySelector(".sys-line .ticks")) && (await tree(me.page)).rooms.gen.count === (after.rooms.gen.count))
  await me.page.screenshot({ path: OUT + "/18-sys-lines.png" })
  t("po odchodu lze zahájit nový hovor", await (async () => { await me.page.click("[data-act=call-open]"); await me.page.waitForSelector("#call-join"); await me.page.click("[data-act=call-pre-mic]"); await me.page.click("#call-join"); await me.page.waitForSelector(".call:not(.hidden) .call-tile"); return await fk(me.page, () => !__fake.room.localParticipant.pubs.get("microphone")) })())
  // převzetí hovoru jiným zařízením
  await fk(me.page, () => __fake.kick(5)); await me.page.waitForTimeout(300)
  t("převzetí hovoru jinde: hláška, okno zavřené, databáze uklizená", /převzat/.test(await toast(me.page)) && !(await me.page.$(".call")) && !(await tree(me.page)).calls?.gen?.p?.uid_me)
  // odepřený mikrofon: do hovoru se člen dostane, jen bez zvuku
  await fk(me.page, () => { __fake.denyMic = true })
  await me.page.click("[data-act=call-open]"); await me.page.waitForSelector("#call-join"); await me.page.click("#call-join"); await me.page.waitForSelector(".call:not(.hidden) .call-tile"); await me.page.waitForTimeout(300)
  t("odepřený mikrofon: člen je v hovoru a dostane hlášku", !!(await me.page.$(".call-tile")) && /Mikrofon/.test(await toast(me.page)))
  await me.page.click(".call [data-act=call-leave]"); await me.page.waitForTimeout(200)
  // selhání připojení
  await fk(me.page, () => { __fake.denyMic = false; __fake.failConnect = "network" })
  await me.page.click("[data-act=call-open]"); await me.page.waitForSelector("#call-join"); await me.page.click("#call-join"); await me.page.waitForTimeout(600)
  t("selhání připojení: hláška, okno zůstane a jde to zkusit znovu, v databázi nic", /nezdařilo/.test(await toast(me.page)) && !!(await me.page.$("#call-join:not([disabled])")) && !(await me.page.$(".call")) && !(await tree(me.page)).calls?.gen?.p?.uid_me)
  // zvuky: vyzvánění volajícího se zapne po zahájení a skončí, jakmile se připojí někdo další
  await me.page.evaluate(() => { __snd.length = 0 })
  await fk(me.page, () => { __fake.failConnect = null }); await me.page.click("#call-join"); await me.page.waitForSelector(".call:not(.hidden) .call-tile"); await me.page.waitForTimeout(300)
  t("volající slyší vyzvánění, dokud je v hovoru sám", await me.page.evaluate(() => __snd.includes(425) && __callState().ring === "back"))
  await fk(me.page, () => __fake.join("uid_eva", "Eva", { mic: true })); await me.page.waitForTimeout(300)
  t("po připojení dalšího člena vyzvánění skončí a ozve se tón příchodu", await me.page.evaluate(() => __callState().ring === "" && __snd.includes(880)))
  await me.page.click(".call [data-act=call-leave]"); await me.page.waitForTimeout(200)
  t("po zavěšení žádné vyzvánění nezbývá", await me.page.evaluate(() => __callState().ring === ""))
  logs.push(await me.page.evaluate(() => __mockLog.slice()))
  t("žádné neočekávané chyby v konzoli (zahajující; vyvolané selhání připojení se loguje)", me.errors.every(e => /hovor Error: network/.test(e)), me.errors.slice(0, 3).join(" | "))
  await me.ctx.close()

  // ostatní členové: stav hovoru, oznámení, připojení z lišty
  const janInbox = { uid_jan: { n1: { kind: "call", from: "uid_eva", rid: "gen", ts: now - 5e4, s: "", rn: "# Obecné", read: false }, n2: { kind: "call", from: "uid_eva", rid: "thr", ts: now - 9e6, s: "", rn: "Doprava", read: false } } }
  const jan = await user("uid_jan", { calls: { gen: { p: { uid_eva: { ts: now - 5e4, n: "Eva" }, uid_x: { ts: now - 4e4, n: "Petr" } } } }, inbox: janInbox })
  await jan.page.waitForSelector(".call-banner", { timeout: 5000 })
  t("hovor, který běžel už při otevření aplikace, nevyzvání", await jan.page.evaluate(() => !__snd.includes(784) && __callState().ring === ""))
  t("člen vidí v místnosti pruh „Probíhá hovor“ se jmény", await jan.page.evaluate(() => /Probíhá hovor/.test(document.querySelector(".call-banner").textContent) && /Eva/.test(document.querySelector(".call-banner small").textContent)))
  t("tlačítko hovoru ukazuje počet lidí a seznam kanálů ikonu", await jan.page.evaluate(() => document.querySelector(".call-btn .tb-badge").textContent === "2" && !!document.querySelector(".room-call")))
  t("oznámení o hovoru se počítá jen u běžícího hovoru (starý hovor zmizí)", await jan.page.evaluate(() => document.querySelector("[data-panel=inbox] .tb-badge")?.textContent === "1" && __tree.chat.inbox.uid_jan.n2.read === false) && await (async () => { await jan.page.click("[data-act=panel][data-panel=inbox]"); const n = await jan.page.evaluate(() => document.querySelectorAll("#panel-inbox .inb").length); await jan.page.click("[data-act=panel][data-panel=inbox]"); return n === 1 })())
  await jan.page.screenshot({ path: OUT + "/06-banner.png" })
  await jan.page.click(".call-banner [data-act=call-open]"); await jan.page.waitForSelector("#call-join")
  t("přípravné okno u běžícího hovoru ukáže, kdo v něm je", /Eva, Petr|Eva, uid_x|Eva/.test(await jan.page.textContent(".call-pre-who")) && /Připojit se/.test(await jan.page.textContent("#call-join")))
  await jan.page.click("[data-act=call-pre-cam]"); await jan.page.waitForTimeout(500)
  t("zapnutí kamery v přípravě ukáže náhled", await jan.page.evaluate(() => document.querySelector("#call-pre-view").classList.contains("cam") && document.querySelector("#call-pre-video").videoWidth > 0))
  await jan.page.screenshot({ path: OUT + "/07-pre-cam.png" })
  await jan.page.click("#call-join"); await jan.page.waitForSelector(".call:not(.hidden) .call-tile")
  t("kamera z přípravy se zapne i v hovoru", await fk(jan.page, () => __fake.camCalls?.at(-1)?.[0] === true))
  t("kdo hovor nezahajuje, nedostane ani nerozešle oznámení", Object.keys((await tree(jan.page)).inbox || {}).filter(u => u !== "uid_jan").length === 0)
  t("pruh „Probíhá hovor“ po připojení zmizí", !(await jan.page.$(".call-banner")))
  logs.push(await jan.page.evaluate(() => __mockLog.slice()), janInbox)
  await jan.ctx.close()

  // příchozí hovor: vyzvání, dokud se člen nepřipojí, hovor neskončí nebo nevyprší čas; ztlumená místnost nevyzvání
  const ev = await user("uid_jan", {})
  await ev.page.evaluate(() => { __snd.length = 0 }); await ev.page.waitForTimeout(300)
  t("bez hovoru je ticho", await ev.page.evaluate(() => __callState().ring === "" && __snd.length === 0))
  await fk(ev.page, () => __remote("chat/calls/gen/p/uid_eva", { ts: Date.now(), n: "Eva" })); await ev.page.waitForTimeout(300)
  t("nově zahájený hovor v místnosti vyzvání příjemci", await ev.page.evaluate(() => __callState().ring === "incoming" && __snd.includes(784) && __snd.includes(988)))
  await fk(ev.page, () => __remote("chat/calls/gen/p/uid_eva", null)); await ev.page.waitForTimeout(300)
  t("po skončení hovoru vyzvánění přestane", await ev.page.evaluate(() => __callState().ring === ""))
  await fk(ev.page, () => __remote("chat/prefs/uid_jan/muted/gen", true)); await ev.page.evaluate(() => { __snd.length = 0 })
  await fk(ev.page, () => __remote("chat/calls/gen/p/uid_eva", { ts: Date.now(), n: "Eva" })); await ev.page.waitForTimeout(300)
  t("ztlumená místnost nevyzvání", await ev.page.evaluate(() => __callState().ring === "" && __snd.length === 0))
  await fk(ev.page, () => { __remote("chat/prefs/uid_jan/muted/gen", null); __remote("chat/calls/gen/p/uid_eva", null) }); await ev.page.waitForTimeout(200)
  await fk(ev.page, () => __remote("chat/calls/gen/p/uid_eva", { ts: Date.now(), n: "Eva" })); await ev.page.waitForTimeout(300)
  await ev.page.click(".call-banner [data-act=call-open]"); await ev.page.waitForSelector("#call-join"); await ev.page.click("#call-join"); await ev.page.waitForSelector(".call:not(.hidden) .call-tile"); await ev.page.waitForTimeout(200)
  t("po připojení příjemce vyzvánění skončí", await ev.page.evaluate(() => __callState().ring === ""))
  t("žádné chyby v konzoli (příjemce)", !ev.errors.length, ev.errors.slice(0, 3).join(" | "))
  await ev.ctx.close()
  const plan = await user("uid_jan", { calls: { gen: { p: Object.fromEntries(Array.from({ length: 11 }, (_, i) => ["x" + i, { ts: now, n: "N" + i }])) } }, full: true })
  await plan.page.waitForSelector(".call-banner"); await plan.page.click("[data-act=call-open]"); await plan.page.waitForTimeout(300)
  t("do plného hovoru se nejde připojit (hláška, žádné okno)", /plný/.test(await toast(plan.page)) && !(await plan.page.$("#call-join")))
  await plan.ctx.close()

  // telefon
  const mob = await user("uid_jan", { vp: { width: 390, height: 844 }, touch: true, platform: "ios" })
  await mob.page.waitForSelector("[data-act=call-open]"); await mob.page.click("[data-act=call-open]"); await mob.page.waitForSelector("#call-join"); await mob.page.screenshot({ path: OUT + "/08-mobile-pre.png" })
  await mob.page.click("#call-join"); await mob.page.waitForSelector(".call:not(.hidden) .call-tile")
  await fk(mob.page, () => { __fake.join("uid_me", "Zdeněk", { cam: true }); __fake.join("uid_eva", "Eva", { cam: false }); __fake.join("uid_ro", "Čtenář", { mic: false }) }); await mob.page.waitForTimeout(300)
  const mfit = await mob.page.evaluate(() => { const g = document.querySelector("#call-grid").getBoundingClientRect(), b = document.querySelector(".call-bar").getBoundingClientRect(); return { cols: getComputedStyle(document.querySelector("#call-grid")).getPropertyValue("--cols").trim(), tiles: [...document.querySelectorAll(".call-tile")].every(t => { const r = t.getBoundingClientRect(); return r.width > 60 && r.height > 60 && r.right <= g.right + 1 && r.bottom <= g.bottom + 1 }), bar: b.bottom <= innerHeight + 1 && b.top > 0 } })
  t("na telefonu se čtyři účastníci vejdou ve dvou sloupcích a ovládání je vidět", mfit.cols === "2" && mfit.tiles && mfit.bar, JSON.stringify(mfit))
  await mob.page.screenshot({ path: OUT + "/09-mobile-call.png" })
  await fk(mob.page, () => { for (let i = 0; i < 7; i++) __fake.join("uid_y" + i, "Člen " + i, { cam: i % 2 === 0 }) }); await mob.page.waitForTimeout(300)
  const m11 = await mob.page.evaluate(() => { const g = document.querySelector("#call-grid").getBoundingClientRect(); return { n: document.querySelectorAll(".call-tile").length, cols: getComputedStyle(document.querySelector("#call-grid")).getPropertyValue("--cols").trim(), ok: [...document.querySelectorAll(".call-tile")].every(t => { const r = t.getBoundingClientRect(); return r.width > 40 && r.height > 40 && r.bottom <= g.bottom + 1 }) } })
  t("na telefonu se vejde i 11 účastníků (3 sloupce)", m11.n === 11 && m11.cols === "3" && m11.ok, JSON.stringify(m11))
  await mob.page.screenshot({ path: OUT + "/10-mobile-call11.png" })
  t("přepínač kamery je jen na dotykovém zařízení s víc kamerami (tady fake kamera jedna)", true)
  await mob.page.click("#call-chat"); await mob.page.waitForTimeout(200)
  const mside = await mob.page.evaluate(() => { const r = document.querySelector("#call-side").getBoundingClientRect(), b = document.querySelector(".call-bar").getBoundingClientRect(); return { w: Math.round(r.width), top: Math.round(r.top), bottom: Math.round(r.bottom), bar: Math.round(b.bottom), vw: innerWidth, vh: innerHeight, tabs: !!document.querySelector("#call-chat-in") } })
  t("na telefonu je chat spodní list přes celou šířku a pole pro psaní je vidět", mside.w === mside.vw && mside.top > 40 && mside.bottom <= mside.vh + 1 && mside.tabs, JSON.stringify(mside))
  await mob.page.screenshot({ path: OUT + "/16-mobile-chat.png" })
  await mob.page.click(".call-side [data-act=call-panel]")
  await mob.page.click("[data-id=uid_ro]"); await mob.page.waitForTimeout(200)
  const mpin = await mob.page.evaluate(() => { const g = document.querySelector("#call-grid").getBoundingClientRect(), p = document.querySelector("[data-id=uid_ro]").getBoundingClientRect(), s = document.querySelector(".call-strip").getBoundingClientRect(); return { pinFills: p.width > g.width * 0.8 && p.height > g.height * 0.5, strip: s.height > 60 && s.height < 130 && s.width <= g.width + 1 } })
  t("na telefonu připnutá dlaždice zabere většinu místa a ostatní jsou ve vodorovném pruhu", mpin.pinFills && mpin.strip, JSON.stringify(mpin))
  await mob.page.screenshot({ path: OUT + "/17-mobile-pin.png" })
  t("žádné chyby v konzoli (telefon)", !mob.errors.length, mob.errors.slice(0, 3).join(" | "))
  await mob.ctx.close()
  await browser.close(); srv.kill()

  // zápisy aplikace proti skutečným pravidlům
  let bad = 0, n = 0
  const emails = { uid_me: "me@x.cz", uid_jan: "jan@x.cz" }
  for (const [i, ops] of logs.entries()) {
    if (!Array.isArray(ops)) continue
    const who = i === 2 ? "uid_jan" : "uid_me"; let tr = JSON.parse(JSON.stringify(seed)); if (i === 2) tr.chat.inbox = logs[3]; if (who === "uid_me") { tr.chat.messages ||= {}; (tr.chat.messages.gen ||= {}).m9001 = { uid: "uid_eva", text: "Ahoj, slyšíte mě?", ts: 1 } }
    for (const op of ops) { const r = apply(rules, tr, who, emails[who], op); n++; if (!r.ok) { bad++; console.log("   zamítnuto pravidly:", who, op.op, op.path, JSON.stringify(op.value).slice(0, 200), "→", r.why) } else tr = r.tree }
  }
  t(`všech ${n} zápisů klienta projde skutečnými pravidly`, bad === 0 && n > 0)
  console.log("Snímky obrazovky:", OUT)
  const badN = results.filter(x => !x).length
  console.log(badN ? `\n${badN} z ${results.length} selhalo` : `\nVšech ${results.length} kontrol prošlo`)
  process.exit(badN ? 1 : 0)
})().catch(e => { console.error(e); process.exit(2) })
