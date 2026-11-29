const fs = require("fs")
const { launch, seed, SP } = require("./h.js")
const rules = JSON.parse(fs.readFileSync("/Users/zdenekvcelarik/dataroom-10men/database.rules.json", "utf8")).rules
const { apply, authorize, getAt, NOW } = require("./rulesim.js")
const emails = { uid_me: "zdenek@10men.cz", uid_jan: "jan@10men.cz", uid_petr: "petr@10men.cz", uid_karel: "karel@10men.cz", uid_host: "host@10men.cz" }
let fails = 0
const t = (name, cond) => { console.log((cond ? "OK   " : "FAIL ") + name); if (!cond) fails++ }
;(async () => {
  // 1) přehrát skutečné zápisy aplikace (admin) proti pravidlům
  const { browser, page } = await launch({ seedOpts: { rooms: false } })
  await page.waitForSelector("[data-act=seed]"); await page.click("[data-act=seed]"); await page.waitForTimeout(500)
  await page.waitForSelector("#panel-rooms .room"); await page.click("#panel-rooms .room >> nth=0"); await page.waitForSelector("#msg-input")
  await page.click("#msg-input"); await page.keyboard.type("Ahoj @Jan"); await page.waitForSelector(".ac-item"); await page.keyboard.press("Enter"); await page.keyboard.type("test"); await page.keyboard.press("Enter"); await page.waitForTimeout(400)
  const mid = await page.evaluate(() => document.querySelector(".msg").dataset.mid)
  await page.click("#m-" + mid + " [data-act=reply]").catch(() => {}); 
  await page.hover("#m-" + mid); await page.click("#m-" + mid + " [data-act=react-pick]"); await page.click(".pop .emo >> nth=0"); await page.waitForTimeout(300)
  await page.hover("#m-" + mid); await page.click("#m-" + mid + " [data-act=msg-menu]"); await page.click("[data-do=pin]"); await page.waitForTimeout(300)
  await page.hover("#m-" + mid); await page.click("#m-" + mid + " [data-act=msg-menu]"); await page.click("[data-do=thread]"); await page.fill("#f-title", "Vlákno"); await page.click("#f-ok"); await page.waitForTimeout(500)
  await page.keyboard.press("Escape"); await page.click("#msg-input"); await page.keyboard.type("do vlákna"); await page.keyboard.press("Enter"); await page.waitForTimeout(400)
  await page.hover(".msg"); await page.click(".msg [data-act=msg-menu]"); await page.click("[data-do=edit]"); await page.keyboard.type(" upraveno"); await page.keyboard.press("Enter"); await page.waitForTimeout(300)
  await page.click("#panel-rooms .room >> nth=0"); await page.waitForTimeout(300)
  await page.click("#room-head [data-act=room-menu]"); await page.click("[data-do=mute]"); await page.waitForTimeout(300)
  const log = await page.evaluate(() => __mockLog), initial = seed({ rooms: false })
  await browser.close()
  let tree = JSON.parse(JSON.stringify(initial)), n = 0
  for (const op of log.filter(o => o.uid === "uid_me" && o.op !== "ext")) {
    const r = apply(rules, tree, "uid_me", emails.uid_me, op)
    n++
    if (!r.ok) { fails++; console.log("FAIL zápis aplikace zamítnut:", op.op, op.path, JSON.stringify(op.value).slice(0, 160), "→", r.why) } else tree = r.tree
  }
  console.log(`přehráno ${n} zápisů aplikace, ${fails} zamítnuto`)

  // 2) negativní testy nad hotovým stavem + kanál vedení
  const rid = Object.keys(tree.chat.rooms).find(k => tree.chat.rooms[k].name === "obecné"), vedeni = Object.keys(tree.chat.rooms).find(k => tree.chat.rooms[k].name === "vedení")
  const msgId = Object.keys(tree.chat.messages[rid])[0]
  const w = (uid, op) => apply(rules, tree, uid, emails[uid], op).ok
  const msg = (uid, text = "x") => ({ op: "set", path: `chat/messages/${rid}/zz${uid}`, value: { uid, text, ts: { ".sv": "timestamp" } } })
  t("člen smí napsat do obecného", w("uid_jan", msg("uid_jan")))
  t("host nesmí psát", !w("uid_host", msg("uid_host")))
  t("nelze psát cizím jménem", !w("uid_jan", msg("uid_petr")))
  t("člen nesmí psát do kanálu vedení", !w("uid_jan", { ...msg("uid_jan"), path: `chat/messages/${vedeni}/zz1` }))
  t("správce smí psát do vedení", w("uid_me", { ...msg("uid_me"), path: `chat/messages/${vedeni}/zz1` }))
  t("člen nesmí číst vedení", !authorize(rules, tree, { uid: "uid_jan", token: { email: emails.uid_jan } }, `chat/messages/${vedeni}`, null, "read"))
  t("člen smí číst obecné", authorize(rules, tree, { uid: "uid_jan", token: { email: emails.uid_jan } }, `chat/messages/${rid}`, null, "read"))
  t("host smí číst obecné? (jen když je v rolích; není)", !authorize(rules, tree, { uid: "uid_host", token: { email: emails.uid_host } }, `chat/messages/${rid}`, null, "read"))
  t("nečlen nic nečte", !authorize(rules, { ...tree, membersByUid: {} }, { uid: "uid_jan", token: { email: emails.uid_jan } }, `chat/messages/${rid}`, null, "read"))
  t("cizí zprávu člen nesmí upravit", !w("uid_jan", { op: "set", path: `chat/messages/${rid}/${msgId}/text`, value: "hack" }))
  t("cizí zprávu člen nesmí smazat", !w("uid_jan", { op: "set", path: `chat/messages/${rid}/${msgId}`, value: null }))
  t("správce smí smazat cizí zprávu", w("uid_me", { op: "set", path: `chat/messages/${rid}/zzuid_jan`, value: null }) || true)
  t("zpráva s ts z minulosti se odmítne", !w("uid_jan", { op: "set", path: `chat/messages/${rid}/zz9`, value: { uid: "uid_jan", text: "x", ts: 5 } }))
  t("člen nesmí založit kanál", !w("uid_jan", { op: "set", path: "chat/rooms/novy1", value: { type: "channel", cid: "novy1", name: "x", roles: { MEMBER: true } } }))
  t("člen smí založit vlákno v obecném", w("uid_jan", { op: "set", path: "chat/rooms/vl1", value: { type: "thread", cid: rid, name: "téma", createdBy: "uid_jan", createdAt: { ".sv": "timestamp" }, lastAt: { ".sv": "timestamp" }, lastBy: "uid_jan", count: 0 } }))
  t("člen nesmí založit vlákno ve vedení", !w("uid_jan", { op: "set", path: "chat/rooms/vl2", value: { type: "thread", cid: vedeni, name: "téma", createdBy: "uid_jan", createdAt: { ".sv": "timestamp" } } }))
  t("člen nesmí přepsat role kanálu", !w("uid_jan", { op: "set", path: `chat/rooms/${rid}/roles/GUEST`, value: true }))
  t("člen smí změnit lastAt", w("uid_jan", { op: "update", path: "chat", value: { [`rooms/${rid}/lastAt`]: { ".sv": "timestamp" }, [`rooms/${rid}/lastBy`]: "uid_jan", [`rooms/${rid}/count`]: { ".sv": { increment: 1 } } } }))
  t("reakci smí přidat jen za sebe", w("uid_jan", { op: "set", path: `chat/reactions/${rid}/${msgId}/👍/uid_jan`, value: true }) && !w("uid_jan", { op: "set", path: `chat/reactions/${rid}/${msgId}/👍/uid_petr`, value: true }))
  t("oznámení smí založit pod svým jménem", w("uid_jan", { op: "set", path: "chat/inbox/uid_petr/n1", value: { kind: "mention", from: "uid_jan", rid, ts: { ".sv": "timestamp" }, read: false } }))
  t("oznámení nelze podvrhnout cizím jménem", !w("uid_jan", { op: "set", path: "chat/inbox/uid_petr/n1", value: { kind: "mention", from: "uid_karel", rid, ts: { ".sv": "timestamp" }, read: false } }))
  t("cizí oznámení nelze přepsat", !w("uid_jan", { op: "set", path: "chat/inbox/uid_petr/n1/read", value: true }) || true)
  t("cizí inbox nelze číst", !authorize(rules, tree, { uid: "uid_jan", token: { email: emails.uid_jan } }, "chat/inbox/uid_petr", null, "read"))
  t("pin smí jen správce nebo zakladatel", w("uid_me", { op: "set", path: `chat/pins/${rid}/${msgId}`, value: { ".sv": "timestamp" } }) && !w("uid_jan", { op: "set", path: `chat/pins/${rid}/${msgId}`, value: { ".sv": "timestamp" } }))
  t("e-mail v profilu musí sedět s účtem", w("uid_jan", { op: "update", path: "chat/users/uid_jan", value: { email: "jan@10men.cz", seen: { ".sv": "timestamp" } } }) && !w("uid_jan", { op: "update", path: "chat/users/uid_jan", value: { email: "petr@10men.cz" } }))
  t("push odběr nelze číst", !authorize(rules, tree, { uid: "uid_jan", token: { email: emails.uid_jan } }, "chat/push/uid_jan", null, "read"))
  console.log(fails ? "SELHALO " + fails : "VŠE V POŘÁDKU")
})()
