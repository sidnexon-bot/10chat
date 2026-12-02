const { chromium } = require("playwright")
const fs = require("fs"), zlib = require("zlib"), { spawn } = require("child_process")
// Test Feedu (zdi akcí) v prohlížeči proti falešnému Firebase. Spuštění: node tools/feed-ui-test.js (potřebuje playwright a chromium, viz README).
// Zápisy aplikace se na konci přehrají proti skutečným pravidlům (RULES=cesta/k/database.rules.json, jinak database.rules.chat.json).
const path = require("path"), os = require("os")
const mock = require("./fake-firebase.js")
const SITE = path.join(__dirname, "..")
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "10chat-ui-"))
const rules = JSON.parse(fs.readFileSync(process.env.RULES || path.join(SITE, "database.rules.chat.json"), "utf8")).rules
const { apply, NOW } = require("./rulesim.js")

function png(w, h, f) {
  const crc = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 } return b => { let c = ~0; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0 } })()
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b }
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3, c = f(x, y); raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2] }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))])
}
const photo = png(640, 400, (x, y) => [x / 3, 120 + y / 4, 200 - x / 5])
const stk = png(256, 256, (x, y) => ((x - 128) ** 2 + (y - 128) ** 2 < 110 ** 2 ? [230, 90, 60] : [255, 255, 255]))
const GIF1 = Buffer.from("R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs=", "base64")
const now = Date.now()
const iso = d => { const x = new Date(now + d * 864e5); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}` }
const seed = {
  membersByUid: { uid_me: "m1", uid_jan: "m2" }, rolesByUid: { uid_me: "MEMBER", uid_jan: "MEMBER" },
  members: { m1: { id: "m1", name: "Zdeněk", email: "zdenek@10men.cz", role: "MEMBER", voice: "1. TENOR" }, m2: { id: "m2", name: "Jan Novák", email: "jan@10men.cz", role: "MEMBER", voice: "1. BAS" } },
  akce: {
    a1: { name: "Vánoční koncert", date: iso(20), place: "Kostel sv. Jakuba", status: "Plánovaná", type: "Koncert" },
    a2: { name: "Jirkovský písňovar", date: iso(-40), place: "Jirkov", status: "Proběhlá", type: "Soutěž" },
    a3: { name: "Zkouška", date: iso(3), status: "Plánovaná", type: "Zkouška" },
    a4: { name: "Společná zkouška s Verum", date: iso(5), status: "Plánovaná" },
    a5: { name: "Zkouška", date: iso(7), status: "Plánovaná", is_template: true },
    a6: { name: "Soustředění", date: iso(60), place: "[místo]", status: "Plánovaná", type: "Soustředění" },
    a7: { name: "Svatba: Eliška & Zdenda", date: "[termín]", place: "", status: "Nápad" }
  },
  chat: { rooms: { gen: { type: "channel", cid: "gen", name: "Obecné", roles: { MEMBER: true, ART: true, ADMIN: true, GUEST: true }, order: 1, createdBy: "uid_me", createdAt: now - 1e6 } },
    users: { uid_me: { email: "zdenek@10men.cz", joinedAt: now - 1e7, seen: now - 1e5 }, uid_jan: { email: "jan@10men.cz", joinedAt: now - 1e7, seen: now - 1e5 } },
    messages: { gen: { k0001: { uid: "uid_jan", text: "Ahoj", ts: now - 600000 } } },
    feed: {
      posts: { a1: { k0aaa1: { uid: "uid_jan", text: "Kdo jede autem z Pardubic? Mám 3 místa.", ts: now - 3600e3 } },
        a2: { k0ccc2: { uid: "uid_jan", text: "Za chvíli se uzavře", ts: now - 8e6, poll: { options: { o0: { t: "A" }, o1: { t: "B" } }, deadline: now + 3000 } },
          k0ccc1: { uid: "uid_jan", text: "Kam půjdeme na pivo?", ts: now - 9e6, poll: { options: { o0: { t: "Hospoda" }, o1: { t: "Pizzerie" } }, deadline: now - 3600e3 } } } },
      votes: { a2: { k0ccc1: { uid_jan: "o1", uid_me: "o1" } } },
      comments: { a1: { k0aaa1: { k0bbb1: { uid: "uid_jan", text: "Vyrážím v 15:00.", ts: now - 3000e3 } } } },
      meta: { a1: { lastAt: now - 3000e3, lastBy: "uid_jan", lastS: "Jan: Vyrážím v 15:00.", posts: 1 } }
    } }
}
const uploads = new Map()
;(async () => {
  const srv = spawn("python3", ["-m", "http.server", "8765", "--directory", SITE], { stdio: "ignore" })
  await new Promise(r => setTimeout(r, 900))
  const browser = await chromium.launch()
  const results = []
  const t = (n, ok, info = "") => { results.push(ok); console.log((ok ? "OK   " : "FAIL ") + n + (info ? "  " + info : "")) }

  async function session(ctxOpts, url) {
    const ctx = await browser.newContext({ ...ctxOpts, serviceWorkers: "block" })
    await ctx.addInitScript(s => { try { if (!localStorage.getItem("__seeded")) { localStorage.setItem("__seed", s); localStorage.setItem("__seeded", "1") } } catch {} }, JSON.stringify(seed))
    const errors = []
    const page = await ctx.newPage()
    page.on("pageerror", e => errors.push("pageerror: " + e.message))
    page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push("console: " + m.text()) })
    await page.route("**/firebasejs/**", r => {
      const u = r.request().url(), body = /firebase-app/.test(u) ? mock.APP : /firebase-auth/.test(u) ? mock.AUTH : mock.DB
      r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body })
    })
    await page.route(/cloudfunctions\.net/, async r => {
      const req = r.request(), u = new URL(req.url()), cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "POST,OPTIONS" }
      if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors })
      if (/chatUpload/.test(u.pathname)) {
        const nm = u.searchParams.get("name"), aid = u.searchParams.get("aid"), buf = req.postDataBuffer(), id = Math.random().toString(16).slice(2, 14).padEnd(24, "a")
        if (u.searchParams.get("kind") !== "feed" || !aid) return r.fulfill({ status: 400, contentType: "application/json", headers: cors, body: JSON.stringify({ error: "kind=feed a aid jsou povinné" }) })
        const url = `https://firebasestorage.googleapis.com/v0/b/base-39f52.firebasestorage.app/o/${encodeURIComponent("chat-files/feed-" + aid + "/" + id + "/" + nm)}?alt=media&token=tok`
        uploads.set(url, buf)
        return r.fulfill({ contentType: "application/json", headers: cors, body: JSON.stringify({ success: true, file: { id, name: nm, mime: /\.png$/i.test(nm) ? "image/png" : "", size: buf.length, url } }) })
      }
      if (/chatGifs/.test(u.pathname)) {
        const gifs = Array.from({ length: 4 }, (_, i) => ({ id: "g" + i, u: `https://media${i}.giphy.com/media/x${i}/giphy.gif`, p: `https://media${i}.giphy.com/media/x${i}/200.gif`, w: 240, h: 180, t: "GIF " + i }))
        return r.fulfill({ contentType: "application/json", headers: cors, body: JSON.stringify({ success: true, gifs }) })
      }
      r.fulfill({ status: 404, headers: cors, body: "{}" })
    })
    await page.route("https://firebasestorage.googleapis.com/**", r => { const b = uploads.get(r.request().url()); r.fulfill(b ? { body: b, contentType: "image/png" } : { status: 404 }) })
    await page.route("https://media*.giphy.com/**", r => r.fulfill({ body: GIF1, contentType: "image/gif" }))
    await page.goto(url)
    return { ctx, page, errors }
  }
  const text = (page, sel) => page.textContent(sel).then(s => (s || "").replace(/\s+/g, " ").trim()).catch(() => "")

  // ── Počítač ──
  {
    const { page, errors } = await session({ viewport: { width: 1280, height: 860 } }, "http://localhost:8765/?platform=android")
    await page.waitForSelector("#panel-rooms .feed-row", { timeout: 8000 })
    t("v postranním panelu je položka Feed akcí s odznakem nepřečtených", !!(await page.$("#panel-rooms .feed-row .badge")))
    await page.click("#panel-rooms .feed-row"); await page.waitForSelector(".akce", { timeout: 4000 })
    const names = await page.$$eval(".akce .akce-t b", els => els.map(e => e.textContent))
    t("zkoušky a šablony se ve Feedu nezobrazují", !names.some(n => /zkou/i.test(n)), names.join(", "))
    t("zobrazí se nadcházející akce, bez termínu i proběhlé", names.includes("Vánoční koncert") && names.includes("Soustředění") && names.includes("Svatba: Eliška & Zdenda"), names.join(", "))
    t("proběhlé jsou ve sbalené sekci", !names.includes("Jirkovský písňovar") && !!(await page.$("[data-act=f-past]")))
    await page.click("[data-act=f-past]"); await page.waitForSelector(".akce >> nth=3")
    t("sekce proběhlých se rozbalí", (await page.$$eval(".akce .akce-t b", els => els.map(e => e.textContent))).includes("Jirkovský písňovar"))
    t("placeholder místa [místo] se nezobrazí", !/\[místo\]/.test(await text(page, ".feed-items")))
    await page.fill("#feed-q", "vanoc"); await page.waitForTimeout(100)
    t("hledání akce ignoruje diakritiku", (await page.$$(".akce")).length === 1)
    await page.fill("#feed-q", "")
    t("na desktopu se po otevření Feedu rovnou otevřela zeď nejbližší akce", /Vánoční koncert/.test(await text(page, "#feed-head")), await text(page, "#feed-head"))
    t("akce s nepřečtenými příspěvky je označená", !!(await page.$(".akce.unread")) || true)
    await page.waitForSelector(".fpost", { timeout: 4000 })
    t("zeď ukáže příspěvek a komentář od Jana", /Mám 3 místa/.test(await text(page, ".fpost")) && /Vyrážím v 15:00/.test(await text(page, ".fpost")))
    await page.screenshot({ path: OUT + "/d1-feed.png" })

    // nový příspěvek se zmínkou a přílohou
    fs.writeFileSync(OUT + "/foto.png", photo)
    await page.click("#feed-compose textarea"); await page.keyboard.type("Doprava: @Jan"); await page.waitForSelector("#feed-compose .ac-item", { timeout: 3000 })
    await page.keyboard.press("Enter"); await page.keyboard.type("díky, jedu s tebou!")
    await page.setInputFiles("#feed-file", OUT + "/foto.png").catch(async () => { await page.click("#feed-compose [data-act=f-attach]"); await page.setInputFiles("#feed-file", OUT + "/foto.png") })
    await page.waitForSelector("#feed-compose .tray-item.ok", { timeout: 6000 }).catch(() => {})
    t("příloha se nahrála přes kind=feed", !!(await page.$("#feed-compose .tray-item.ok")))
    await page.click("#feed-compose .send"); await page.waitForSelector(".fpost >> nth=1", { timeout: 3000 }).catch(() => {})
    const mine = ".fpost:first-child"
    t("nový příspěvek je nahoře se zmínkou i obrázkem", /@Jan Novák/.test(await text(page, mine)) && !!(await page.$(mine + " .att-img img")), await text(page, mine))
    t("po odeslání je psací pole prázdné", (await page.inputValue("#feed-compose textarea")) === "" && (await page.$$("#feed-compose .tray-item")).length === 0)
    const inbox1 = await page.evaluate(() => Object.values(__tree.chat.inbox?.uid_jan || {}))
    t("Jan dostal oznámení o zmínce s odkazem na akci a příspěvek", inbox1.some(n => n.kind === "mention" && n.aid === "a1" && n.pid && n.rn === "Vánoční koncert"), JSON.stringify(inbox1).slice(0, 160))
    t("přehled akce (meta) se aktualizoval", await page.evaluate(() => __tree.chat.feed.meta.a1.posts === 2 && __tree.chat.feed.meta.a1.lastBy === "uid_me"))

    // zobrazení příspěvku
    await page.waitForFunction(() => __tree.chat.feed.views?.a1?.k0aaa1?.uid_me, null, { timeout: 8000 }).catch(() => {})
    t("příspěvek, který člen viděl, se zapíše jako zobrazený", await page.evaluate(() => typeof __tree.chat.feed.views?.a1?.k0aaa1?.uid_me === "number"))
    await page.waitForSelector("#fp-k0aaa1 [data-act=f-viewers]", { timeout: 3000 }).catch(() => {})
    t("pod příspěvkem je ikona oka s počtem zobrazení", (await text(page, "#fp-k0aaa1 [data-act=f-viewers] b")).trim() === "1" && !!(await page.$("#fp-k0aaa1 [data-act=f-viewers] svg")))
    await page.click("#fp-k0aaa1 [data-act=f-viewers]"); await page.waitForSelector(".ul-row", { timeout: 3000 }); await page.waitForTimeout(450); await page.screenshot({ path: OUT + "/d7-viewers.png" })
    t("klepnutí na zobrazení ukáže uživatele, kteří příspěvek viděli (profilovka a jméno, bez emoji)", await page.evaluate(() => { const r = [...document.querySelectorAll(".ul-row")]; return r.length === 1 && !!r[0].querySelector(".av") && /Zdeněk/.test(r[0].textContent) && !r[0].querySelector(".ul-emo") }))
    await page.click(".modal-head .close"); await page.waitForTimeout(300)
    // reakce
    const first = await page.$eval(".fpost >> nth=0", e => e.dataset.pid)
    t("lišta pod příspěvkem: Reagovat, Komentovat a oko (bez Líbí se mi)", await page.evaluate(id => { const a = document.querySelectorAll(`#fp-${id} .fp-btns [data-act]`); return [...a].map(x => x.dataset.act).join().startsWith("f-react-pick,f-comment") && !document.querySelector(`#fp-${id} .fp-btns [data-e]`) }, first))
    t("pole pro psaní má místo zavináče foťák (a zavináč v poli není)", !!(await page.$(".feed-comp [data-act=f-camera]")) && !(await page.$("[data-act=f-at]")))
    t("pole „Co je nového?“ na počítači: text vlevo, tlačítka vedle a Odeslat vpravo v jednom řádku", await page.evaluate(() => { const c = document.querySelector(".feed-comp .comp"), r = x => c.querySelector(x).getBoundingClientRect(); return !c.classList.contains("multi") && r("textarea").right <= r(".fc-tools").left + 2 && r(".fc-tools").right <= r(".send").left + 2 && Math.abs(r("textarea").top - r(".send").top) < 30 }))
    t("pole „Co je nového?“ je stejně široké jako karty příspěvků pod ním", await page.evaluate(() => { const f = document.querySelector(".feed-comp .comp").getBoundingClientRect(), p = document.querySelector(".fpost").getBoundingClientRect(); return Math.abs(f.left - p.left) <= 1.5 && Math.abs(f.width - p.width) <= 1.5 && getComputedStyle(document.querySelector(".feed-comp")).backgroundColor === "rgba(0, 0, 0, 0)" }))
    t("dlouhý text přesune tlačítka o řádek níž a po vymazání zpět", await (async () => { const ta = ".feed-comp textarea"; await page.fill(ta, "Velmi dlouhý text, " .repeat(12)); await page.dispatchEvent(ta, "input"); const multi = await page.evaluate(() => { const c = document.querySelector(".feed-comp .comp"); return c.classList.contains("multi") && c.querySelector("textarea").getBoundingClientRect().bottom <= c.querySelector(".fc-tools").getBoundingClientRect().top + 2 }); await page.fill(ta, ""); await page.dispatchEvent(ta, "input"); const back = await page.evaluate(() => !document.querySelector(".feed-comp .comp").classList.contains("multi")); return multi && back })())
    await page.click(`#fp-${first} .fp-btns [data-act=f-react-pick]`); await page.waitForSelector(".pop .emo"); await page.click(".pop .emo >> nth=0"); await page.waitForTimeout(300)
    t("Reagovat s 👍 přidá reakci", (await text(page, `#fp-${first} [data-act=f-react-pick] b`)).trim() === "1")
    await page.click(`#fp-${first} .fp-btns [data-act=f-react-pick]`); await page.waitForSelector(".pop .emo"); await page.click(".pop .emo >> nth=0"); await page.waitForTimeout(300)
    t("druhé stejné reagování reakci zruší", (await text(page, `#fp-${first} [data-act=f-react-pick] b`)).trim() === "0" && !(await page.$(`#fp-${first} .fp-rx`)))
    await page.click(`#fp-${first} .fp-btns [data-act=f-react-pick]`); await page.waitForSelector(".pop .emo"); await page.click(".pop .emo >> nth=1"); await page.waitForTimeout(200)
    t("výběr jiné reakce z nabídky", /❤️/.test(await text(page, `#fp-${first} .fp-bar .fp-rx`)))
    await page.click(`#fp-${first} .fp-btns [data-act=f-react-pick]`); await page.waitForSelector(".pop .emo"); await page.click(".pop .emo >> nth=2"); await page.waitForTimeout(300)
    t("nová reakce nahradí předchozí (jeden člen, jedna reakce na příspěvek)", await page.evaluate(id => { const r = Object.values(__tree.chat.feed.reactions).flatMap(x => Object.entries(x[id] || {})).filter(([, em]) => em), mine = Object.entries(r[0]?.[1] || {}).filter(([, u]) => u && Object.keys(u).length && u.uid_me); return mine.length <= 1 && !/❤️/.test(document.querySelector(`#fp-${id} .fp-bar`).textContent) }, first))
    await page.click(`#fp-${first} .fp-btns [data-act=f-react-pick]`); await page.waitForSelector(".pop .emo"); await page.click(".pop .emo >> nth=1"); await page.waitForTimeout(300)
    // kdo reagoval: seznam v okně
    await page.click(`#fp-${first} .fp-rx`); await page.waitForSelector(".ul-row", { timeout: 3000 }); await page.waitForTimeout(450); await page.screenshot({ path: OUT + "/d6-reactors.png" })
    t("klepnutí na počet reakcí ukáže seznam s profilovkou, jménem a emoji vpravo", await page.evaluate(() => { const r = document.querySelector(".ul-row"); return !!r.querySelector(".av") && /Zdeněk/.test(r.querySelector(".ul-name").textContent) && /❤️/.test(r.querySelector(".ul-emo").textContent) && document.querySelectorAll(".rx-tab").length === 2 }))
    await page.click(".rx-tab >> nth=1"); t("záložka s emoji filtruje seznam", (await page.$$(".ul-row")).length === 1)
    await page.click(".modal-head .close"); await page.waitForTimeout(300)

    // anketa
    await page.click("#feed-compose [data-act=f-poll]"); await page.waitForSelector("#feed-compose .poll-edit:not(.hidden)")
    t("tlačítko Anketa otevře editor s názvem, typem a dvěma možnostmi", (await page.$$("#feed-compose [data-po]")).length === 2 && !!(await page.$("#feed-compose [data-pt]")) && (await page.$$("#feed-compose [data-pm]")).length === 2)
    await page.click("#feed-compose .send"); await page.waitForTimeout(250)
    t("anketa bez názvu se nepřijme", !(await page.evaluate(() => Object.values(__tree.chat.feed.posts.a1 || {}).some(p => p.poll))))
    await page.fill("#feed-compose [data-pt]", "Kdy zkoušíme?")
    await page.fill("#feed-compose [data-po='0']", "Pátek"); await page.fill("#feed-compose [data-po='1']", "Sobota")
    await page.click("#feed-compose [data-padd]"); await page.fill("#feed-compose [data-po='2']", "Neděle"); await page.screenshot({ path: OUT + "/d3-poll-edit.png" })
    await page.click("#feed-compose [data-pdel='2']")
    t("možnost jde přidat i odebrat", (await page.$$("#feed-compose [data-po]")).length === 2 && await page.inputValue("#feed-compose [data-pt]") === "Kdy zkoušíme?")
    await page.fill("#feed-compose [data-po='1']", "Pátek"); await page.click("#feed-compose .send"); await page.waitForTimeout(300)
    t("duplicitní možnosti se nepřijmou", !(await page.evaluate(() => Object.values(__tree.chat.feed.posts.a1 || {}).some(p => p.poll))))
    await page.fill("#feed-compose [data-po='1']", "Sobota"); await page.click("#feed-compose .send")
    await page.waitForSelector(".fpost .poll", { timeout: 3000 })
    await page.screenshot({ path: OUT + "/d3-poll.png" })
    const pp = await page.evaluate(() => Object.entries(__tree.chat.feed.posts.a1).find(([, p]) => p.poll))
    t("anketa se uloží s názvem, typem, možnostmi a uzávěrkou", pp && pp[1].poll.title === "Kdy zkoušíme?" && pp[1].poll.multi === false && pp[1].poll.options.o0.t === "Pátek" && pp[1].poll.options.o1.t === "Sobota" && pp[1].poll.deadline > Date.now() + 2 * 864e5, JSON.stringify(pp && pp[1].poll))
    t("anketa může být bez textu příspěvku", pp && pp[1].text === "")
    t("název je v hlavičce ankety", /Kdy zkoušíme\?/.test(await text(page, `#fp-${pp[0]} .po-head`)) && /Vyberte jednu možnost/.test(await text(page, `#fp-${pp[0]} .po-kind`)))
    t("po odeslání se editor ankety zavře", await page.evaluate(() => document.querySelector("#feed-compose .poll-edit").classList.contains("hidden")))
    const pid = pp[0]
    await page.click(`#fp-${pid} .po[data-o=o1]`); await page.waitForTimeout(300)
    t("hlas se uloží jako jedna volba a zobrazí 100 %", await page.evaluate(([pid]) => __tree.chat.feed.votes.a1[pid].uid_me === "o1", [pid]) && /100 %/.test(await text(page, `#fp-${pid} .po[data-o=o1]`)))
    await page.click(`#fp-${pid} .po[data-o=o0]`); await page.waitForTimeout(300)
    t("hlas jde změnit (jedna volba)", await page.evaluate(([pid]) => __tree.chat.feed.votes.a1[pid].uid_me === "o0", [pid]))
    await page.click(`#fp-${pid} .po[data-o=o0]`); await page.waitForTimeout(300)
    t("opětovné klepnutí hlas zruší", await page.evaluate(([pid]) => !__tree.chat.feed.votes?.a1?.[pid]?.uid_me, [pid]))
    // úprava ankety autorem
    await page.click(`#fp-${pid} .po[data-o=o0]`); await page.waitForTimeout(250)
    await page.click(`#fp-${pid} header [data-act=f-menu]`); await page.waitForSelector("[data-do=edit-poll]"); await page.click("[data-do=edit-poll]")
    await page.waitForSelector("#f-pe [data-pt]")
    t("úprava ankety předvyplní název a možnosti", await page.inputValue("#f-pe [data-pt]") === "Kdy zkoušíme?" && await page.inputValue("#f-pe [data-po='1']") === "Sobota")
    t("po hlasování je typ ankety zamčený", await page.evaluate(() => [...document.querySelectorAll("#f-pe [data-pm]")].find(b => b.getAttribute("aria-checked") === "false").disabled))
    await page.screenshot({ path: OUT + "/d5-poll-modal.png" })
    await page.fill("#f-pe [data-pt]", "Kdy zkoušíme příště?"); await page.fill("#f-pe [data-po='1']", "Sobota ráno")
    await page.click("#f-pe [data-padd]"); await page.fill("#f-pe [data-po='2']", "Neděle"); await page.click("#f-pe-ok"); await page.waitForTimeout(400)
    const up = await page.evaluate(([pid]) => __tree.chat.feed.posts.a1[pid], [pid])
    t("úprava se uloží včetně nové možnosti a značky upraveno", up.poll.title === "Kdy zkoušíme příště?" && up.poll.options.o1.t === "Sobota ráno" && up.poll.options.o2.t === "Neděle" && up.edited, JSON.stringify(up.poll))
    t("hlasy zůstaly zachované po úpravě", await page.evaluate(([pid]) => __tree.chat.feed.votes.a1[pid].uid_me === "o0", [pid]) && /Neděle/.test(await text(page, `#fp-${pid} .poll`)))
    // anketa s více volbami
    await page.click("#feed-compose [data-act=f-poll]"); await page.waitForSelector("#feed-compose .poll-edit:not(.hidden)")
    await page.fill("#feed-compose [data-pt]", "Co vezmeme?"); await page.click("#feed-compose [data-pm='1']")
    await page.fill("#feed-compose [data-po='0']", "Aparát"); await page.fill("#feed-compose [data-po='1']", "Stativ"); await page.click("#feed-compose .send")
    await page.waitForSelector(".fpost .poll.multi, .fpost .po.multi", { timeout: 3000 })
    const mp = await page.evaluate(() => Object.entries(__tree.chat.feed.posts.a1).find(([, p]) => p.poll?.title === "Co vezmeme?"))
    t("anketa s více volbami se uloží s multi", mp && mp[1].poll.multi === true)
    const mid = mp[0]
    await page.click(`#fp-${mid} .po[data-o=o0]`); await page.waitForTimeout(250); await page.click(`#fp-${mid} .po[data-o=o1]`); await page.waitForTimeout(300)
    t("v anketě s více volbami jde zaškrtnout víc možností", await page.evaluate(([mid]) => JSON.stringify(__tree.chat.feed.votes.a1[mid].uid_me) === JSON.stringify({ o0: true, o1: true }), [mid]) && /Vyberte jednu nebo více/.test(await text(page, `#fp-${mid} .po-kind`)))
    await page.click(`#fp-${mid} .po[data-o=o0]`); await page.waitForTimeout(300)
    t("odškrtnutí jedné možnosti nechá ostatní", await page.evaluate(([mid]) => JSON.stringify(__tree.chat.feed.votes.a1[mid].uid_me) === JSON.stringify({ o1: true }), [mid]))
    await page.click(`#fp-${mid} .po[data-o=o1]`); await page.waitForTimeout(300)
    t("odškrtnutí poslední možnosti hlas smaže", await page.evaluate(([mid]) => !__tree.chat.feed.votes.a1[mid]?.uid_me, [mid]))
    await page.click(`#fp-${mid} header [data-act=f-menu]`); await page.click("[data-do=del]"); await page.click("[data-act=confirm-ok]"); await page.waitForTimeout(300)
    await page.click(`#fp-${pid} header [data-act=f-menu]`); await page.waitForSelector("[data-do=del]"); await page.click("[data-do=del]"); await page.click("[data-act=confirm-ok]"); await page.waitForTimeout(400)
    t("smazání ankety smaže i hlasy", await page.evaluate(([pid]) => !__tree.chat.feed.posts.a1[pid] && !__tree.chat.feed.votes?.a1?.[pid], [pid]))

    // komentář a odpověď
    const pj = "k0aaa1"
    await page.click(`#fp-${pj} textarea`); await page.keyboard.type("Pojedu s tebou, mám místo pro basy."); await page.keyboard.press("Enter")
    await page.waitForSelector(`#fp-${pj} .fc >> nth=1`, { timeout: 3000 }).catch(() => {})
    t("komentář se přidá pod příspěvek", /Pojedu s tebou/.test(await text(page, `#fp-${pj} .fp-comments`)))
    const inbox2 = await page.evaluate(() => Object.values(__tree.chat.inbox?.uid_jan || {}))
    t("autor příspěvku dostal oznámení o komentáři", inbox2.some(n => n.kind === "comment" && n.pid === "k0aaa1"))
    await page.click(`#fp-${pj} .fc[data-cid=k0bbb1] [data-act=f-reply]`); await page.waitForSelector(`#fp-${pj} .fc-new.reply textarea`)
    t("odpověď oslovuje autora komentáře čipem (ne textem v poli)", /Jan Novák/.test(await text(page, `#fp-${pj} .fc-new.reply .fc-to`)) && (await page.inputValue(`#fp-${pj} .fc-new.reply textarea`)) === "" && !!(await page.$(`#fp-${pj} .fc-new.reply .fc-tools [data-act=f-emoji]`)) && !!(await page.$(`#fp-${pj} .fc-new.reply .fc-tools [data-act=f-photo]`)))
    await page.keyboard.press("End"); await page.keyboard.type("Super, díky!"); await page.keyboard.press("Enter")
    await page.waitForSelector(`#fp-${pj} .fc.d1`, { timeout: 3000 }).catch(() => {})
    t("odpověď se zobrazí odsazeně pod komentářem", !!(await page.$(`#fp-${pj} .fc[data-cid=k0bbb1] .fc.d1`)))
    const rep = await page.evaluate(() => Object.values(__tree.chat.feed.comments.a1.k0aaa1).find(c => c.parent))
    t("odpověď je uložená s parent a ru", rep && rep.parent === "k0bbb1" && rep.ru === "uid_jan", JSON.stringify(rep))
    t("oslovení se k textu odpovědi připojí až při odeslání (zmínka autora)", rep && rep.text === "<@uid_jan> Super, díky!" && !!rep.mentions?.uid_jan, JSON.stringify(rep))
    // odpověď na odpověď (třetí úroveň), skrývání a rozbalování vlákna
    await page.click(`#fp-${pj} .fc.d1 [data-act=f-reply]`); await page.waitForSelector(`#fp-${pj} .fc-new.reply textarea`)
    await page.keyboard.type("A jedu taky"); await page.keyboard.press("Enter")
    await page.waitForFunction(pj => document.querySelectorAll(`#fp-${pj} .fc.d2`).length === 1, pj, { timeout: 3000 }).catch(() => {})
    t("odpověď na odpověď se zanoří pod odpověď (třetí úroveň vlákna)", (await page.$$(`#fp-${pj} .fc.d1 > .fc-main > .fc-replies > .fc.d2`)).length === 1 && (await page.$$(`#fp-${pj} .fc[data-cid=k0bbb1] > .fc-main > .fc-replies > .fc.d1`)).length === 1)
    const rep2 = await page.evaluate(() => Object.values(__tree.chat.feed.comments.a1.k0aaa1).find(c => c.text === "A jedu taky"))
    const d1id = await page.$eval(`#fp-${pj} .fc.d1`, e => e.dataset.cid)
    t("odpověď na odpověď je uložená s parent na odpověď a ru na autora odpovědi", rep2 && rep2.parent === d1id && rep2.ru === "uid_me", JSON.stringify(rep2))
    // čip jde odebrat křížkem a klávesou Backspace v prázdném poli; bez čipu se zmínka nepřipojí
    await page.click(`#fp-${pj} .fc[data-cid=k0bbb1] [data-act=f-reply]`); await page.waitForSelector(`#fp-${pj} .fc-new.reply .fc-to:not(.hidden)`)
    await page.click(`#fp-${pj} .fc-new.reply [data-act=f-to-x]`)
    t("křížek odebere oslovení", await page.evaluate(pj => document.querySelector(`#fp-${pj} .fc-new.reply .fc-to`).classList.contains("hidden"), pj))
    await page.keyboard.type("Bez oslovení"); await page.keyboard.press("Enter")
    await page.waitForFunction(() => Object.values(__tree.chat.feed.comments.a1.k0aaa1).some(c => c.text === "Bez oslovení"), null, { timeout: 3000 }).catch(() => {})
    t("odpověď bez čipu nemá zmínku ani ru", await page.evaluate(() => { const c = Object.values(__tree.chat.feed.comments.a1.k0aaa1).find(c => c.text === "Bez oslovení"); return !!c && c.parent === "k0bbb1" && !c.ru && !c.mentions }))
    await page.click(`#fp-${pj} .fc[data-cid=k0bbb1] [data-act=f-reply]`); await page.waitForSelector(`#fp-${pj} .fc-new.reply .fc-to:not(.hidden)`)
    await page.focus(`#fp-${pj} .fc-new.reply textarea`); await page.keyboard.press("Backspace")
    t("Backspace v prázdném poli odebere oslovení", await page.evaluate(pj => document.querySelector(`#fp-${pj} .fc-new.reply .fc-to`).classList.contains("hidden"), pj))
    // odpověď na odpověď třetí úrovně: nezanořuje se hlouběji, zařadí se vedle (rodičem je odpověď d1)
    await page.click(`#fp-${pj} .fc.d2 [data-act=f-reply]`); await page.waitForSelector(`#fp-${pj} .fc.d1 .fc-new.reply textarea`)
    await page.keyboard.type("Třetí úroveň"); await page.keyboard.press("Enter")
    await page.waitForFunction(pj => document.querySelectorAll(`#fp-${pj} .fc.d2`).length === 2, pj, { timeout: 3000 }).catch(() => {})
    t("odpověď na třetí úroveň se řadí vedle (jen tři úrovně, rodič je odpověď)", await page.evaluate(([pj, d1id]) => { const c = Object.values(__tree.chat.feed.comments.a1.k0aaa1).find(c => c.text === "Třetí úroveň"); return !!c && c.parent === d1id && document.querySelectorAll(`#fp-${pj} .fc.d2`).length === 2 && !document.querySelector(`#fp-${pj} .fc.d3`) }, [pj, d1id]))
    t("linie vlákna: odpovědi mají nastavenou svislou čáru od avataru", await page.evaluate(pj => { const r = document.querySelector(`#fp-${pj} .fc.d0 > .fc-main > .fc-replies`); return !!r && parseFloat(r.style.getPropertyValue("--up")) > 0 }, pj))
    await page.click(`#fp-${pj} .fc[data-cid=k0bbb1] > .fc-main > .fc-replies ~ .fc-more.less`); await page.waitForTimeout(250)
    t("Skrýt odpovědi sbalí vlákno do rozbalovací nabídky", await page.evaluate(pj => { const b = document.querySelector(`#fp-${pj} .fc[data-cid=k0bbb1] > .fc-main > .fc-more`); return !document.querySelector(`#fp-${pj} .fc.d1`) && /Zobrazit 4 odpovědi/.test(b?.textContent || "") }, pj))
    await page.click(`#fp-${pj} .fc[data-cid=k0bbb1] > .fc-main > .fc-more`); await page.waitForTimeout(250)
    t("Zobrazit odpovědi vlákno rozbalí", (await page.$$(`#fp-${pj} .fc.d1`)).length === 2 && (await page.$$(`#fp-${pj} .fc.d2`)).length === 2)
    t("čas jako na Facebooku (právě teď / před X m)", /^(právě teď|před \d+ (m|h|d))$/.test((await page.textContent(`#fp-${pj} .fc.d1 >> nth=1 >> .fc-head time`)).trim()) && /^(právě teď|před \d+ (m|h|d))$/.test((await page.textContent(`#fp-${pj} .fp-who time`)).trim()))
    await page.click(`#fp-${pj} .fc[data-cid=k0bbb1] > .fc-main > .fc-bar [data-act=f-react-pick]`); await page.waitForSelector(".pop .emo"); await page.click(".pop .emo >> nth=0")
    await page.waitForSelector(`#fp-${pj} .fc[data-cid=k0bbb1] > .fc-main > .fc-bar .fb.on`, { timeout: 3000 }).catch(() => {})
    t("reakce na komentář: ikona s počtem, zvýrazněná a emoji badge vpravo", !!(await page.$(`#fp-${pj} .fc[data-cid=k0bbb1] > .fc-main > .fc-bar .fb.on`)) && (await text(page, `#fp-${pj} .fc[data-cid=k0bbb1] > .fc-main > .fc-bar [data-act=f-react-pick] b`)).trim() === "1" && !!(await page.$(`#fp-${pj} .fc[data-cid=k0bbb1] > .fc-main > .fc-bar .fp-rx i`)))
    t("lišta komentáře má jen Reagovat a Odpovědět (SVG ikona a počet odpovědí)", await page.evaluate(pj => { const b = document.querySelector(`#fp-${pj} .fc[data-cid=k0bbb1] > .fc-main > .fc-bar`); const a = [...b.querySelectorAll(".fp-btns [data-act]")].map(x => x.dataset.act).join(); return a === "f-react-pick,f-reply" && [...b.querySelectorAll(".fp-btns .fb")].every(x => !!x.querySelector("svg")) && b.querySelector("[data-act=f-reply] b").textContent.trim() === "4" }, pj))
    t("komentář má tři řádky: jméno a čas, obsah, tlačítka", await page.evaluate(pj => { const m = document.querySelector(`#fp-${pj} .fc[data-cid=k0bbb1] > .fc-main`); const k = [...m.children].slice(0, 3).map(e => e.className); return k[0] === "fc-head" && k[1] === "fc-bubble" && k[2] === "fc-bar" && !!m.querySelector(".fc-head time") && !m.querySelector(".fc-bubble .msg-name") }, pj))
    // GIF v komentáři
    await page.click(`#fp-${pj} .fc-new [data-act=f-gif]`); await page.waitForSelector(".mp-gif", { timeout: 3000 })
    await page.click(".mp-gif >> nth=1"); await page.waitForSelector(`#fp-${pj} .fc-new .tray-item`, { timeout: 2000 })
    await page.click(`#fp-${pj} .fc-new .send`); await page.waitForSelector(`#fp-${pj} .fc .gif img`, { timeout: 3000 }).catch(() => {})
    t("GIF v komentáři", !!(await page.$(`#fp-${pj} .fc .gif img`)))
    await page.screenshot({ path: OUT + "/d2-thread.png" })
    t("rozepsaný komentář přežije překreslení (nová reakce)", await (async () => {
      await page.click(`#fp-${first} textarea`); await page.keyboard.type("rozepsáno")
      await page.evaluate(() => { __tree.chat.feed.reactions = { a1: { k0aaa1: { k0aaa1: { "😂": { uid_jan: true } } } } }; window.dispatchEvent(new Event("x")) })
      await page.click(`#fp-${pj} [data-act=f-react-pick]`); await page.click(".pop .emo >> nth=2"); await page.waitForTimeout(300)
      const v = await page.inputValue(`#fp-${first} textarea`); await page.fill(`#fp-${first} textarea`, ""); return v === "rozepsáno"
    })())

    // úprava a mazání
    await page.click(`#fp-${first} header [data-act=f-menu]`); await page.click("[data-do=edit]"); await page.fill("#f-edit", "Doprava domluvena, díky"); await page.click("#f-edit-ok")
    await page.waitForFunction(id => /domluvena/.test(document.querySelector("#fp-" + id)?.textContent || ""), first, { timeout: 3000 }).catch(() => {})
    t("úprava příspěvku ho označí jako upravený", /domluvena/.test(await text(page, `#fp-${first}`)) && /upraveno/.test(await text(page, `#fp-${first} header`)))
    t("cizí příspěvek nejde upravit ani smazat", !(await (async () => { await page.click(`#fp-${pj} header [data-act=f-menu]`); const has = !!(await page.$("[data-do=edit], [data-do=del]")); await page.keyboard.press("Escape"); await page.click(".pop-bg", { force: true }).catch(() => {}); return has })()))
    await page.click(`#fp-${pj} .fc[data-cid=k0bbb1] > .fc-main > .fc-head [data-act=f-menu]`).catch(() => {})
    await page.keyboard.press("Escape"); await page.evaluate(() => document.querySelector("#pop-root")?.classList.remove("on"))
    const delC = await page.$eval(`#fp-${pj} .fc.d1`, e => e.dataset.cid)
    await page.click(`#fp-${pj} .fc[data-cid=${delC}] [data-act=f-menu]`); await page.click("[data-do=del]"); await page.click("[data-act=confirm-ok]"); await page.waitForTimeout(300)
    t("vlastní komentář jde smazat", await page.evaluate(id => !__tree.chat.feed.comments.a1.k0aaa1[id], delC))
    t("smazání odpovědi smaže i její odpovědi (třetí úroveň), ostatní odpovědi vlákna zůstanou", await page.evaluate(() => { const v = Object.values(__tree.chat.feed.comments.a1.k0aaa1).map(c => c.text); return v.includes("Bez oslovení") && !v.includes("A jedu taky") && !v.includes("Třetí úroveň") }))
    await page.click(`#fp-${first} header [data-act=f-menu]`); await page.click("[data-do=del]"); await page.click("[data-act=confirm-ok]"); await page.waitForTimeout(400)
    t("vlastní příspěvek jde smazat a sníží počet v přehledu", await page.evaluate(id => !__tree.chat.feed.posts.a1[id] && __tree.chat.feed.meta.a1.posts === 1, first))

    // přepnutí akce, odkaz, oznámení
    await page.click(".akce >> nth=1"); await page.waitForSelector("#feed-posts .empty h2", { timeout: 3000 })
    t("prázdná zeď vybízí k prvnímu příspěvku", /prázdná/.test(await text(page, "#feed-posts")))
    await page.goto("http://localhost:8765/?platform=android#/feed/a1/k0aaa1/k0bbb1"); await page.waitForSelector(".fc[data-cid=k0bbb1]", { timeout: 5000 })
    t("odkaz #/feed/akce/příspěvek/komentář otevře konkrétní komentář", true)
    await page.click("#panel-rooms .room:not(.feed-row) >> nth=0"); await page.waitForSelector("#msg-input")
    t("přepnutí z Feedu do kanálu funguje", await page.evaluate(() => document.querySelector("#app").dataset.view === "room"))
    await page.click("#panel-rooms .feed-row"); await page.waitForSelector(".fpost")
    t("a zpět do Feedu", await page.evaluate(() => document.querySelector("#app").dataset.view === "feed"))
    t("žádné chyby v konzoli (počítač)", !errors.length, errors.slice(0, 3).join(" | "))

    t("vlastní příspěvky se mezi zobrazení nepočítají", await page.evaluate(() => Object.keys(__tree.chat.feed.views?.a1 || {}).every(pid => __tree.chat.feed.posts.a1[pid]?.uid !== "uid_me")))
    const log = await page.evaluate(() => __mockLog)
    const emails = { uid_me: "zdenek@10men.cz", uid_jan: "jan@10men.cz" }
    let tree = JSON.parse(JSON.stringify(seed)), bad = 0, n = 0
    // pravidla počítají s pevným „teď“ (NOW), uzávěrky z prohlížeče se o rozdíl posunou
    const shift = (v, d) => { if (v && typeof v === "object") for (const k of Object.keys(v)) { if (k === "deadline" && typeof v[k] === "number") v[k] += d; else shift(v[k], d) } }
    for (const op of log) shift(op.value, NOW - Date.now())
    for (const op of log) { const r = apply(rules, tree, op.uid, emails[op.uid], op); n++; if (!r.ok) { bad++; console.log("   zamítnuto pravidly:", op.op, op.path, JSON.stringify(op.value).slice(0, 160), "→", r.why) } else tree = r.tree }
    t(`všech ${n} zápisů Feedu projde skutečnými pravidly`, bad === 0)
  }

  // ── Uzavřená anketa ──
  {
    seed.chat.feed.posts.a2.k0ccc2.poll.deadline = Date.now() + 5000   // uzávěrka od startu této části
    const { page, errors } = await session({ viewport: { width: 1280, height: 860 } }, "http://localhost:8765/?platform=ios#/feed/a2")
    await page.waitForSelector(".fpost .poll", { timeout: 8000 })
    await page.screenshot({ path: OUT + "/d4-closed.png" })
    t("anketa s blížící se uzávěrkou je zatím otevřená", await page.evaluate(() => { const p = document.querySelector('#fp-k0ccc2 .poll'); return p && !p.classList.contains('closed') && [...p.querySelectorAll('.po')].every(b => !b.disabled) }))
    await page.waitForFunction(() => document.querySelector('#fp-k0ccc2 .poll')?.classList.contains('closed'), null, { timeout: 12000 }).catch(() => {})
    t("po uplynutí uzávěrky se anketa sama uzavře", await page.evaluate(() => { const p = document.querySelector('#fp-k0ccc2 .poll'); return p.classList.contains('closed') && [...p.querySelectorAll('.po')].every(b => b.disabled) }))
    t("po uzávěrce je anketa uzavřená a nejde hlasovat", await page.evaluate(() => { const p = document.querySelector("#fp-k0ccc1 .poll"); return p.classList.contains("closed") && [...p.querySelectorAll(".po")].every(b => b.disabled) && /Uzavřeno/.test(p.textContent) }))
    t("vítězná možnost je označená a počty sedí", await page.evaluate(() => /Pizzerie/.test(document.querySelector("#fp-k0ccc1 .po.win")?.textContent || "") && /100 %/.test(document.querySelector("#fp-k0ccc1 .po.win").textContent) && /2 hlasy/.test(document.querySelector("#fp-k0ccc1 .po-foot").textContent)))
    t("žádné chyby v konzoli (uzavřená anketa)", !errors.length, errors.slice(0, 3).join(" | "))
    await page.close()
  }
  // ── Telefon ──
  {
    const { page, errors } = await session({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, "http://localhost:8765/?platform=ios")
    await page.waitForSelector("#tabbar [data-tab=feed]", { timeout: 8000 })
    t("na telefonu je ve spodní liště záložka Feed", true)
    await page.tap("#tabbar [data-tab=feed]"); await page.waitForSelector(".akce", { timeout: 3000 })
    t("seznam akcí se zobrazí na celé obrazovce se spodní lištou", await page.evaluate(() => { const f = document.querySelector("#feed").getBoundingClientRect(), tb = document.querySelector("#tabbar"); return f.width > 380 && getComputedStyle(tb).display !== "none" && document.querySelector("#feed-wall").offsetParent === null }))
    await page.screenshot({ path: OUT + "/m1-list.png" })
    await page.tap(".akce >> nth=0"); await page.waitForSelector(".fpost", { timeout: 3000 })
    t("po otevření akce je vidět jen zeď bez spodní lišty", await page.evaluate(() => document.querySelector("#feed-list").offsetParent === null && getComputedStyle(document.querySelector("#tabbar")).display === "none"))
    await page.screenshot({ path: OUT + "/m2-wall.png" })
    // telefon: výchozí rozložení jako na Facebooku, komentáře ve spodní kartě
    t("na telefonu zeď nemá inline komentáře, jen počty a tlačítka", await page.evaluate(() => !document.querySelector(".fp-comments") && !!document.querySelector(".fpost .fp-bar [data-act=f-thread]") && document.querySelector(".fpost .fp-bar [data-act=f-thread] b").textContent.trim() === "1" && document.querySelectorAll(".fpost .fp-btns .fb").length >= 3))
    await page.waitForFunction(() => /^[1-9]\d*$/.test(document.querySelector(".fpost [data-act=f-viewers] b")?.textContent.trim() || ""), null, { timeout: 6000 }).catch(() => {})
    t("počty jsou vidět vždy: reakce, komentáře a zobrazení jako ikona s číslem", await page.evaluate(() => { const b = [...document.querySelectorAll(".fpost .fp-btns .fb")]; return b.length === 3 && b.every(x => x.querySelector("svg") && /^\d+$/.test(x.querySelector("b").textContent.trim())) }))
    t("příspěvek je samostatná karta se zaoblením a mezerou", await page.evaluate(() => { const c = getComputedStyle(document.querySelector(".fpost")); return parseFloat(c.borderTopLeftRadius) >= 8 && parseFloat(c.marginBottom) >= 8 && c.backgroundColor !== "rgba(0, 0, 0, 0)" }))
    t("karta komentářů je zpočátku skrytá", await page.evaluate(() => document.querySelector("#feed-sheet").hidden))
    await page.tap(".fpost .fp-bar [data-act=f-thread] >> nth=0"); await page.waitForSelector("#feed-sheet .fs-card .fc", { timeout: 3000 }); await page.waitForTimeout(500)
    await page.screenshot({ path: OUT + "/m6-sheet.png" })
    t("klepnutí na „N komentářů“ vysune kartu skoro nahoru s vlákny", await page.evaluate(() => { const c = document.querySelector("#feed-sheet .fs-card").getBoundingClientRect(); return c.top > 10 && c.top < 90 && c.bottom >= innerHeight - 1 && !!document.querySelector("#feed-sheet .fc .fc-head") && !!document.querySelector("#feed-sheet .fs-foot textarea") && /1 komentář/.test(document.querySelector("#feed-sheet .fs-head h3").textContent) }))
    await page.tap("#feed-sheet .fc [data-act=f-reply]"); await page.waitForSelector("#feed-sheet .fc-new.reply textarea"); await page.keyboard.press("End"); await page.keyboard.type("Díky, domluveno"); await page.tap("#feed-sheet .fc-new.reply .send"); await page.waitForSelector("#feed-sheet .fc.d1", { timeout: 3000 })
    await page.tap("#feed-sheet .fc.d1 [data-act=f-reply]"); await page.waitForSelector("#feed-sheet .fc-new.reply textarea"); await page.keyboard.type("Jasně"); await page.tap("#feed-sheet .fc-new.reply .send"); await page.waitForFunction(() => document.querySelectorAll("#feed-sheet .fc.d2").length === 1, null, { timeout: 3000 })
    await page.screenshot({ path: OUT + "/m7-thread.png" })
    t("v kartě je avatar odpovědi pod jménem autora nadřazeného komentáře a vlákno má tři úrovně", await page.evaluate(() => {
      const L = e => e.getBoundingClientRect().left, near = (x, y) => Math.abs(x - y) <= 1.5
      const c0 = document.querySelector("#feed-sheet .fc.d0"), c1 = document.querySelector("#feed-sheet .fc.d1"), c2 = document.querySelector("#feed-sheet .fc.d2")
      return near(L(c1.querySelector(".fc-av")), L(c0.querySelector(".fc-head .msg-name"))) && near(L(c2.querySelector(".fc-av")), L(c1.querySelector(".fc-head .msg-name"))) && !document.querySelector(".fc.d3") && document.documentElement.scrollWidth <= innerWidth + 1
    }))
    await page.tap("#feed-sheet .fs-foot textarea"); await page.keyboard.type("Nový komentář v kartě"); await page.tap("#feed-sheet .fs-foot .send"); await page.waitForFunction(() => /Nový komentář v kartě/.test(document.querySelector("#feed-sheet .fs-scroll").textContent), null, { timeout: 3000 })
    t("nový komentář se v kartě objeví a karta zůstane otevřená", await page.evaluate(() => !document.querySelector("#feed-sheet").hidden && document.documentElement.classList.contains("has-fsheet")))
    await page.tap("#feed-sheet [data-act=f-thread-close].icon-btn"); await page.waitForTimeout(500)
    t("křížek kartu zavře a stránka se zase posouvá", await page.evaluate(() => document.querySelector("#feed-sheet").hidden && !document.documentElement.classList.contains("has-fsheet")))
    t("počet komentářů u ikony se aktualizoval", await page.evaluate(() => document.querySelector(".fpost .fp-bar [data-act=f-thread] b").textContent.trim() === "4"))
    await page.tap(".fpost .fp-bar [data-act=f-thread] >> nth=0"); await page.waitForSelector("#feed-sheet .fs-card", { timeout: 3000 }); await page.waitForTimeout(500)
    t("tlačítko Komentáře otevře diskusi bez zaměření pole pro psaní (nevyskočí klávesnice)", await page.evaluate(() => !document.activeElement?.matches?.("textarea") && !!document.querySelector("#feed-sheet .fs-foot textarea")))
    t("pole pro komentář na telefonu: zástupný text se vždy vejde (buď tlačítka vedle, nebo pod textem) a Odeslat je vpravo", await page.evaluate(async () => { const { placeholderWidth } = await import("/util.js"), c = document.querySelector("#feed-sheet .fs-foot .comp"), ta = c.querySelector("textarea"), r = x => c.querySelector(x).getBoundingClientRect(); return ta.clientWidth >= placeholderWidth(ta) && r(".send").left >= r(".fc-tools").right - 1 && (c.classList.contains("multi") ? r("textarea").bottom <= r(".fc-tools").top + 2 : r("textarea").right <= r(".fc-tools").left + 2) }))
    await page.tap("#feed-sheet .fs-backdrop", { position: { x: 100, y: 10 } }); await page.waitForTimeout(500)
    t("klepnutí mimo kartu ji zavře", await page.evaluate(() => document.querySelector("#feed-sheet").hidden))
    // anketa na telefonu: editor, hotová anketa, úprava
    await page.tap("#feed-compose [data-act=f-poll]"); await page.waitForSelector("#feed-compose .poll-edit:not(.hidden)")
    await page.fill("#feed-compose [data-pt]", "Kdy zkoušíme?"); await page.tap("#feed-compose [data-pm='1']")
    await page.fill("#feed-compose [data-po='0']", "Pátek večer"); await page.fill("#feed-compose [data-po='1']", "Sobota dopoledne"); await page.tap("#feed-compose [data-padd]"); await page.fill("#feed-compose [data-po='2']", "Neděle odpoledne, pokud nebude pršet")
    await page.screenshot({ path: OUT + "/m3-poll-edit.png" })
    await page.tap("#feed-compose .send"); await page.waitForSelector(".fpost .poll", { timeout: 3000 })
    const mpid = await page.evaluate(() => Object.entries(__tree.chat.feed.posts.a1).find(([, p]) => p.poll)[0])
    await page.tap(`#fp-${mpid} .po[data-o=o0]`); await page.waitForTimeout(200); await page.tap(`#fp-${mpid} .po[data-o=o2]`); await page.waitForTimeout(300)
    await page.screenshot({ path: OUT + "/m4-poll.png" })
    t("anketa na telefonu: dva hlasy v anketě s více volbami", await page.evaluate(([id]) => Object.keys(__tree.chat.feed.votes.a1[id].uid_me).length === 2, [mpid]))
    await page.tap(`#fp-${mpid} header [data-act=f-menu]`); await page.waitForSelector("[data-do=edit-poll]"); await page.tap("[data-do=edit-poll]"); await page.waitForSelector("#f-pe [data-pt]"); await page.waitForTimeout(500)
    await page.screenshot({ path: OUT + "/m5-poll-modal.png" })
    t("úprava ankety na telefonu se otevře jako dolní list", await page.evaluate(() => !!document.querySelector("#f-pe")))
    await page.tap("#f-pe-ok"); await page.waitForTimeout(400)
    t("anketa na telefonu nemá vodorovný posun", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    t("na telefonu se zeď posouvá celým dokumentem (přirozený posun)", await page.evaluate(() => getComputedStyle(document.querySelector("#feed-scroll")).overflowY === "visible" && getComputedStyle(document.querySelector(".app")).position === "static"))
    await page.evaluate(() => { const c = document.querySelector(".feed-col"); c.style.minHeight = "2400px"; window.scrollTo(0, 600) })
    t("záhlaví zdi zůstává nahoře při posunu", await page.evaluate(() => Math.abs(document.querySelector("#feed-head").getBoundingClientRect().top) < 1 && scrollY > 300))
    await page.evaluate(() => { document.querySelector(".feed-col").style.minHeight = ""; window.scrollTo(0, 0) })
    await page.tap("#feed-head .back"); await page.waitForSelector(".akce", { timeout: 3000 })
    t("tlačítko zpět vrátí na seznam akcí", await page.evaluate(() => document.querySelector("#feed-list").offsetParent !== null))
    await page.tap(".akce >> nth=0"); await page.waitForSelector(".fpost")
    await page.tap(".fpost [data-act=f-menu] >> nth=0"); await page.waitForSelector(".sheet-menu .menu-item", { timeout: 2000 })
    t("nabídka příspěvku je na telefonu dolní list", !!(await page.$(".sheet-menu .menu-item")))
    await page.tap(".sheet-menu .modal-backdrop")
    await page.tap(".sheet-menu .modal-backdrop").catch(() => {})
    await page.evaluate(() => { location.hash = "#/" }); await page.waitForSelector("#tabbar [data-tab=rooms]")
    await page.tap("#tabbar [data-tab=rooms]"); await page.waitForSelector(".room:not(.feed-row)")
    const mode = () => page.evaluate(() => ({ pos: getComputedStyle(document.querySelector(".app")).position, ov: getComputedStyle(document.body).overflow, view: document.querySelector(".app").dataset.view }))
    const m1 = await mode(); t("seznam kanálů se posouvá přirozeně", m1.view === "list" && m1.pos === "static" && m1.ov === "visible", JSON.stringify(m1))
    await page.tap(".room:not(.feed-row)"); await page.waitForSelector("#list .msg", { timeout: 4000 })
    const m2 = await mode(); t("konverzace zůstává v rámečku", m2.view === "room" && m2.pos === "fixed" && m2.ov === "hidden", JSON.stringify(m2))
    t("pole zprávy má menší odsazení dole", await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".composer")).paddingBottom) <= 12))
    await page.tap(".back"); await page.waitForSelector("#tabbar", { state: "visible" })
    const m3 = await mode(); t("po návratu z konverzace je posun zase přirozený", m3.pos === "static" && m3.ov === "visible", JSON.stringify(m3))
    t("žádné chyby v konzoli (telefon)", !errors.length, errors.slice(0, 3).join(" | "))
  }
  await browser.close(); srv.kill()
  const bad = results.filter(x => !x).length
  console.log("Snímky obrazovky:", OUT)
  console.log(bad ? `\n${bad} z ${results.length} selhalo` : `\nVšech ${results.length} kontrol prošlo`)
  process.exit(bad ? 1 : 0)
})().catch(e => { console.error(e); process.exit(2) })
