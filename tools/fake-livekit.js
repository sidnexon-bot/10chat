// Věrná zkratka knihovny livekit-client pro test klienta hovorů (bez WebRTC): Room, události, stopy a účastníci s rozhraním, které call.js používá.
// V prohlížeči vystaví globalThis.__fake, kterým test řídí vzdálené účastníky (připojení, ztlumení, řeč, výpadek, odchod).
module.exports = `(() => {
  const E = { ParticipantConnected: "participantConnected", ParticipantDisconnected: "participantDisconnected", TrackPublished: "trackPublished", TrackUnpublished: "trackUnpublished", TrackSubscribed: "trackSubscribed", TrackUnsubscribed: "trackUnsubscribed",
    TrackMuted: "trackMuted", TrackUnmuted: "trackUnmuted", LocalTrackPublished: "localTrackPublished", LocalTrackUnpublished: "localTrackUnpublished", ActiveSpeakersChanged: "activeSpeakersChanged", ParticipantNameChanged: "participantNameChanged",
    Reconnecting: "reconnecting", Reconnected: "reconnected", Disconnected: "disconnected", AudioPlaybackStatusChanged: "audioPlaybackChanged", MediaDevicesError: "mediaDevicesError", ParticipantAttributesChanged: "participantAttributesChanged", DataReceived: "dataReceived" }
  class Em { constructor() { this.h = {} } on(e, f) { (this.h[e] ||= []).push(f); return this } emit(e, ...a) { (this.h[e] || []).slice().forEach(f => f(...a)) } }
  const Source = { Camera: "camera", Microphone: "microphone" }
  class Track { constructor(kind) { this.kind = kind; this.els = new Set() }
    attach(el) { el = el || document.createElement(this.kind === "audio" ? "audio" : "video"); el.dataset.attached = this.kind; el.srcObject = globalThis.__fakeStream || null; this.els.add(el); return el }
    detach(el) { const l = el ? [el] : [...this.els]; l.forEach(x => { this.els.delete(x); delete x.dataset.attached }); return l }
    async restartTrack(c) { globalThis.__fake.restarted = c } }
  class Pub { constructor(source, track, muted) { this.source = source; this.track = track; this.isMuted = muted } }
  class Participant { constructor(identity, name) { this.identity = identity; this.name = name; this.pubs = new Map(); this.isSpeaking = false; this.attributes = {} }
    getTrackPublication(s) { return this.pubs.get(s) } }
  class Local extends Participant {
    constructor(room, identity, name) { super(identity, name); this.room = room }
    async setAttributes(a) { if (globalThis.__fake.denyAttrs) throw new Error("denied"); const ch = {}; for (const [k, v] of Object.entries(a)) { ch[k] = v; if (v === "") delete this.attributes[k]; else this.attributes[k] = v } (globalThis.__fake.attrCalls ||= []).push(a); this.room.emit(E.ParticipantAttributesChanged, ch, this) }
    async publishData(data, o) { (globalThis.__fake.sent ||= []).push({ topic: o?.topic, body: new TextDecoder().decode(data) }) }
    async setMicrophoneEnabled(on) { if (globalThis.__fake.denyMic && on) throw new Error("NotAllowedError"); this.set(Source.Microphone, "audio", on) }
    async setCameraEnabled(on, o) { if (globalThis.__fake.denyCam && on) throw new Error("NotAllowedError"); (globalThis.__fake.camCalls ||= []).push([on, o]); this.set(Source.Camera, "video", on) }
    set(src, kind, on) { let p = this.pubs.get(src); if (!p) { p = new Pub(src, new Track(kind), !on); this.pubs.set(src, p); this.room.emit(E.LocalTrackPublished, p, this) } else { p.isMuted = !on; this.room.emit(on ? E.TrackUnmuted : E.TrackMuted, p, this) } } }
  class Room extends Em {
    constructor(opts) { super(); this.opts = opts; this.remoteParticipants = new Map(); this.activeSpeakers = []; this.canPlaybackAudio = true; globalThis.__fake.room = this; globalThis.__fake.opts = opts }
    async connect(url, token) { const c = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); if (globalThis.__fake.failConnect) throw new Error(globalThis.__fake.failConnect); this.url = url; this.claims = c; this.localParticipant = new Local(this, c.sub, c.name); this.state = "connected" }
    async disconnect() { this.state = "disconnected"; this.emit(E.Disconnected, 0) }
    async startAudio() { globalThis.__fake.startAudio = (globalThis.__fake.startAudio || 0) + 1 } }
  globalThis.__fake = {
    join(identity, name, { mic = true, cam = false } = {}) {
      const r = this.room, p = new Participant(identity, name); r.remoteParticipants.set(identity, p); r.emit(E.ParticipantConnected, p)
      for (const [src, kind, on] of [[Source.Microphone, "audio", mic], [Source.Camera, "video", cam]]) if (on) { const pub = new Pub(src, new Track(kind), false); p.pubs.set(src, pub); r.emit(E.TrackPublished, pub, p); r.emit(E.TrackSubscribed, pub.track, pub, p) }
      return p },
    hand(identity, on) { const r = this.room, p = r.remoteParticipants.get(identity); if (on) p.attributes.hand = String(Date.now()); else delete p.attributes.hand; r.emit(E.ParticipantAttributesChanged, { hand: on ? p.attributes.hand : "" }, p) },
    data(identity, topic, obj) { const r = this.room, p = r.remoteParticipants.get(identity); r.emit(E.DataReceived, new TextEncoder().encode(JSON.stringify(obj)), p, 0, topic) },
    mute(identity, src, muted) { const p = this.room.remoteParticipants.get(identity), pub = p.pubs.get(src); pub.isMuted = muted; this.room.emit(muted ? E.TrackMuted : E.TrackUnmuted, pub, p) },
    cam(identity, on) { const r = this.room, p = r.remoteParticipants.get(identity); let pub = p.pubs.get(Source.Camera); if (!pub) { pub = new Pub(Source.Camera, new Track("video"), !on); p.pubs.set(Source.Camera, pub); r.emit(E.TrackSubscribed, pub.track, pub, p) } this.mute(identity, Source.Camera, !on) },
    speak(ids) { const r = this.room; r.activeSpeakers = ids.map(i => r.remoteParticipants.get(i) || r.localParticipant); r.emit(E.ActiveSpeakersChanged, r.activeSpeakers) },
    leave(identity) { const r = this.room, p = r.remoteParticipants.get(identity); r.remoteParticipants.delete(identity); r.emit(E.ParticipantDisconnected, p) },
    reconnecting() { this.room.emit(E.Reconnecting) }, reconnected() { this.room.emit(E.Reconnected) },
    kick(reason) { this.room.state = "disconnected"; this.room.emit(E.Disconnected, reason) },
    noAudio() { this.room.canPlaybackAudio = false; this.room.emit(E.AudioPlaybackStatusChanged) }
  }
  globalThis.LivekitClient = { Room, RoomEvent: E, Track: { Source }, VideoPresets: { h180: {}, h360: {}, h540: { resolution: { width: 960, height: 540 } } }, DisconnectReason: { DUPLICATE_IDENTITY: 5 } }
})()`
