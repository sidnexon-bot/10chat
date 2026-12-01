// Konferenční hovory (až 11 členů) přes LiveKit Cloud. Přístup a token řeší funkce chatCallToken, tady je přípravné okno, okno hovoru a stav hovorů v místnostech.
// Kdo je právě v hovoru místnosti: /chat/calls/{rid}/p/{uid} (zapisuje klient za sebe, při výpadku ho smaže onDisconnect). Zvuk a obraz teče přes LiveKit.
import { esc, ic } from "./util.js"

const FN = (globalThis.__CALL_FN) || "https://europe-west1-base-39f52.cloudfunctions.net/chatCallToken"
const LK_SRC = globalThis.__LK_SRC || "https://cdn.jsdelivr.net/npm/livekit-client@2.24.1/dist/livekit-client.umd.js"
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
const CHIME = { in: [[0, 0.12, 660], [0.12, 0.26, 880]], out: [[0, 0.12, 880], [0.12, 0.26, 520]] }

export function createCall(h) {
  const { S, F, R } = h
  const st = { enabled: false, calls: {}, unsubs: {}, active: null, pre: null }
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
    for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, unlockAudio, { passive: true })
    watch()
    h.rerender()
  }
  // sledování hovorů v místnostech, do kterých smí člen zavolat (pravidla dovolí číst jen je)
  function watch() {
    const want = new Set(st.enabled ? Object.entries(S.rooms).filter(([, r]) => canCall(r)).map(([id]) => id) : [])
    for (const rid of Object.keys(st.unsubs)) if (!want.has(rid)) { st.unsubs[rid](); delete st.unsubs[rid]; delete st.calls[rid]; if (ring?.rid === rid) stopRing() }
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
    if (!st.enabled || !rid || !live(rid) || inCall(rid) || !canCall(S.rooms[rid])) return ""
    const ids = peopleIn(rid), names = ids.slice(0, 3).map(u => esc(h.firstName(u))).join(", ") + (ids.length > 3 ? ` a ${ids.length - 3} další` : "")
    return `<div class="call-banner"><span class="call-dot" aria-hidden="true"></span><span class="call-banner-t"><b>Probíhá hovor</b><small>${names}</small></span><button class="btn primary sm" data-act="call-open" data-rid="${esc(rid)}">Připojit se</button></div>`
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
      await markPresence(rid, first)
      buildOverlay(); show()
      room.startAudio().catch(() => {})
      if (mic) await setMic(true); else refreshAll()
      if (cam) await setCam(true)
      keepAwake()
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

  async function markPresence(rid, first) {
    const upd = {}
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
    stopRing()
    clearInterval(timer); timer = 0
    st.active = null
    try { F.onDisconnect(R(`calls/${a.rid}/p/${S.uid}`)).cancel?.() } catch {}
    F.remove(R(`calls/${a.rid}/p/${S.uid}`)).catch(() => {})
    try { await a.room.disconnect() } catch {}
    for (const t of tiles.values()) t.el.remove()
    tiles.clear()
    overlay?.remove(); overlay = null; bar?.remove(); bar = null
    wake?.release?.().catch(() => {}); wake = null
    h.rerender()
  }
  const keepAwake = async () => { try { wake = await navigator.wakeLock?.request("screen") } catch {} }

  // ── Okno hovoru ──────────────────────────────────────────────────
  const box = () => overlay.querySelector(".call-audio")
  function buildOverlay() {
    const room = S.rooms[st.active.rid]
    overlay = document.createElement("section")
    overlay.className = "call hidden"; overlay.setAttribute("role", "dialog"); overlay.setAttribute("aria-label", "Hovor " + h.roomTitle(room))
    overlay.innerHTML = `<header class="call-head"><button class="call-ctl sm" data-act="call-min" aria-label="Zmenšit hovor a vrátit se do chatu">${ic("down")}</button>
        <div class="call-title"><b>${esc(h.roomTitle(room))}</b><small><span id="call-time">0:00</span> · <span id="call-count">1</span> v hovoru</small></div></header>
      <div class="call-status hidden" id="call-status" role="status"></div>
      <div class="call-grid" id="call-grid"></div>
      <div class="call-audio" aria-hidden="true"></div>
      <footer class="call-bar">
        <button class="call-ctl" data-act="call-mic" aria-pressed="true" aria-label="Ztlumit mikrofon" id="call-mic">${ic("mic")}</button>
        <button class="call-ctl" data-act="call-cam" aria-pressed="false" aria-label="Zapnout kameru" id="call-cam">${ic("videoOff")}</button>
        <button class="call-ctl flip hidden" data-act="call-flip" aria-label="Přepnout kameru" id="call-flip">${ic("flip")}</button>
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
    el.innerHTML = `<video playsinline autoplay ${self ? "muted" : ""}></video><div class="call-av">${h.avatar(p.identity, "lg")}</div>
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
    }
    // vlastní dlaždice první
    const me = tiles.get(room.localParticipant.identity); if (me && grid.firstChild !== me.el) grid.prepend(me.el)
    const micOn = !tiles.get(room.localParticipant.identity)?.el.classList.contains("silent"), camOn = !tiles.get(room.localParticipant.identity)?.el.classList.contains("cam-off")
    const bm = overlay.querySelector("#call-mic"), bc = overlay.querySelector("#call-cam")
    bm.innerHTML = ic(micOn ? "mic" : "micOff"); bm.setAttribute("aria-pressed", micOn); bm.setAttribute("aria-label", micOn ? "Ztlumit mikrofon" : "Zapnout mikrofon"); bm.classList.toggle("off", !micOn)
    bc.innerHTML = ic(camOn ? "video" : "videoOff"); bc.setAttribute("aria-pressed", camOn); bc.setAttribute("aria-label", camOn ? "Vypnout kameru" : "Zapnout kameru"); bc.classList.toggle("off", !camOn)
    overlay.querySelector("#call-count").textContent = parts.length
    layout()
  }
  function layout() {
    const grid = overlay?.querySelector("#call-grid"); if (!grid) return
    const n = tiles.size || 1, w = grid.clientWidth || 1, hh = grid.clientHeight || 1
    const wide = w / hh >= 1
    const cols = wide ? (n <= 2 ? n : n <= 4 ? 2 : n <= 9 ? 3 : 4) : (n <= 2 ? 1 : n <= 6 ? 2 : 3)
    grid.style.setProperty("--cols", cols); grid.dataset.n = n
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
    "call-audio": () => { st.active?.room.startAudio().then(() => status("")).catch(() => {}) }
  }
  document.addEventListener("visibilitychange", () => { if (st.active && document.visibilityState === "visible" && !wake) keepAwake() })
  addEventListener("pagehide", () => { if (st.active) { F.remove(R(`calls/${st.active.rid}/p/${S.uid}`)).catch(() => {}); st.active.room.disconnect() } })

  return { init, watch, headBtn, banner, live, peopleIn, canCall, inCall, actions, get enabled() { return st.enabled }, get active() { return st.active }, state: st }
}
