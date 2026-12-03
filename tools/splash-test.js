const { webkit } = require("playwright")
const fs = require("fs"), path = require("path"), os = require("os"), { spawn } = require("child_process")
// Test úvodní obrazovky (splash): logo 10chat se objeví, po načtení odezní, v tmavém režimu a na Androidu má správné barvy. Spuštění: node tools/splash-test.js
const mock = require("./fake-firebase.js")
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "10chat-splash-"))
const now = Date.now()
const seed = {
  membersByUid: { uid_me: "m0" }, rolesByUid: { uid_me: "ADMIN" },
  members: { m0: { id: "m0", name: "Zdeněk Včelařík", email: "me@x.cz", role: "ADMIN" } },
  chat: {
    rooms: { gen: { type: "channel", cid: "gen", name: "Obecné", roles: { ADMIN: true }, order: 1, createdBy: "uid_me", createdAt: now - 1e6, lastAt: now - 6e4, lastBy: "uid_me", count: 1 } },
    users: { uid_me: { email: "me@x.cz", joinedAt: now - 1e6, seen: now } }, messages: { gen: { k1: { uid: "uid_me", text: "Ahoj", ts: now - 6e4 } } }
  }
}
;(async () => {
  const srv = spawn("python3", ["-m", "http.server", "8775", "--directory", path.join(__dirname, "..")], { stdio: "ignore" })
  await new Promise(r => setTimeout(r, 900))
  const browser = await webkit.launch()
  const results = []
  const t = (n, ok, info = "") => { results.push(ok); console.log((ok ? "OK   " : "FAIL ") + n + (info ? "  " + info : "")) }
  async function load(plat, dark, uid = "uid_me", vp = { width: 393, height: 852 }) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: vp.width < 600, isMobile: vp.width < 600, serviceWorkers: "block", colorScheme: dark ? "dark" : "light" })
    await ctx.addInitScript(([s, u]) => { localStorage.setItem("__seed", s); if (u) localStorage.setItem("__uid", u) }, [JSON.stringify(seed), uid])
    const page = await ctx.newPage(), errors = []
    page.on("pageerror", e => errors.push(e.message))
    await page.route("**/firebasejs/**", r => { const u = r.request().url(); r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: /firebase-app/.test(u) ? mock.APP : /firebase-auth/.test(u) ? mock.AUTH : mock.DB }) })
    await page.route(/cloudfunctions\\.net|fn\\.test/, r => r.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "{}" }))
    await page.goto(`http://localhost:8775/?platform=${plat}#/`, { waitUntil: "commit" })
    return { ctx, page, errors }
  }
  const boot = p => p.evaluate(() => { const b = document.querySelector("#boot"), l = b.querySelector(".splash-logo"), k = getComputedStyle(l), sp = getComputedStyle(l.querySelector("span")), r = l.getBoundingClientRect(); return { hidden: b.classList.contains("hidden"), out: b.classList.contains("out"), txt: l.textContent, fs: k.fontSize, fw: k.fontWeight, col: k.color, acc: sp.color, bg: getComputedStyle(b).backgroundColor, op: +k.opacity, cx: Math.round(r.x + r.width / 2), cy: Math.round(r.y + r.height / 2), spinner: !!b.querySelector(".spinner") } })

  for (const [plat, dark] of [["ios", false], ["ios", true], ["android", false]]) {
    const { ctx, page: p, errors } = await load(plat, dark)
    await p.waitForSelector(".splash-logo", { state: "attached" }); await p.waitForTimeout(150)
    let b = await boot(p)
    const L = `${plat}${dark ? " tmavý" : ""}`
    t(`${L}: splash je hned vidět, bez spinneru, logo „10chat“ 42 px / 700`, !b.hidden && b.txt === "10chat" && b.fs === "42px" && b.fw === "700" && !b.spinner, JSON.stringify(b))
    t(`${L}: logo je uprostřed obrazovky`, Math.abs(b.cx - 196) <= 2 && Math.abs(b.cy - 426) <= 12, `${b.cx},${b.cy}`)
    await p.waitForTimeout(500)
    b = await boot(p)
    t(`${L}: logo se plynule objeví (průhlednost ~1) a „chat“ má barvu akcentu`, b.op > 0.95 && b.acc !== b.col, `${b.op} ${b.col} / ${b.acc}`)
    await p.screenshot({ path: `${OUT}/${plat}${dark ? "-dark" : ""}-splash.png` })
    t(`${L}: pozadí splash je barva aplikace`, dark ? b.bg === "rgb(0, 0, 0)" : plat === "ios" ? b.bg === "rgb(242, 242, 247)" : /rgb/.test(b.bg), b.bg)
    await p.waitForSelector("#app:not(.hidden) #panel-rooms .room", { timeout: 8000 }); await p.waitForTimeout(1200)
    b = await boot(p)
    t(`${L}: po načtení splash odezní a zmizí`, b.hidden, JSON.stringify({ hidden: b.hidden, out: b.out }))
    await p.screenshot({ path: `${OUT}/${plat}${dark ? "-dark" : ""}-app.png` })
    t(`${L}: bez chyb v konzoli`, !errors.length, errors.join(" | "))
    await ctx.close()
  }
  // účet, který není člen: splash odezní a zůstane obrazovka „Zatím nejste člen“
  { const { ctx, page: p } = await load("ios", false, "uid_x")
    await p.waitForSelector("#denied:not(.hidden)", { timeout: 8000 }); await p.waitForTimeout(1500)
    const b = await boot(p)
    t("nečlen: splash zmizí a zůstane obrazovka „Zatím nejste člen“", b.hidden)
    await ctx.close() }
  // počítač
  { const { ctx, page: p } = await load("android", false, "uid_me", { width: 1280, height: 800 })
    await p.waitForSelector(".splash-logo", { state: "attached" }); await p.waitForTimeout(700)
    const b = await boot(p); t("počítač: splash se zobrazí a je uprostřed", !b.hidden && Math.abs(b.cx - 640) <= 2, `${b.cx}`)
    await p.waitForSelector("#app:not(.hidden)", { timeout: 8000 }); await p.waitForTimeout(1200)
    t("počítač: splash zmizí", (await boot(p)).hidden)
    await ctx.close() }
  // minimální doba: i při okamžitém načtení splash vydrží ~0,8 s
  { const { ctx, page: p } = await load("ios", false)
    await p.waitForSelector("#app:not(.hidden)", { state: "attached", timeout: 8000 })
    const ms = await p.evaluate(() => performance.now()); await p.waitForTimeout(Math.max(0, 600 - ms))
    t("splash nezmizí dřív než po ~0,8 s od načtení", !(await boot(p)).hidden && !(await boot(p)).out, `app připraven ${Math.round(ms)} ms`)
    await ctx.close() }
  console.log("Snímky: " + OUT)
  await browser.close(); srv.kill()
  const bad = results.filter(x => !x).length
  console.log(`\n${results.length - bad}/${results.length} v pořádku`); process.exit(bad ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
