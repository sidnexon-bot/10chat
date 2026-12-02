const { chromium } = require("playwright")
const fs = require("fs"), zlib = require("zlib"), { spawn } = require("child_process")
// Test klienta v prohlížeči proti falešnému Firebase. Spuštění: node tools/media-ui-test.js (potřebuje playwright a chromium, viz README).
// Zápisy aplikace se na konci přehrají proti skutečným pravidlům (RULES=cesta/k/database.rules.json, jinak database.rules.chat.json).
const path = require("path"), os = require("os")
const mock = require("./fake-firebase.js")
const SITE = path.join(__dirname, "..")
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "10chat-ui-"))
const rules = JSON.parse(fs.readFileSync(process.env.RULES || path.join(SITE, "database.rules.chat.json"), "utf8")).rules
const { apply } = require("./rulesim.js")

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
const seed = {
  membersByUid: { uid_me: "m1", uid_jan: "m2" }, rolesByUid: { uid_me: "Owner", uid_jan: "MEMBER" },
  members: { m1: { id: "m1", name: "Zdeněk", email: "zdenek@10men.cz", role: "Owner", voice: "1. TENOR" }, m2: { id: "m2", name: "Jan", email: "jan@10men.cz", role: "MEMBER", voice: "1. BAS" } },
  chat: { rooms: { gen: { type: "channel", cid: "gen", name: "Obecné", roles: { MEMBER: true, ART: true, ADMIN: true, GUEST: true }, order: 1, createdBy: "uid_me", createdAt: now - 1e6 } },
    users: { uid_me: { email: "zdenek@10men.cz", joinedAt: now - 1e6, seen: now - 1e5 }, uid_jan: { email: "jan@10men.cz", joinedAt: now - 1e6, seen: now - 1e5 } },
    messages: { gen: { k0001: { uid: "uid_jan", text: "Ahoj, kdo vezme aparát na sobotní zkoušku?", ts: now - 600000 } } } }
}
const uploads = new Map()
;(async () => {
  const srv = spawn("python3", ["-m", "http.server", "8765", "--directory", SITE], { stdio: "ignore" })
  await new Promise(r => setTimeout(r, 900))
  const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] })
  const results = []
  const t = (n, ok, info = "") => { results.push(ok); console.log((ok ? "OK   " : "FAIL ") + n + (info ? "  " + info : "")) }

  async function session(ctxOpts, url) {
    const ctx = await browser.newContext({ permissions: ["camera"], ...ctxOpts, serviceWorkers: "block" })
    await ctx.addInitScript(s => { try { if (!localStorage.getItem("__seeded")) { localStorage.setItem("__seed", s); localStorage.setItem("__seeded", "1") } } catch {} }, JSON.stringify(seed))
    const errors = []
    const page = await ctx.newPage()
    page.on("pageerror", e => errors.push("pageerror: " + e.message))
    page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|Permissions policy violation/.test(m.text())) errors.push("console: " + m.text()) })
    await page.route("**/firebasejs/**", r => {
      const u = r.request().url(), body = /firebase-app/.test(u) ? mock.APP : /firebase-auth/.test(u) ? mock.AUTH : mock.DB
      r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body })
    })
    await page.route(/cloudfunctions\.net/, async r => {
      const req = r.request(), u = new URL(req.url()), cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "POST,OPTIONS" }
      if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors })
      if (/chatUpload/.test(u.pathname)) {
        const nm = u.searchParams.get("name"), kind = u.searchParams.get("kind"), buf = req.postDataBuffer(), id = Math.random().toString(16).slice(2, 14).padEnd(24, "a")
        const url = `https://firebasestorage.googleapis.com/v0/b/base-39f52.firebasestorage.app/o/${encodeURIComponent((kind === "sticker" ? "chat-stickers/uid_me/" : "chat-files/gen/") + id + "/" + nm)}?alt=media&token=tok`
        uploads.set(url, buf)
        const mime = /\.png$/i.test(nm) ? "image/png" : /\.jpe?g$/i.test(nm) ? "image/jpeg" : /\.pdf$/i.test(nm) ? "application/pdf" : /\.mp3$/i.test(nm) ? "audio/mpeg" : ""
        return r.fulfill({ contentType: "application/json", headers: cors, body: JSON.stringify({ success: true, file: { id, name: nm, mime, size: buf.length, url } }) })
      }
      if (/chatGifs/.test(u.pathname)) {
        const q = JSON.parse(req.postData() || "{}").q
        if (q === "chyba") return r.fulfill({ status: 503, contentType: "application/json", headers: cors, body: JSON.stringify({ error: "GIFy zatím nejsou zapnuté (chybí klíč Giphy)." }) })
        const gifs = Array.from({ length: 6 }, (_, i) => ({ id: "g" + i, u: `https://media${i}.giphy.com/media/x${i}/giphy.gif`, p: `https://media${i}.giphy.com/media/x${i}/200.gif`, w: 240, h: 180, t: "GIF " + (q || "trend") + " " + i }))
        return r.fulfill({ contentType: "application/json", headers: cors, body: JSON.stringify({ success: true, gifs }) })
      }
      r.fulfill({ status: 404, headers: cors, body: "{}" })
    })
    await page.route("https://firebasestorage.googleapis.com/**", r => { const b = uploads.get(r.request().url()); r.fulfill(b ? { body: b, contentType: /\.png/.test(r.request().url()) ? "image/png" : "application/octet-stream" } : { status: 404 }) })
    await page.route("https://media*.giphy.com/**", r => r.fulfill({ body: GIF1, contentType: "image/gif" }))
    await page.goto(url)
    return { ctx, page, errors }
  }

  // ── Počítač ──
  {
    const { page, errors } = await session({ viewport: { width: 1280, height: 820 } }, "http://localhost:8765/?platform=android")
    await page.waitForSelector("#panel-rooms .room", { timeout: 8000 })
    await page.click("#panel-rooms .room:not(.feed-row) >> nth=0")
    await page.waitForSelector("#msg-input")
    t("v composeru je tlačítko přílohy a samolepek", !!(await page.$("[data-act=attach]")) && !!(await page.$("[data-act=media-pick]")))
    t("pole pro zprávu: text vlevo, vedle tlačítka (foťák, emoji, fotka, soubor, samolepky a GIF), vpravo Odeslat", await page.evaluate(() => { const c = document.querySelector(".composer .comp"), r = x => c.querySelector(x).getBoundingClientRect(), a = [...c.querySelectorAll(".fc-tools [data-act]")].map(x => x.dataset.act).join(); return a === "camera,comp-emoji,photo,attach,media-pick" && r("#msg-input").right <= r(".fc-tools").left + 2 && r(".fc-tools").right <= r(".send").left + 2 }))
    await page.fill("#msg-input", "Dlouhý text zprávy, ".repeat(14)); await page.dispatchEvent("#msg-input", "input")
    t("dlouhý text přesune tlačítka pod pole a po vymazání zpět", await (async () => { const multi = await page.evaluate(() => { const c = document.querySelector(".composer .comp"); return c.classList.contains("multi") && c.querySelector("#msg-input").getBoundingClientRect().bottom <= c.querySelector(".fc-tools").getBoundingClientRect().top + 2 }); await page.fill("#msg-input", ""); await page.dispatchEvent("#msg-input", "input"); return multi && await page.evaluate(() => !document.querySelector(".composer .comp").classList.contains("multi")) })())
    await page.click("[data-act=comp-emoji]"); await page.waitForSelector(".pop .emo, .emoji-grid .emo"); await page.click(".emo >> nth=0")
    t("tlačítko emoji vloží emoji do pole", (await page.inputValue("#msg-input")).length > 0); await page.fill("#msg-input", ""); await page.dispatchEvent("#msg-input", "input")
    await page.click("[data-act=camera]"); await page.waitForSelector(".cam video", { timeout: 4000 }).catch(() => {})
    t("odkazy na videa se změní v přehrávače jen z pevně daných služeb a jen podle ID", await page.evaluate(async () => {
      const { embedsOf } = await import("/util.js"), g = x => embedsOf(x).map(e => e.src).join("|")
      return g("https://www.instagram.com/reel/CuE2WNQs6vH/?igsh=abc") === "https://www.instagram.com/reel/CuE2WNQs6vH/embed/"
        && g("https://instagram.com/uzivatel/p/CuE2WNQs6vH/") === "https://www.instagram.com/p/CuE2WNQs6vH/embed/"
        && g("https://youtu.be/dQw4w9WgXcQ?t=5") === "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"
        && g("https://www.youtube.com/watch?feature=share&v=dQw4w9WgXcQ") === "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"
        && g("https://youtube.com/shorts/dQw4w9WgXcQ") === "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"
        && g("https://www.tiktok.com/@kdosi/video/7106594312292453675") === "https://www.tiktok.com/embed/v2/7106594312292453675"
        && g("https://vimeo.com/76979871") === "https://player.vimeo.com/video/76979871"
        && g("https://www.kkinstagram.com/reel/DgIf7H2RRtE/?jplx=MWU0bW") === "https://www.instagram.com/reel/DgIf7H2RRtE/embed/"
        && g("https://d.ddinstagram.com/p/DgIf7H2RRtE/") === "https://www.instagram.com/p/DgIf7H2RRtE/embed/"
        && embedsOf("https://www.kkinstagram.com/reel/DgIf7H2RRtE/")[0].url === "https://www.instagram.com/reel/DgIf7H2RRtE/"
    }))
    t("podvržené a nepodporované odkazy přehrávač nevytvoří", await page.evaluate(async () => {
      const { embedsOf } = await import("/util.js")
      return ["https://evil.com/?u=https://www.instagram.com/reel/CuE2WNQs6vH/", "https://instagram.com.evil.com/reel/CuE2WNQs6vH/", "https://kkinstagram.com.evil.com/reel/CuE2WNQs6vH/", "https://evilkkinstagram.com/reel/CuE2WNQs6vH/", "http://www.instagram.com/reel/CuE2WNQs6vH/", "https://youtu.be/dQw4w9WgXcQxx", "https://www.instagram.com/uzivatel/", "https://example.com/video.mp4", "javascript:alert(1)"].every(u => !embedsOf(u).length)
        && embedsOf("https://youtu.be/dQw4w9WgXcQ https://youtu.be/aaaaaaaaaaa https://youtu.be/bbbbbbbbbbb").length === 2
    }))
    t("foťák na počítači otevře okno s náhledem z kamery", !!(await page.$(".cam video")) && !!(await page.$("#cam-shot")))
    await page.waitForFunction(() => document.querySelector(".cam video")?.videoWidth > 0, null, { timeout: 5000 }).catch(() => {})
    await page.click("#cam-shot"); await page.waitForSelector(".tray-item", { timeout: 6000 }).catch(() => {}); await page.waitForTimeout(600)
    t("Vyfotit přidá fotku do zásobníku příloh a okno se zavře", (await page.$$(".tray-item")).length === 1 && !(await page.$(".cam video")) && /foto-.*\.jpg/.test(await page.textContent(".tray-item")), JSON.stringify({ n: (await page.$$(".tray-item")).length, cam: !!(await page.$(".cam video")), txt: (await page.textContent("#tray").catch(() => "")).slice(0, 80) }))
    await page.click("[data-act=tray-del]").catch(() => {})

    fs.writeFileSync(OUT + "/foto.png", photo); fs.writeFileSync(OUT + "/noty.pdf", Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(5000, 32)])); fs.writeFileSync(OUT + "/nahravka.mp3", Buffer.concat([Buffer.from("ID3"), Buffer.alloc(3000, 1)]))
    await page.setInputFiles("#file-in", [OUT + "/foto.png", OUT + "/noty.pdf", OUT + "/nahravka.mp3"])
    await page.waitForSelector(".tray-item.ok >> nth=2", { timeout: 6000 }).catch(() => {})
    t("tři soubory se nahrály a jsou v zásobníku", (await page.$$(".tray-item.ok")).length === 3, "stavy: " + (await page.$$eval(".tray-item", els => els.map(e => e.className.replace("tray-item ", "") + ":" + e.textContent.trim().slice(-60)).join(" | "))) + " " + JSON.stringify(errors.slice(-3)))
    await page.screenshot({ path: OUT + "/d1-tray.png" })
    await page.click("#msg-input"); await page.keyboard.type("Noty a nahrávka ze zkoušky"); await page.keyboard.press("Enter")
    await page.waitForSelector(".msg.mine .att-img", { timeout: 4000 }).catch(() => {})
    t("odeslaná zpráva zobrazí obrázek, soubor i audio", !!(await page.$(".msg.mine .att-img img")) && !!(await page.$(".msg.mine a.att-file")) && !!(await page.$(".msg.mine audio")))
    t("zpráva s obrázkem, souborem a audiem není bez bubliny (smíšené přílohy)", await page.evaluate(() => { const m = document.querySelector(".msg.mine .att-img")?.closest(".msg"); return !!m && !m.classList.contains("media-only") }))
    t("zásobník se po odeslání vyprázdnil", (await page.$$(".tray-item")).length === 0)
    await page.waitForTimeout(400)
    t("obrázek se skutečně načetl", await page.$eval(".msg.mine .att-img img", i => i.naturalWidth > 0).catch(() => false))

    await page.click(".msg.mine .att-img"); await page.waitForSelector(".lb-img")
    t("klepnutí na obrázek otevře náhled", true); await page.screenshot({ path: OUT + "/d2-lightbox.png" }); await page.keyboard.press("Escape")

    await page.click("[data-act=media-pick]"); await page.waitForSelector(".pop.media .mp-e")
    t("okno výběru se vejde na obrazovku", await page.$eval(".pop.media", e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth }))
    await page.screenshot({ path: OUT + "/d3-picker.png" })
    await page.click(".pop.media .mp-e >> nth=0"); await page.waitForSelector(".msg.sticker-only .stk-e", { timeout: 3000 }).catch(() => {})
    t("emoji samolepka se odešle jako samostatná velká", !!(await page.$(".msg.sticker-only .stk-e")))
    fs.writeFileSync(OUT + "/logo.png", stk)
    await page.click("[data-act=media-pick]"); await page.waitForSelector(".pop.media .mp-add")
    await page.setInputFiles("#mp-file", OUT + "/logo.png")
    await page.waitForSelector(".pop.media .mp-st", { timeout: 6000 }).catch(() => {})
    t("vlastní samolepka se přidala do knihovny", !!(await page.$(".pop.media .mp-st img")))
    await page.screenshot({ path: OUT + "/d4-picker-custom.png" })
    await page.click(".pop.media .mp-st >> nth=0"); await page.waitForSelector(".msg.sticker-only .stk img", { timeout: 4000 }).catch(() => {})
    t("vlastní samolepka se odešle", !!(await page.$(".msg.sticker-only .stk img")))
    await page.click("[data-act=media-pick]"); await page.click(".pop.media [data-tab=gif]"); await page.waitForSelector(".pop.media .mp-gif", { timeout: 3000 }).catch(() => {})
    t("karta GIF načte nabídku", (await page.$$(".pop.media .mp-gif")).length === 6)
    await page.fill("#mp-q", "chyba"); await page.waitForSelector(".mp-hint", { timeout: 3000 }).catch(() => {})
    t("chybějící klíč Giphy dá srozumitelnou hlášku", /nejsou zapnuté/.test(await page.textContent(".mp-body") || ""), (await page.textContent(".mp-body") || "").slice(0, 80))
    await page.fill("#mp-q", "kocka"); await page.waitForSelector(".pop.media .mp-gif", { timeout: 3000 })
    await page.screenshot({ path: OUT + "/d5-gif.png" })
    await page.click(".pop.media .mp-gif >> nth=1"); await page.waitForSelector(".msg .gif img", { timeout: 3000 }).catch(() => {})
    t("GIF se odešle", !!(await page.$(".msg .gif img")))
    t("samotný GIF je bez bubliny (jen zaoblené rohy)", await page.evaluate(() => { const m = [...document.querySelectorAll(".msg")].find(x => x.querySelector(".gif")); if (!m || !m.classList.contains("media-only")) return false; const b = getComputedStyle(m.querySelector(".bubble")), g = getComputedStyle(m.querySelector(".gif")); return b.backgroundColor === "rgba(0, 0, 0, 0)" && parseFloat(b.paddingLeft) === 0 && parseFloat(g.borderTopLeftRadius) >= 12 }))
    t("zpráva s textem a obrázkem si bublinu nechává", await page.evaluate(() => { const m = [...document.querySelectorAll(".msg")].find(x => x.querySelector(".msg-text") && x.querySelector(".att-img")); return !m || !m.classList.contains("media-only") }))
    await page.waitForTimeout(500)
    t("seznam zůstal u dna i po načtení obrázků", await page.evaluate(() => { const l = document.querySelector("#list"); return l.scrollHeight - l.scrollTop - l.clientHeight < 120 }))
    await page.hover(".msg.mine >> nth=0"); await page.click(".msg.mine >> nth=0 >> [data-act=reply]")
    t("citace přílohy ukazuje popis, ne prázdno", /Obrázek|Přílohy|Soubor|Noty/.test(await page.textContent(".reply-banner") || ""), (await page.textContent(".reply-banner") || "").trim())
    await page.keyboard.press("Escape")
    const last = await page.evaluate(() => Object.values(__tree.chat.rooms)[0].lastS)
    t("poslední zpráva v kanálu má popis (GIF)", last === "GIF", String(last))
    await page.evaluate(async () => {
      const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(200)], "poznamky.txt", { type: "text/plain" }))
      document.querySelector("#main").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }))
    })
    await page.waitForSelector(".tray-item", { timeout: 3000 }).catch(() => {})
    t("přetažení souboru ho přidá do zásobníku", (await page.$$(".tray-item")).length === 1)
    await page.click("[data-act=tray-del]"); t("soubor jde ze zásobníku odebrat", (await page.$$(".tray-item")).length === 0)
    await page.setInputFiles("#file-in", { name: "velky.pdf", mimeType: "application/pdf", buffer: Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(9 * 1024 * 1024)]) })
    await page.waitForSelector(".tray-item.err", { timeout: 4000 }).catch(() => {})
    t("příliš velký soubor se odmítne srozumitelně", /větší než 8 MB/.test(await page.textContent(".tray-item.err") || ""))
    await page.click("[data-act=tray-del]")
    await page.screenshot({ path: OUT + "/d6-conversation.png" })
    await page.fill("#msg-input", "Podívej https://youtu.be/dQw4w9WgXcQ"); await page.press("#msg-input", "Enter"); await page.waitForSelector(".msg.mine .embed.yt iframe", { timeout: 5000 }).catch(() => {})
    t("zpráva s odkazem na video má přehrávač v izolovaném rámu a odkaz zůstane", await page.evaluate(() => { const m = document.querySelector(".msg.mine .embed.yt")?.closest(".msg"); const f = m?.querySelector(".embed.yt iframe"); return !!f && /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ$/.test(f.src) && f.getAttribute("sandbox").includes("allow-scripts") && !f.getAttribute("sandbox").includes("allow-top-navigation") && !!m.querySelector(".msg-text a") }))
    t("embedOnly: jen odkaz (odkazy) na video ano, text navíc ne", await page.evaluate(async () => { const { embedOnly } = await import("/util.js"); return embedOnly("https://youtu.be/dQw4w9WgXcQ") && embedOnly("  https://youtu.be/dQw4w9WgXcQ   https://vimeo.com/76979871 ") && !embedOnly("Podívej https://youtu.be/dQw4w9WgXcQ") && !embedOnly("https://example.com/a") && !embedOnly("") }))
    await page.fill("#msg-input", "https://youtu.be/dQw4w9WgXcQ"); await page.press("#msg-input", "Enter"); await page.waitForSelector(".msg.mine.media-only .embed.yt iframe", { timeout: 5000 }).catch(() => {})
    t("zpráva jen s odkazem na video: samotné video bez bubliny a bez textu odkazu, pod ním malý odkaz na zdroj", await page.evaluate(() => { const m = document.querySelector(".msg.mine.media-only .embed.yt")?.closest(".msg"); if (!m) return false; const b = getComputedStyle(m.querySelector(".bubble")); return !m.querySelector(".msg-text") && b.backgroundColor === "rgba(0, 0, 0, 0)" && parseFloat(b.paddingLeft) === 0 && /Otevřít na YouTube/.test(m.querySelector(".embed-src")?.textContent || "") && m.querySelector(".embed-src").href === "https://youtu.be/dQw4w9WgXcQ" }))
    t("Instagram: rámu se záhlaví ořízne (rám posunutý nahoru) a poměr stran dostane z výšky obsahu", await page.evaluate(() => { const css = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules] } catch { return [] } }).map(r => r.cssText).join("\n"); return /\.embed\.ig iframe \{[^}]*top: -54px/.test(css) && /\.embed\.ig \{[^}]*aspect-ratio: 4 \/ 5/.test(css) }))
    t("žádné chyby v konzoli (počítač)", !errors.length, errors.slice(0, 3).join(" | "))

    const log = await page.evaluate(() => __mockLog)
    const emails = { uid_me: "zdenek@10men.cz", uid_jan: "jan@10men.cz" }
    let tree = JSON.parse(JSON.stringify(seed)), bad = 0, n = 0
    for (const op of log) { const r = apply(rules, tree, op.uid, emails[op.uid], op); n++; if (!r.ok) { bad++; console.log("   zamítnuto pravidly:", op.op, op.path, JSON.stringify(op.value).slice(0, 140), "→", r.why) } else tree = r.tree }
    t(`všech ${n} zápisů aplikace projde skutečnými pravidly`, bad === 0)
  }

  // ── Telefon ──
  {
    const { page, errors } = await session({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, "http://localhost:8765/?platform=ios")
    await page.waitForSelector("#panel-rooms .room", { timeout: 8000 }); await page.click("#panel-rooms .room:not(.feed-row) >> nth=0"); await page.waitForSelector("#msg-input")
    await page.setInputFiles("#file-in", [OUT + "/foto.png", OUT + "/noty.pdf"]); await page.waitForSelector(".tray-item.ok >> nth=1", { timeout: 6000 }).catch(() => {})
    await page.tap("#btn-send"); await page.waitForSelector(".msg.mine .att-img", { timeout: 4000 }).catch(() => {})
    await page.tap("[data-act=media-pick]"); await page.waitForSelector(".mp-sheet .mp-e", { timeout: 3000 }).catch(() => {})
    t("na telefonu se výběr otevře jako dolní list", !!(await page.$(".mp-sheet .mp-e")))
    await page.screenshot({ path: OUT + "/m1-picker.png" })
    await page.tap(".mp-sheet .mp-e >> nth=3"); await page.waitForTimeout(500)
    await page.screenshot({ path: OUT + "/m2-conversation.png" })
    await page.keyboard.press("Escape"); await page.evaluate(() => { document.querySelector("#modal-root").innerHTML = "" }); await page.waitForTimeout(200)
    const [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout: 4000 }).catch(() => null), page.tap("[data-act=camera]")])
    t("foťák na telefonu otevře nativní fotoaparát (capture, jen obrázky), ne okno s náhledem", !!chooser && await page.evaluate(() => { const f = document.querySelector("#file-in"); return f.getAttribute("capture") === "environment" && f.accept === "image/*" && !document.querySelector(".cam video") }))
    if (chooser) await chooser.setFiles([]).catch(() => {})
    await page.tap("[data-act=photo]").catch(() => {}); await page.waitForTimeout(150)
    t("tlačítko fotky po foťáku už capture nemá (otevře galerii)", await page.evaluate(() => { const f = document.querySelector("#file-in"); return !f.hasAttribute("capture") && f.accept === "image/*" }))
    t("pole pro zprávu na telefonu je dvouřádkové (text nahoře celou šířkou, pod ním tlačítka a vpravo Odeslat) a má správnou výšku", await page.evaluate(() => { const c = document.querySelector(".composer .comp"), ta = c.querySelector("#msg-input"), r = x => c.querySelector(x).getBoundingClientRect(); return ta.clientHeight >= 36 && r("#msg-input").bottom <= r(".fc-tools").top + 2 && r(".send").left >= r(".fc-tools").right - 1 && r("#msg-input").width > c.getBoundingClientRect().width * 0.8 }))
    t("třída vp-short (okno nižší než obrazovka) vynuluje dolní bezpečnou oblast: pole pro zprávu má pak dole jen 10 px", await page.evaluate(() => { document.activeElement?.blur?.(); const st = document.createElement("style"); st.textContent = ":root{--safe-b:34px}"; document.head.appendChild(st); const c = document.querySelector(".composer"), a = getComputedStyle(c).paddingBottom; document.documentElement.classList.add("vp-short"); const b = getComputedStyle(c).paddingBottom; document.documentElement.classList.remove("vp-short"); st.remove(); return a === "22px" && b === "10px" }))
    await page.waitForTimeout(1200)
    t("v normálním okně se meta viewport nemění (oprava zkráceného okna na iPhonu se spouští jen ve zkráceném stavu)", await page.evaluate(() => !window.__kick && !/minimum-scale/.test(document.querySelector("meta[name=viewport]").content) && !document.documentElement.classList.contains("vp-short")))
    t("žádné chyby v konzoli (telefon)", !errors.length, errors.slice(0, 3).join(" | "))
  }
  await browser.close(); srv.kill()
  const bad = results.filter(x => !x).length
  console.log("Snímky obrazovky:", OUT)
  console.log(bad ? `\n${bad} z ${results.length} selhalo` : `\nVšech ${results.length} kontrol prošlo`)
  process.exit(bad ? 1 : 0)
})().catch(e => { console.error(e); process.exit(2) })
