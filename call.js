// Konferenční hovory (až 11 členů) přes LiveKit Cloud. Přístup a token řeší funkce chatCallToken, tady je přípravné okno, okno hovoru a stav hovorů v místnostech.
// Kdo je právě v hovoru místnosti: /chat/calls/{rid}/p/{uid} (zapisuje klient za sebe, při výpadku ho smaže onDisconnect). Zvuk a obraz teče přes LiveKit.
import { esc, ic, fmtTime } from "./util.js"

const FN = (globalThis.__CALL_FN) || "https://europe-west1-base-39f52.cloudfunctions.net/chatCallToken"
const LK_SRC = globalThis.__LK_SRC || "https://cdn.jsdelivr.net/npm/livekit-client@2.24.1/dist/livekit-client.umd.js"
const FN_SCHED = FN.replace(/chatCallToken$/, "chatCallSchedule")
const SCHED_ROLES = ["ADMIN", "Owner"]   // stejně jako zakládání akcí v 10base (server to kontroluje znovu)
export const MAX_CALL = 11
const WAIT = ms => new Promise(r => setTimeout(r, ms))

let lkP = null
const loadLk = () => lkP || (lkP = new Promise((res, rej) => {
  if (globalThis.LivekitClient) return res(globalThis.LivekitClient)
  const s = document.createElement("script")
  s.src = LK_SRC; s.async = true
  s.onload = () => globalThis.LivekitClient ? res(globalThis.LivekitClient) : rej(new Error("LiveKit se nenačetl"))
  s.onerror = () => { lkP = null; rej(new Error("Knihovnu pro hovory se nepodařilo načíst. Zkontrolujte připojení.")) }
  document.head.appendChild(s)
}))

const fmtDur = s => { const m = Math.floor(s / 60), h = Math.floor(m / 60); return (h ? h + ":" + String(m % 60).padStart(2, "0") : m) + ":" + String(s % 60).padStart(2, "0") }

// ── Zvuky (syntetizované, bez souborů) ──────────────────────────────
let ac = null
const audioCtx = () => { try { ac = ac || new (globalThis.AudioContext || globalThis.webkitAudioContext)() } catch {} return ac }
const unlockAudio = () => { const c = audioCtx(); if (c && c.state === "suspended") c.resume().catch(() => {}) }
function tones(list, vol = 0.14) {
  const c = audioCtx(); if (!c || c.state !== "running") return
  const t0 = c.currentTime + 0.03
  for (const [from, to, hz] of list) {
    const o = c.createOscillator(), g = c.createGain()
    o.type = "sine"; o.frequency.value = hz
    g.gain.setValueAtTime(0.0001, t0 + from)
    g.gain.exponentialRampToValueAtTime(vol, t0 + from + 0.02)
    g.gain.setValueAtTime(vol, t0 + to - 0.05)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + to)
    o.connect(g); g.connect(c.destination); o.start(t0 + from); o.stop(t0 + to + 0.02)
  }
}
const RING = {
  back: { every: 4000, list: [[0, 1, 425]] },
  incoming: { every: 3000, list: [[0, 0.18, 784], [0.22, 0.4, 988], [0.8, 0.98, 784], [1.02, 1.2, 988]], vibrate: [200, 100, 200] }
}
const RX = { thumb: "Palec nahoru", heart: "Srdce", sparkle: "Oslava", smile: "Úsměv" }
const CHIME = { in: [[0, 0.12, 660], [0.12, 0.26, 880]], out: [[0, 0.12, 880], [0.12, 0.26, 520]], hand: [[0, 0.12, 880], [0.16, 0.3, 1175]] }

export function createCall(h) {
  const { S, F, R } = h
  const st = { enabled: false, calls: {}, plans: {}, unsubs: {}, punsubs: {}, active: null, pre: null }
  const tiles = new Map()
  let overlay = null, bar = null, timer = 0, wake = null
  let ring = null
  const stopRing = kind => { if (ring && (!kind || ring.kind === kind)) { clearInterval(ring.iv); clearTimeout(ring.to); ring = null } }
  function startRing(kind, maxMs, rid) {
    stopRing()
    if (document.visibilityState !== "visible") return
    unlockAudio()
    const r = RING[kind], play = () => { tones(r.list); if (r.vibrate) try { navigator.vibrate?.(r.vibrate) } catch {} }
    play()
    ring = { kind, rid, iv: setInterval(play, r.every), to: setTimeout(() => stopRing(), maxMs) }
  }
  const chime = k => tones(CHIME[k], 0.1)
  globalThis.__callState = () => ({ ring: ring?.kind || "" }) // pro testy

  // ── Stav hovorů v místnostech ─────────────────────────────────────
  const canCall = room => !!room && S.role !== "GUEST" && !room.archived && h.levelOf(room) === "w"
  const peopleIn = rid => Object.keys(st.calls[rid] || {})
  const live = rid => peopleIn(rid).length > 0
  const inCall = rid => st.active?.rid === rid

  async function init() {
    try {
      const r = await fetch(FN)
      st.enabled = !!(await r.json()).enabled
    } catch { st.enabled = false }
    st.inited = true
    for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, unlockAudio, { passive: true })
    watch()
    h.rerender()
    tryPending()
    setInterval(() => { if (st.enabled && S.rid && scheduled(S.rid)) h.rerender() }, 60e3)   // pruh naplánovaného hovoru se s časem mění (dnes → začíná)
  }
  // sledování hovorů v místnostech, do kterých smí člen zavolat (pravidla dovolí číst jen je)
  function watch() {
    const want = new Set(st.enabled ? Object.entries(S.rooms).filter(([, r]) => canCall(r)).map(([id]) => id) : [])
    for (const rid of Object.keys(st.unsubs)) if (!want.has(rid)) { st.unsubs[rid](); delete st.unsubs[rid]; delete st.calls[rid]; if (ring?.rid === rid) stopRing() }
    for (const rid of Object.keys(st.punsubs)) if (!want.has(rid)) { st.punsubs[rid](); delete st.punsubs[rid]; delete st.plans[rid] }
    for (const rid of want) if (!st.punsubs[rid]) st.punsubs[rid] = F.onValue(R("plan/" + rid), s => { st.plans[rid] = s.val() || {}; h.rerender() }, () => {})
    for (const rid of want) if (!st.unsubs[rid]) {
      st.unsubs[rid] = F.onValue(R("calls/" + rid + "/p"), s => {
        const was = peopleIn(rid).length > 0, first = !(rid in st.calls)
        st.calls[rid] = s.val() || {}
        const now = peopleIn(rid)
        if (!first && !was && now.length && !inCall(rid) && !now.includes(S.uid) && !h.isMuted(rid)) startRing("incoming", 40000, rid)
        else if (ring?.kind === "incoming" && ring.rid === rid && (!now.length || now.includes(S.uid))) stopRing("incoming")
        h.rerender(); if (inCall(rid)) refreshAll()
      }, () => {})
    }
  }

  // ── Odkazy do rozhraní ─────────────────────────────────────────────
  function headBtn(rid) {
    if (!st.enabled || !canCall(S.rooms[rid])) return ""
    const n = peopleIn(rid).length, on = inCall(rid)
    return `<button class="icon-btn call-btn${n ? " live" : ""}${on ? " on" : ""}" data-act="call-open" data-rid="${esc(rid)}" aria-label="${on ? "Zpět do hovoru" : n ? "Připojit se k hovoru" : "Zahájit hovor"}" title="${on ? "Zpět do hovoru" : n ? "Připojit se k hovoru" : "Zahájit hovor"}">${ic("phone")}${n ? `<b class="tb-badge">${n}</b>` : ""}</button>`
  }
  function banner(rid) {
    if (st.enabled && rid && !live(rid) && !inCall(rid) && canCall(S.rooms[rid])) {
      const sc = scheduled(rid)
      if (sc) return `<div class="call-banner sched"><span class="call-ic" aria-hidden="true">${ic("calendar")}</span><span class="call-banner-t"><b>Naplánovaný hovor</b><small>${esc(sc.name)} · ${esc(whenText(sc.start))}</small></span>${canManage(sc) ? `<button class="icon-btn sm" data-act="call-plan-menu" data-rid="${esc(rid)}" aria-label="Upravit nebo zrušit naplánovaný hovor" title="Upravit nebo zrušit">${ic("more")}</button>` : ""}<button class="btn primary sm" data-act="call-open" data-rid="${esc(rid)}">Připojit se</button></div>`
    }
    if (!st.enabled || !rid || !live(rid) || inCall(rid) || !canCall(S.rooms[rid])) return ""
    const ids = peopleIn(rid), names = ids.slice(0, 3).map(u => esc(h.firstName(u))).join(", ") + (ids.length > 3 ? ` a ${ids.length - 3} další` : "")
    return `<div class="call-banner"><span class="call-dot" aria-hidden="true"></span><span class="call-banner-t"><b>Probíhá hovor</b><small>${names}</small></span><button class="btn primary sm" data-act="call-open" data-rid="${esc(rid)}">Připojit se</button></div>`
  }

  // ── Naplánované hovory (akce v 10base s odkazem na hovor) ─────────────
  const pad = n => String(n).padStart(2, "0")
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`
  const canSchedule = room => st.enabled && canCall(room)
  const canAkce = () => SCHED_ROLES.includes(S.role)
  // nejbližší naplánovaný hovor místnosti: začíná do 24 hodin, nebo ještě neskončil. Plán propsaný do 10base se řídí akcí tam (úprava času, zrušení, smazání).
  function scheduled(rid) {
    const now = Date.now(), all = h.akce?.() || {}, loaded = Object.keys(all).length > 0; let best = null
    for (const [id, p] of Object.entries(st.plans[rid] || {})) {
      if (!p) continue
      const a = p.akceId ? all[p.akceId] : null
      if (p.akceId && loaded && !a) continue
      const src = a || p
      if (!src.date || a?.is_template || /zruš|prob[eě]hl/i.test(a?.status || "")) continue
      const s = new Date(`${src.date}T${src.start || "00:00"}`).getTime(); if (Number.isNaN(s)) continue
      const e = src.end ? new Date(`${src.date}T${src.end}`).getTime() : s + 2 * 3600e3
      if (e < now || s > now + 24 * 3600e3) continue
      if (!best || s < best.start) best = { id, name: src.name || "Hovor", start: s, date: src.date, startS: src.start || "", endS: src.end || "", akce: !!p.akceId, mine: p.uid === S.uid }
    }
    return best
  }
  function whenText(ts) {
    const d = new Date(ts), day = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5)
    return `${day <= 0 ? "dnes" : day === 1 ? "zítra" : d.toLocaleDateString("cs-CZ", { weekday: "long" })} v ${hm(d)}`
  }
  async function planApi(body) {
    const token = await h.user().getIdToken()
    const r = await fetch(FN_SCHED, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify(body) })
    let j = null; try { j = await r.json() } catch {}
    if (!r.ok || !j?.success) throw new Error(j?.error || `Chyba serveru (${r.status})`)
    return j
  }
  const dayText = d => new Date(`${d}T12:00`).toLocaleDateString("cs-CZ", { weekday: "long", day: "numeric", month: "long" })
  const canManage = sc => sc.akce ? canAkce() : (sc.mine || h.isMod())
  // formulář pro nový plán, nebo (edit = výsledek scheduled()) pro úpravu a přesun
  function scheduleOpen(rid, edit) {
    const room = S.rooms[rid]
    if (!canSchedule(room)) return h.toast("Hovor se nepodařilo naplánovat: nemáte právo psát do této místnosti.")
    const d = new Date(); d.setSeconds(0, 0); d.setMinutes(Math.ceil(d.getMinutes() / 30) * 30)
    if (d - Date.now() < 15 * 60e3) d.setMinutes(d.getMinutes() + 30)
    const e = new Date(d.getTime() + 3600e3), endOk = ymd(e) === ymd(d)
    const v = edit ? { name: edit.name, date: edit.date, start: edit.startS, end: edit.endS } : { name: "Hovor – " + room.name, date: ymd(d), start: hm(d), end: endOk ? hm(e) : "" }
    const sch = st.sch = { rid, edit, akce: !edit && canAkce(), busy: false }
    const el = h.openModal({
      title: edit ? "Upravit naplánovaný hovor" : "Naplánovat hovor", kind: "call-sch",
      body: `<p class="call-pre-room">${esc(h.roomTitle(room))}</p>
        <label class="fld"><span>Název</span><input id="cs-name" maxlength="120" value="${esc(v.name)}" autofocus></label>
        <div class="call-sch-row"><label class="fld"><span>Den</span><input id="cs-date" type="date" min="${ymd(new Date())}" value="${esc(v.date)}"></label>
          <label class="fld"><span>Od</span><input id="cs-start" type="time" value="${esc(v.start)}"></label>
          <label class="fld"><span>Do</span><input id="cs-end" type="time" value="${esc(v.end || "")}"></label></div>
        ${!edit && canAkce() ? `<div class="set-row"><div><b>Propsat jako akci do 10base</b><small>Odkaz je v akci schovaný pod tlačítkem Připojit se. Změny z 10chat i z 10base se promítají oběma směry.</small></div><button class="switch on" role="switch" aria-checked="true" data-act="call-sch-akce" aria-label="Propsat jako akci do 10base"><i></i></button></div>` : ""}
        <p class="call-sch-hint">${edit ? (edit.akce ? "Změna se projeví i v akci v 10base a v kalendáři." : "Změna se projeví v pruhu v kanálu.") : "V kanálu se ukáže pruh s tlačítkem Připojit se a ostatním přijde zpráva s odkazem."}</p>
        <p class="call-sch-err hidden" id="cs-err" role="alert"></p>`,
      actions: `<button class="btn" data-act="close-modal">Zrušit</button><button class="btn primary" data-act="call-sch-go" id="cs-ok">${edit ? "Uložit" : "Naplánovat"}</button>`,
      onClose: () => { if (st.sch === sch) st.sch = null }
    })
    sch.el = el
  }
  async function scheduleGo() {
    const sch = st.sch; if (!sch || sch.busy) return
    const q = id => sch.el.querySelector(id), err = q("#cs-err"), btn = q("#cs-ok"), label = sch.edit ? "Uložit" : "Naplánovat"
    const body = { rid: sch.rid, name: q("#cs-name").value.trim(), date: q("#cs-date").value, start: q("#cs-start").value, end: q("#cs-end").value }
    if (sch.edit) Object.assign(body, { action: "update", id: sch.edit.id }); else body.akce = sch.akce
    const fail = m => { err.textContent = m; err.classList.remove("hidden") }
    err.classList.add("hidden")
    if (!body.name) return fail("Zadejte název hovoru.")
    if (!body.date || !body.start) return fail("Zadejte den a čas začátku.")
    if (body.end && body.end <= body.start) return fail("Konec musí být po začátku.")
    if (new Date(`${body.date}T${body.start}`) < Date.now() - 60e3) return fail("Hovor nelze naplánovat do minulosti.")
    sch.busy = true; btn.disabled = true; btn.textContent = sch.edit ? "Ukládám…" : "Plánuji…"
    try {
      const j = await planApi(body)
      h.closeModal(sch.el)
      const when = `${dayText(j.date)}, ${j.start}${j.end ? "–" + j.end : ""}`
      if (sch.edit) {
        h.toast(j.akce ? "Změna je uložená i v 10base." : "Změna je uložená.", 4000)
        h.sendMessage(`Hovor „${j.name}“ se mění: ${when}.`, { rid: sch.rid })
      } else {
        h.toast(j.akce ? "Hovor je naplánovaný a zapsaný do 10base." : "Hovor je naplánovaný.", 4000)
        h.sendMessage(`Naplánován hovor „${j.name}“: ${when}. Připojit se: ${j.url}`, { rid: sch.rid })
      }
    } catch (e) { sch.busy = false; btn.disabled = false; btn.textContent = label; fail(e.message) }
  }
  async function planDelete(rid, sc) {
    const ok = await h.confirmDialog("Zrušit naplánovaný hovor?", sc.akce ? "Hovor se zruší i v 10base: akce se tam smaže, členům zmizí z docházky i z kalendáře. Vrátit to nejde." : "Pruh s hovorem v kanálu zmizí. Zpráva o hovoru v konverzaci zůstane.", "Zrušit hovor", true)
    if (!ok) return
    try {
      const j = await planApi({ rid, action: "delete", id: sc.id })
      h.toast(j.akce ? "Hovor je zrušený i v 10base." : "Hovor je zrušený.", 4000)
      h.sendMessage(`Naplánovaný hovor „${j.name}“ je zrušen.`, { rid })
    } catch (e) { h.toast(e.message, 5000) }
  }
  function planMenu(el) {
    const rid = el.dataset.rid, sc = scheduled(rid); if (!sc || !canManage(sc)) return
    h.openMenu(el, [
      { id: "edit", icon: "edit", label: "Upravit nebo přesunout…", run: () => scheduleOpen(rid, sc) },
      { id: "del", icon: "trash", label: "Zrušit hovor", danger: true, run: () => planDelete(rid, sc) }
    ], { title: "Naplánovaný hovor" })
  }
  // odkaz z 10base (#/call/{místnost}): otevře přípravné okno, jakmile je známo, zda jsou hovory zapnuté, a místnosti jsou načtené
  function joinLink(rid) { st.pending = rid; tryPending() }
  function tryPending() {
    const rid = st.pending; if (!rid || !st.inited || !S.rooms[rid]) return
    st.pending = null
    if (!st.enabled) return h.toast("Hovory zatím nejsou zapnuté.")
    open(rid)
  }

  // ── Přípravné okno ───────────────────────────────────────────────
  async function api(rid) {
    const token = await h.user().getIdToken()
    const r = await fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ rid }) })
    let j = null; try { j = await r.json() } catch {}
    if (!r.ok || !j?.success) throw Object.assign(new Error(j?.error || `Chyba serveru (${r.status})`), { status: r.status })
    return j
  }

  function open(rid) {
    const room = S.rooms[rid]
    if (!st.enabled) return h.toast("Hovory zatím nejsou zapnuté.")
    if (!canCall(room)) return h.toast("Do hovoru v této místnosti nemáte přístup.")
    if (st.active) return inCall(rid) ? show() : h.toast("Nejdřív ukončete probíhající hovor.")
    if (st.pre) return
    const ids = peopleIn(rid)
    if (ids.length >= MAX_CALL) return h.toast(`Hovor je plný (nejvýše ${MAX_CALL} lidí).`)
    const pre = st.pre = { rid, mic: true, cam: false, stream: null, busy: false }
    const el = h.openModal({
      title: ids.length ? "Připojit se k hovoru" : "Zahájit hovor", kind: "call-pre",
      body: `<p class="call-pre-room">${esc(h.roomTitle(room))}</p>
        <div class="call-pre-view" id="call-pre-view"><span class="call-pre-av">${h.avatar(S.uid, "lg")}</span><video id="call-pre-video" playsinline muted></video></div>
        <div class="set-row"><div><b>Mikrofon</b></div><button class="switch on" role="switch" aria-checked="true" data-act="call-pre-mic" aria-label="Mikrofon"><i></i></button></div>
        <div class="set-row"><div><b>Kamera</b></div><button class="switch" role="switch" aria-checked="false" data-act="call-pre-cam" aria-label="Kamera"><i></i></button></div>
        <p class="call-pre-who">${ids.length ? `V hovoru: ${esc(ids.map(h.firstName).join(", "))}` : "Zatím tu nikdo není. Ostatní členové dostanou oznámení."}</p>`,
      actions: `<button class="btn" data-act="close-modal">Zrušit</button><button class="btn primary" data-act="call-join" id="call-join">${ids.length ? "Připojit se" : "Zahájit"}</button>`,
      onClose: () => { stopPreview(); if (st.pre === pre) st.pre = null }
    })
    pre.el = el
  }
  function stopPreview() { const p = st.pre; if (p?.stream) { p.stream.getTracks().forEach(t => t.stop()); p.stream = null } }
  async function togglePre(kind, btn) {
    const p = st.pre; if (!p) return
    const on = !p[kind]
    if (kind === "cam" && on) {
      try { p.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } }) }
      catch { return h.toast("Kameru se nepodařilo zapnout. Povolte ji v prohlížeči.") }
      const v = p.el.querySelector("#call-pre-video"); v.srcObject = p.stream; v.play().catch(() => {})
      p.el.querySelector("#call-pre-view").classList.add("cam")
    } else if (kind === "cam") {
      stopPreview(); p.el.querySelector("#call-pre-view").classList.remove("cam")
    }
    p[kind] = on
    btn.classList.toggle("on", on); btn.setAttribute("aria-checked", on)
  }

  // ── Připojení ─────────────────────────────────────────────────────
  async function join() {
    const pre = st.pre; if (!pre || pre.busy) return
    pre.busy = true
    const btn = pre.el.querySelector("#call-join"); btn.disabled = true; btn.textContent = "Připojuji…"
    const { rid, mic, cam } = pre
    try {
      stopPreview(); stopRing("incoming")
      const [lk, tok] = await Promise.all([loadLk(), api(rid)])
      const first = !live(rid)
      const room = new lk.Room({
        adaptiveStream: true, dynacast: true, stopLocalTrackOnUnpublish: true,
        audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        videoCaptureDefaults: { resolution: lk.VideoPresets.h540, facingMode: "user" },
        publishDefaults: { simulcast: true, videoSimulcastLayers: [lk.VideoPresets.h180, lk.VideoPresets.h360] }
      })
      const a = st.active = { rid, room, lk, t0: Date.now(), facing: "user", status: "" }
      wire(room, lk)
      await room.connect(tok.url, tok.token)
      h.closeModal(pre.el)
      await markPresence(rid, first); a.joined = true
      buildOverlay(); show()
      room.startAudio().catch(() => {})
      if (mic) await setMic(true); else refreshAll()
      if (cam) await setCam(true)
      keepAwake()
      chatStart()
      stopRing(); if (first) startRing("back", 60000, rid)
      timer = setInterval(tick, 1000); tick()
      refreshAll()
    } catch (e) {
      console.error("hovor", e)
      if (st.active) await cleanup(true)
      pre.busy = false; btn.disabled = false; btn.textContent = live(rid) ? "Připojit se" : "Zahájit"
      h.toast(e.status ? e.message : /Permission|NotAllowed/i.test(e.message) ? "Mikrofon nebo kameru se nepodařilo zapnout." : "Připojení k hovoru se nezdařilo: " + e.message, 5000)
    }
  }

  // záznam o hovoru uprostřed konverzace kanálu (pole sys); nemění poslední zprávu, počty ani nepřečtené
  const sysMsg = kind => ({ uid: S.uid, text: "", ts: F.serverTimestamp(), sys: kind })
  const sysKey = rid => F.push(R("messages/" + rid)).key
  async function markPresence(rid, first) {
    const upd = {}
    if (first) upd[`messages/${rid}/${sysKey(rid)}`] = sysMsg("start")
    upd[`messages/${rid}/${sysKey(rid)}`] = sysMsg("join")
    upd[`calls/${rid}/p/${S.uid}`] = { ts: F.serverTimestamp(), n: String(h.nameOf(S.uid)).slice(0, 60) }
    const room = S.rooms[rid]
    if (first && room) {
      const rname = room.type === "thread" ? room.name : "# " + room.name
      for (const uid of Object.keys(S.users)) {
        if (uid === S.uid || !h.memberOfUid(uid) || h.roleOf(uid) === "GUEST" || h.levelFor(uid, h.roleOf(uid), room) !== "w") continue
        upd[`inbox/${uid}/${F.push(R("inbox/" + uid)).key}`] = { kind: "call", from: S.uid, rid, ts: F.serverTimestamp(), s: "", rn: String(rname).slice(0, 60), read: false }
      }
    }
    for (const n of h.inboxArr()) if (n.kind === "call" && n.rid === rid && !n.read) upd[`inbox/${S.uid}/${n.id}/read`] = true
    await F.update(R(""), upd)
    F.onDisconnect(R(`calls/${rid}/p/${S.uid}`)).remove()
  }

  function wire(room, lk) {
    const E = lk.RoomEvent
    for (const ev of [E.ParticipantConnected, E.ParticipantDisconnected, E.TrackPublished, E.TrackUnpublished, E.TrackMuted, E.TrackUnmuted, E.LocalTrackPublished, E.LocalTrackUnpublished, E.ActiveSpeakersChanged, E.ParticipantNameChanged]) room.on(ev, refreshAll)
    room.on(E.ParticipantAttributesChanged, onAttrs)
    room.on(E.DataReceived, onData)
    room.on(E.ParticipantConnected, () => { stopRing("back"); chime("in") })
    room.on(E.ParticipantDisconnected, () => chime("out"))
    room.on(E.TrackSubscribed, (track, pub, p) => {
      if (track.kind === "audio") { const a = track.attach(); a.dataset.id = p.identity; box().appendChild(a) }
      refreshAll()
    })
    room.on(E.TrackUnsubscribed, track => { track.detach().forEach(x => x.remove()); refreshAll() })
    room.on(E.Reconnecting, () => status("Obnovuji spojení…"))
    room.on(E.Reconnected, () => { status(""); room.startAudio().catch(() => {}) })
    room.on(E.AudioPlaybackStatusChanged, () => { if (!room.canPlaybackAudio) status("Klepněte pro zapnutí zvuku", true); else status("") })
    room.on(E.MediaDevicesError, () => h.toast("Mikrofon nebo kamera nejsou dostupné."))
    room.on(E.Disconnected, reason => {
      if (!st.active || st.active.room !== room || st.active.leaving) return
      h.toast(reason === lk.DisconnectReason?.DUPLICATE_IDENTITY ? "Hovor byl převzat na jiném zařízení." : "Hovor skončil, spojení bylo ztraceno.", 4500)
      cleanup(true)
    })
  }

  // ── Ovládání ─────────────────────────────────────────────────────
  async function setMic(on) {
    const a = st.active; if (!a) return
    try { await a.room.localParticipant.setMicrophoneEnabled(on) }
    catch { h.toast("Mikrofon se nepodařilo zapnout. Povolte ho v prohlížeči.") }
    refreshAll()
  }
  async function setCam(on) {
    const a = st.active; if (!a) return
    try { await a.room.localParticipant.setCameraEnabled(on, on ? { facingMode: a.facing } : undefined) }
    catch { h.toast("Kameru se nepodařilo zapnout. Povolte ji v prohlížeči.") }
    refreshAll()
  }
  async function flip() {
    const a = st.active; if (!a) return
    a.facing = a.facing === "user" ? "environment" : "user"
    try {
      const pub = a.room.localParticipant.getTrackPublication(a.lk.Track.Source.Camera)
      if (pub?.track) await pub.track.restartTrack({ facingMode: a.facing })
    } catch { a.facing = a.facing === "user" ? "environment" : "user"; h.toast("Kameru se nepodařilo přepnout.") }
    refreshAll()
  }
  async function leave() {
    if (!st.active) return
    await cleanup(false)
  }
  async function cleanup(lost) {
    const a = st.active; if (!a) return
    a.leaving = true
    stopRing(); chatStop(a); st.panel = null
    clearInterval(timer); timer = 0
    st.active = null
    try { F.onDisconnect(R(`calls/${a.rid}/p/${S.uid}`)).cancel?.() } catch {}
    F.remove(R(`calls/${a.rid}/p/${S.uid}`)).then(() => a.joined && endLog(a.rid, true)).catch(() => {})
    try { await a.room.disconnect() } catch {}
    for (const t of tiles.values()) t.el.remove()
    tiles.clear()
    overlay?.remove(); overlay = null; bar?.remove(); bar = null
    wake?.release?.().catch(() => {}); wake = null
    h.rerender()
  }
  // odchod z hovoru zapíše do kanálu „odpojil/a“ a poslední odcházející i „Hovor ukončen“ (u kanálu se ukončení ověří čtením, kdo v hovoru zůstal)
  async function endLog(rid, verify) {
    const upd = { [`messages/${rid}/${sysKey(rid)}`]: sysMsg("leave") }
    let last = peopleIn(rid).every(u => u === S.uid)
    if (verify) { try { last = !(await F.get(R(`calls/${rid}/p`))).exists() } catch {} }
    if (last) upd[`messages/${rid}/${sysKey(rid)}`] = sysMsg("end")
    return F.update(R(""), upd).catch(() => {})
  }
  const keepAwake = async () => { try { wake = await navigator.wakeLock?.request("screen") } catch {} }

  // ── Okno hovoru ──────────────────────────────────────────────────
  const box = () => overlay.querySelector(".call-audio")
  function buildOverlay() {
    const room = S.rooms[st.active.rid]
    overlay = document.createElement("section")
    overlay.className = "call hidden"; overlay.setAttribute("role", "dialog"); overlay.setAttribute("aria-label", "Hovor " + h.roomTitle(room))
    overlay.innerHTML = `<header class="call-head"><button class="call-ctl sm" data-act="call-min" aria-label="Zmenšit hovor a vrátit se do chatu">${ic("down")}</button>
        <div class="call-title"><b>${esc(h.roomTitle(room))}</b><small><span id="call-time">0:00</span> · <span id="call-count">1</span> v hovoru</small></div>
        <button class="call-ctl sm push" data-act="call-panel" data-p="people" aria-label="Účastníci" aria-pressed="false" id="call-people">${ic("users")}</button></header>
      <div class="call-status hidden" id="call-status" role="status"></div>
      <div class="call-note hidden" id="call-note" role="status" aria-live="polite"></div>
      <div class="call-main"><div class="call-grid" id="call-grid"></div><aside class="call-side hidden" id="call-side"></aside></div>
      <div class="call-audio" aria-hidden="true"></div>
      <div class="call-rx hidden" id="call-rx" role="menu" aria-label="Reakce">${Object.entries(RX).map(([k, l]) => `<button class="call-ctl sm" data-act="call-rx" data-e="${k}" role="menuitem" aria-label="${l}" title="${l}">${ic(k)}</button>`).join("")}</div>
      <footer class="call-bar">
        <button class="call-ctl" data-act="call-mic" aria-pressed="true" aria-label="Ztlumit mikrofon" id="call-mic">${ic("mic")}</button>
        <button class="call-ctl" data-act="call-cam" aria-pressed="false" aria-label="Zapnout kameru" id="call-cam">${ic("videoOff")}</button>
        <button class="call-ctl flip hidden" data-act="call-flip" aria-label="Přepnout kameru" id="call-flip">${ic("flip")}</button>
        <button class="call-ctl" data-act="call-hand" aria-pressed="false" aria-label="Zvednout ruku" title="Zvednout ruku" id="call-hand">${ic("hand")}</button>
        <button class="call-ctl" data-act="call-rx-open" aria-expanded="false" aria-label="Reakce" title="Reakce" id="call-rx-btn">${ic("smile")}</button>
        <button class="call-ctl" data-act="call-panel" data-p="chat" aria-pressed="false" aria-label="Chat" title="Chat" id="call-chat">${ic("chat")}<b class="tb-badge hidden" id="call-chat-n"></b></button>
        <button class="call-ctl end" data-act="call-leave" aria-label="Opustit hovor">${ic("phone")}</button>
      </footer>`
    document.body.appendChild(overlay)
    bar = document.createElement("div")
    bar.className = "call-mini hidden"
    bar.innerHTML = `<button class="call-mini-open" data-act="call-show" aria-label="Zpět do hovoru"><span class="call-dot" aria-hidden="true"></span><b>Hovor</b><span>${esc(h.roomTitle(room))}</span><time id="call-mini-time">0:00</time></button><button class="call-ctl end sm" data-act="call-leave" aria-label="Opustit hovor">${ic("phone")}</button>`
    document.body.appendChild(bar)
    new ResizeObserver(layout).observe(overlay.querySelector("#call-grid"))
    navigator.mediaDevices?.enumerateDevices?.().then(l => { if (h.isTouch() && l.filter(d => d.kind === "videoinput").length > 1) overlay.querySelector("#call-flip")?.classList.remove("hidden") }).catch(() => {})
  }
  function show() { if (!overlay) return; overlay.classList.remove("hidden"); bar.classList.add("hidden"); document.body.classList.add("in-call"); layout() }
  function minimize() { overlay?.classList.add("hidden"); bar?.classList.remove("hidden") }
  function tick() {
    const s = Math.floor((Date.now() - st.active.t0) / 1000), t = fmtDur(s)
    overlay?.querySelector("#call-time") && (overlay.querySelector("#call-time").textContent = t)
    bar?.querySelector("#call-mini-time") && (bar.querySelector("#call-mini-time").textContent = t)
  }
  function status(text, tap) {
    const el = overlay?.querySelector("#call-status"); if (!el) return
    el.textContent = text; el.classList.toggle("hidden", !text); el.dataset.act = tap ? "call-audio" : ""
  }

  function makeTile(p, self) {
    const el = document.createElement("div")
    el.className = "call-tile" + (self ? " self" : ""); el.dataset.id = p.identity
    el.dataset.act = "call-pin"; el.tabIndex = 0; el.setAttribute("role", "button"); el.setAttribute("aria-pressed", "false")
    el.innerHTML = `<video playsinline autoplay ${self ? "muted" : ""}></video><div class="call-av">${h.avatar(p.identity, "lg")}</div>
      <span class="call-hand" aria-hidden="true">${ic("hand")}</span>
      <div class="call-name"><span class="mic-off">${ic("micOff")}</span><span class="nm"></span></div>`
    return { el, video: el.querySelector("video"), nm: el.querySelector(".nm"), cur: null }
  }
  function refreshAll() {
    const a = st.active; if (!a || !overlay) return
    const { room, lk } = a, S2 = lk.Track.Source
    const parts = [room.localParticipant, ...room.remoteParticipants.values()]
    const grid = overlay.querySelector("#call-grid")
    const ids = new Set(parts.map(p => p.identity))
    for (const [id, t] of tiles) if (!ids.has(id)) { t.cur?.detach(t.video); t.el.remove(); tiles.delete(id) }
    const speaking = new Set(room.activeSpeakers.map(p => p.identity))
    for (const p of parts) {
      const self = p === room.localParticipant
      let t = tiles.get(p.identity)
      if (!t) { t = makeTile(p, self); tiles.set(p.identity, t); grid.appendChild(t.el) }
      const cam = p.getTrackPublication(S2.Camera), mic = p.getTrackPublication(S2.Microphone)
      const camTrack = cam && !cam.isMuted && cam.track ? cam.track : null
      if (camTrack !== t.cur) { t.cur?.detach(t.video); t.cur = camTrack; camTrack?.attach(t.video) }
      t.el.classList.toggle("cam-off", !camTrack)
      t.el.classList.toggle("silent", !(mic && !mic.isMuted))
      t.el.classList.toggle("speaking", speaking.has(p.identity) && !!(mic && !mic.isMuted))
      t.nm.textContent = self ? "Vy" : (h.nameOf(p.identity) || p.name)
      const pinned = a.pin === p.identity
      t.el.classList.toggle("hand", !!p.attributes?.hand); t.el.classList.toggle("pin", pinned); t.el.setAttribute("aria-pressed", pinned)
      t.el.setAttribute("aria-label", (self ? "Vy" : h.nameOf(p.identity) || p.name) + (p.attributes?.hand ? ", zvedá ruku" : "") + (pinned ? ", připnuto, klepnutím uvolníte" : ", klepnutím připnete"))
    }
    if (a.pin && !ids.has(a.pin)) a.pin = null
    // vlastní dlaždice první
    const pinT = a.pin && tiles.size > 1 ? tiles.get(a.pin) : null
    let strip = grid.querySelector(".call-strip")
    if (pinT) {
      if (!strip) { strip = document.createElement("div"); strip.className = "call-strip"; grid.appendChild(strip) }
      if (pinT.el.parentNode !== grid) grid.insertBefore(pinT.el, strip)
      for (const [id, t] of tiles) if (id !== a.pin && t.el.parentNode !== strip) strip.appendChild(t.el)
    } else {
      if (strip) { for (const t of tiles.values()) if (t.el.parentNode !== grid) grid.appendChild(t.el); strip.remove() }
      const me = tiles.get(room.localParticipant.identity); if (me && grid.firstChild !== me.el) grid.prepend(me.el)
    }
    const micOn = !tiles.get(room.localParticipant.identity)?.el.classList.contains("silent"), camOn = !tiles.get(room.localParticipant.identity)?.el.classList.contains("cam-off")
    const bm = overlay.querySelector("#call-mic"), bc = overlay.querySelector("#call-cam")
    bm.innerHTML = ic(micOn ? "mic" : "micOff"); bm.setAttribute("aria-pressed", micOn); bm.setAttribute("aria-label", micOn ? "Ztlumit mikrofon" : "Zapnout mikrofon"); bm.classList.toggle("off", !micOn)
    bc.innerHTML = ic(camOn ? "video" : "videoOff"); bc.setAttribute("aria-pressed", camOn); bc.setAttribute("aria-label", camOn ? "Vypnout kameru" : "Zapnout kameru"); bc.classList.toggle("off", !camOn)
    const hb = overlay.querySelector("#call-hand"), mine = !!room.localParticipant.attributes?.hand
    hb.classList.toggle("on", mine); hb.setAttribute("aria-pressed", mine); hb.setAttribute("aria-label", mine ? "Spustit ruku" : "Zvednout ruku"); hb.title = hb.getAttribute("aria-label")
    overlay.querySelector("#call-count").textContent = parts.length
    if (st.panel === "people") peopleRender()
    layout()
  }
  function layout() {
    const grid = overlay?.querySelector("#call-grid"); if (!grid) return
    const n = tiles.size || 1, w = grid.clientWidth || 1, hh = grid.clientHeight || 1
    const wide = w / hh >= 1
    const cols = wide ? (n <= 2 ? n : n <= 4 ? 2 : n <= 9 ? 3 : 4) : (n <= 2 ? 1 : n <= 6 ? 2 : 3)
    grid.style.setProperty("--cols", cols); grid.dataset.n = n
    const pinned = !!st.active?.pin && n > 1
    grid.classList.toggle("has-pin", pinned); grid.classList.toggle("call-wide", wide)
  }


  // ── Interakce v hovoru: ruka, reakce, chat, účastníci ───────────────
  const flash = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls) }
  function note(text) {
    const el = overlay?.querySelector("#call-note"); if (!el) return
    el.textContent = text; el.classList.remove("hidden")
    clearTimeout(note.t); note.t = setTimeout(() => el.classList.add("hidden"), 3500)
  }
  async function toggleHand() {
    const a = st.active; if (!a) return
    const on = !a.room.localParticipant.attributes?.hand
    try { await a.room.localParticipant.setAttributes({ hand: on ? String(Date.now()) : "" }) }
    catch { h.toast("Ruku se nepodařilo zvednout.") }
    refreshAll()
  }
  function onAttrs(changed, p) {
    const a = st.active; if (!a || p === a.room.localParticipant) return refreshAll()
    if (changed && "hand" in changed && changed.hand) { chime("hand"); note(`${h.nameOf(p.identity) || p.name} zvedá ruku`) }
    refreshAll()
  }
  function fly(identity, e) {
    const t = tiles.get(identity) || tiles.get(st.active?.room.localParticipant.identity); if (!t || !RX[e]) return
    const f = document.createElement("span"); f.className = "call-fly"; f.innerHTML = ic(e)
    f.style.setProperty("--dx", Math.round(Math.random() * 40 - 20) + "px")
    t.el.appendChild(f); setTimeout(() => f.remove(), 2400)
  }
  function sendRx(e) {
    const a = st.active; if (!a || !RX[e] || Date.now() - (a.rxAt || 0) < 350) return
    a.rxAt = Date.now()
    fly(a.room.localParticipant.identity, e)
    a.room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ e })), { reliable: true, topic: "rx" }).catch(() => {})
  }
  function onData(payload, p, kind, topic) {
    if (topic !== "rx" || !p) return
    try { const { e } = JSON.parse(new TextDecoder().decode(payload)); fly(p.identity, e) } catch {}
  }
  function rxMenu(open) {
    const m = overlay?.querySelector("#call-rx"); if (!m) return
    const on = open ?? m.classList.contains("hidden")
    m.classList.toggle("hidden", !on); overlay.querySelector("#call-rx-btn").setAttribute("aria-expanded", on)
  }

  // boční panel: chat kanálu (zprávy se píšou do místnosti, ze které se volá) a účastníci
  function chatStart() {
    const a = st.active, c = a.chat = { msgs: new Map(), unread: 0, offs: [] }
    const q = F.query(R("messages/" + a.rid), F.orderByKey(), F.limitToLast(60))
    const put = ch => {
      const m = { id: ch.key, ...ch.val() }, had = c.msgs.has(m.id); c.msgs.set(m.id, m)
      if (!had && m.uid !== S.uid && st.panel !== "chat" && (m.ts || 0) >= a.t0 - 2000) c.unread++
      chatRender()
    }
    c.offs.push(F.onChildAdded(q, put), F.onChildChanged(q, put), F.onChildRemoved(q, ch => { c.msgs.delete(ch.key); chatRender() }))
  }
  function chatStop(a) { for (const off of a.chat?.offs || []) try { off?.() } catch {} }
  function chatRender() {
    const a = st.active, c = a?.chat, list = overlay?.querySelector("#call-chat-list")
    const n = overlay?.querySelector("#call-chat-n"); if (n) { n.textContent = c?.unread > 9 ? "9+" : c?.unread || ""; n.classList.toggle("hidden", !c?.unread) }
    if (!list || !c) return
    const stick = list.scrollHeight - list.scrollTop - list.clientHeight < 80
    const arr = [...c.msgs.values()].filter(m => !m.sys).sort((x, y) => String(x.id).localeCompare(String(y.id)))
    list.innerHTML = arr.map(m => `<div class="cs-msg${m.uid === S.uid ? " mine" : ""}"><b>${esc(m.uid === S.uid ? "Vy" : h.nameOf(m.uid))}</b><time>${esc(fmtTime(m.ts))}</time><div class="cs-t">${m.text ? h.msgText(m) : ""}${!m.text ? `<em>${esc(h.msgLabel(m))}</em>` : ""}</div></div>`).join("") || `<p class="cs-empty">Zatím žádné zprávy. Zprávy se píšou do kanálu ${esc(h.roomTitle(S.rooms[a.rid]))}.</p>`
    if (stick || !c.seen) list.scrollTop = list.scrollHeight
    c.seen = true
  }
  async function sendChat() {
    const a = st.active, ta = overlay?.querySelector("#call-chat-in"); if (!a || !ta || !ta.value.trim()) return
    const text = ta.value; ta.disabled = true
    const ok = await h.sendMessage(text, { rid: a.rid }); ta.disabled = false
    if (ok) { ta.value = ""; ta.style.height = "" }
    ta.focus()
  }
  function panel(kind) {
    const a = st.active; if (!a || !overlay) return
    st.panel = st.panel === kind ? null : kind
    if (st.panel === "chat" && a.chat) a.chat.unread = 0
    side(true)
  }
  function side(rebuild) {
    const el = overlay?.querySelector("#call-side"); if (!el) return
    const kind = st.panel, a = st.active
    overlay.classList.toggle("has-side", !!kind)
    for (const b of overlay.querySelectorAll("[data-act=call-panel]")) b.setAttribute("aria-pressed", b.dataset.p === kind)
    el.classList.toggle("hidden", !kind)
    if (!kind) { el.innerHTML = ""; el.dataset.kind = ""; chatRender(); layout(); return }
    if (el.dataset.kind !== kind || rebuild) {
      el.dataset.kind = kind
      el.innerHTML = `<header class="cs-head"><b>${kind === "chat" ? "Chat" : "Účastníci"}</b><button class="call-ctl sm" data-act="call-panel" data-p="${kind}" aria-label="Zavřít panel">${ic("close")}</button></header>` + (kind === "chat"
        ? `<div class="cs-list" id="call-chat-list" aria-live="polite"></div><form class="cs-form" id="call-chat-form"><textarea id="call-chat-in" rows="1" maxlength="2000" placeholder="Aa" aria-label="Zpráva do kanálu" enterkeyhint="send"></textarea><button class="call-ctl sm" type="submit" aria-label="Odeslat">${ic("send")}</button></form>`
        : `<ul class="cs-people" id="call-people-list"></ul>`)
      if (kind === "chat") {
        const ta = el.querySelector("#call-chat-in"), f = el.querySelector("#call-chat-form")
        ta.addEventListener("input", () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 110) + "px" })
        ta.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendChat() } })
        f.addEventListener("submit", e => { e.preventDefault(); sendChat() })
        if (!canCall(S.rooms[a.rid])) f.remove()
        a.chat && (a.chat.seen = false)
      }
    }
    if (kind === "chat") chatRender()
    else peopleRender()
    layout()
  }
  function peopleRender() {
    const a = st.active, ul = overlay?.querySelector("#call-people-list"); if (!a || !ul) return
    const { room, lk } = a, S2 = lk.Track.Source
    const parts = [room.localParticipant, ...room.remoteParticipants.values()]
      .sort((x, y) => (+(y.attributes?.hand ? 1 : 0) - +(x.attributes?.hand ? 1 : 0)) || (+x.attributes?.hand || 0) - (+y.attributes?.hand || 0))
    ul.innerHTML = parts.map(p => {
      const self = p === room.localParticipant, mic = p.getTrackPublication(S2.Microphone), cam = p.getTrackPublication(S2.Camera)
      const micOn = !!(mic && !mic.isMuted), camOn = !!(cam && !cam.isMuted && cam.track)
      return `<li>${h.avatar(p.identity, "sm")}<span class="cp-n">${esc(self ? "Vy" : h.nameOf(p.identity) || p.name)}</span>${p.attributes?.hand ? `<span class="cp-i hand" title="Zvedá ruku">${ic("hand")}</span>` : ""}<span class="cp-i${micOn ? "" : " off"}" title="${micOn ? "Mikrofon zapnutý" : "Mikrofon vypnutý"}">${ic(micOn ? "mic" : "micOff")}</span><span class="cp-i${camOn ? "" : " off"}" title="${camOn ? "Kamera zapnutá" : "Kamera vypnutá"}">${ic(camOn ? "video" : "videoOff")}</span></li>`
    }).join("")
  }

  // ── Pomocné ──────────────────────────────────────────────────────
  const actions = {
    "call-open": el => open(el.dataset.rid),
    "call-pre-mic": el => togglePre("mic", el),
    "call-pre-cam": el => togglePre("cam", el),
    "call-join": () => join(),
    "call-mic": () => { const a = st.active; if (a) setMic(!!tiles.get(a.room.localParticipant.identity)?.el.classList.contains("silent")) },
    "call-cam": () => { const a = st.active; if (a) setCam(!!tiles.get(a.room.localParticipant.identity)?.el.classList.contains("cam-off")) },
    "call-flip": () => flip(),
    "call-leave": () => leave(),
    "call-min": () => minimize(),
    "call-show": () => show(),
    "call-sch-akce": el => { const on = el.getAttribute("aria-checked") !== "true"; el.setAttribute("aria-checked", on); el.classList.toggle("on", on); if (st.sch) st.sch.akce = on },
    "call-plan-menu": el => planMenu(el),
    "call-sch-go": () => scheduleGo(),
    "call-hand": () => toggleHand(),
    "call-rx-open": () => rxMenu(),
    "call-rx": el => { sendRx(el.dataset.e); rxMenu(false) },
    "call-panel": el => panel(el.dataset.p),
    "call-pin": el => { const a = st.active; if (!a) return; a.pin = a.pin === el.dataset.id ? null : el.dataset.id; refreshAll() },
    "call-audio": () => { st.active?.room.startAudio().then(() => status("")).catch(() => {}) }
  }
  document.addEventListener("keydown", e => { if (e.key === "Escape" && st.active && overlay && !overlay.classList.contains("hidden")) { if (!overlay.querySelector("#call-rx").classList.contains("hidden")) rxMenu(false); else if (st.panel) panel(st.panel) } })
  document.addEventListener("visibilitychange", () => { if (st.active && document.visibilityState === "visible" && !wake) keepAwake() })
  addEventListener("pagehide", () => { if (st.active) { if (st.active.joined) endLog(st.active.rid, false); F.remove(R(`calls/${st.active.rid}/p/${S.uid}`)).catch(() => {}); st.active.room.disconnect() } })

  return { init, watch, headBtn, canSchedule, schedule: scheduleOpen, joinLink, akceChanged: () => { h.rerender() }, banner, live, peopleIn, canCall, inCall, actions, get enabled() { return st.enabled }, get active() { return st.active }, state: st }
}
