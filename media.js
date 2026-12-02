// Přílohy, samolepky a GIFy: příprava souborů, nahrávání na server (funkce chatUpload), hledání GIFů (chatGifs) a vykreslení.
import { esc, ic } from "./util.js"

const FN = "https://europe-west1-base-39f52.cloudfunctions.net/"
export const MAX_ATT = 6
export const MAX_FILE = 8 * 1024 * 1024
export const MAX_STICKER = 1024 * 1024

export const fmtSize = n => n < 1024 ? n + " B" : n < 1048576 ? Math.round(n / 1024) + " kB" : (n / 1048576).toFixed(1).replace(".", ",") + " MB"
const extOf = n => (/\.([a-z0-9]+)$/i.exec(n || "") || [])[1]?.toLowerCase() || ""
const safeUrl = u => /^https:\/\//.test(u || "") ? u : ""

// Vestavěné samolepky: velké emoji, kterým chat dá vlastní bublinu bez pozadí.
export const STICKER_PACKS = [
  { id: "kapela", label: "Kapela", items: ["🎸", "🎤", "🎼", "🎵", "🎶", "🥁", "🎹", "🎺", "🎻", "🪕", "🎧", "🎙️", "👏", "🙌", "🤘", "🔥"] },
  { id: "nalada", label: "Nálada", items: ["😀", "😂", "🤣", "😍", "😎", "🥳", "🤔", "😅", "😴", "🤯", "😢", "😡", "🙈", "🫡", "🥹", "😇"] },
  { id: "reakce", label: "Reakce", items: ["👍", "👎", "👌", "🙏", "💪", "🤝", "❤️", "💙", "💯", "✅", "❌", "❓", "❗", "👀", "✨", "🎉"] },
  { id: "hospoda", label: "Po zkoušce", items: ["🍺", "🍻", "🥂", "🍷", "☕", "🍕", "🍔", "🌭", "🥨", "🍰", "🚗", "🏠", "📍", "📅", "⏰", "🎫"] }
]

// ── Příprava souborů ────────────────────────────────────────────────
async function decode(file) { try { return await createImageBitmap(file) } catch { return null } }
const toBlob = (c, type, q) => new Promise(r => c.toBlob(r, type, q))

// Velké fotky se zmenší (max 2000 px, JPEG), aby se vešly do limitu a nezabíraly místo; GIFy a malé obrázky zůstanou beze změny.
export async function prepareFile(file) {
  const out = { blob: file, name: file.name || "soubor", mime: file.type || "", w: 0, h: 0 }
  if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) return out
  const bmp = await decode(file)
  if (!bmp) return out
  out.w = bmp.width; out.h = bmp.height
  const big = Math.max(bmp.width, bmp.height) > 2400 || file.size > 1.5 * 1048576
  if (big && file.type !== "image/gif") {
    const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height))
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height)
    const b = await toBlob(c, "image/jpeg", 0.85)
    if (b && b.size < file.size) { out.blob = b; out.mime = "image/jpeg"; out.name = out.name.replace(/\.[^.]+$/, "") + ".jpg"; out.w = c.width; out.h = c.height }
  }
  bmp.close?.()
  return out
}

// Samolepka: PNG do 512 px (průhlednost zůstane), animovaný GIF se nechá, pokud se vejde do 1 MB.
export async function prepareSticker(file) {
  if (!/^image\//.test(file.type)) throw new Error("Samolepka musí být obrázek.")
  const bmp = await decode(file)
  if (!bmp) throw new Error("Obrázek se nepodařilo přečíst.")
  const w0 = bmp.width, h0 = bmp.height
  if (file.type === "image/gif" && file.size <= MAX_STICKER) return { blob: file, name: file.name || "samolepka.gif", w: w0, h: h0 }
  const k = Math.min(1, 512 / Math.max(w0, h0))
  const c = document.createElement("canvas"); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k)
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height)
  const b = await toBlob(c, "image/png")
  bmp.close?.()
  if (!b || b.size > MAX_STICKER) throw new Error("Samolepka je po zmenšení pořád větší než 1 MB.")
  return { blob: b, name: (file.name || "samolepka").replace(/\.[^.]+$/, "") + ".png", w: c.width, h: c.height }
}

async function call(user, path, init) {
  const token = await user.getIdToken()
  const r = await fetch(FN + path, { ...init, headers: { ...(init.headers || {}), Authorization: "Bearer " + token } })
  let j = null; try { j = await r.json() } catch {}
  if (!r.ok || !j?.success) throw Object.assign(new Error(j?.error || `Chyba serveru (${r.status})`), { status: r.status })
  return j
}

export async function upload(user, blob, { kind, rid, aid, name }) {
  const q = new URLSearchParams({ kind, name, ...(rid ? { rid } : {}), ...(aid ? { aid } : {}) })
  return (await call(user, "chatUpload?" + q, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: blob })).file
}

export async function searchGifs(user, q, offset = 0) {
  return (await call(user, "chatGifs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q, offset }) })).gifs
}

// ── Vykreslení ──────────────────────────────────────────────────────
export const attList = att => !att ? [] : (Array.isArray(att) ? att : Object.keys(att).sort().map(k => att[k])).filter(a => a && safeUrl(a.u))
export const kindOf = a => /^image\//.test(a.m || "") ? "image" : /^audio\//.test(a.m || "") ? "audio" : /^video\//.test(a.m || "") ? "video" : "file"

export function attHtml(att) {
  const list = attList(att); if (!list.length) return ""
  const imgs = list.filter(a => kindOf(a) === "image"), rest = list.filter(a => kindOf(a) !== "image")
  const grid = imgs.length ? `<div class="att-grid n${Math.min(imgs.length, 4)}">${imgs.map(a => `<button type="button" class="att-img" data-act="lightbox" data-u="${esc(a.u)}" data-n="${esc(a.n)}" aria-label="Zvětšit obrázek ${esc(a.n)}"><img src="${esc(a.u)}" alt="${esc(a.n)}" loading="lazy" ${a.w && a.h ? `width="${a.w}" height="${a.h}"` : ""} onerror="this.closest('.att-img').classList.add('broken')"></button>`).join("")}</div>` : ""
  const other = rest.map(a => {
    const k = kindOf(a)
    if (k === "audio") return `<div class="att-media"><span class="att-name">${esc(a.n)} <small>${esc(fmtSize(a.s))}</small></span><audio controls preload="none" src="${esc(a.u)}"></audio></div>`
    if (k === "video") return `<div class="att-media"><video controls preload="metadata" playsinline src="${esc(a.u)}"></video><span class="att-name">${esc(a.n)} <small>${esc(fmtSize(a.s))}</small></span></div>`
    return `<a class="att-file" href="${esc(a.u)}" target="_blank" rel="noopener noreferrer" download="${esc(a.n)}">${ic(extOf(a.n) === "pdf" ? "file" : "file")}<span><b>${esc(a.n)}</b><small>${esc(extOf(a.n).toUpperCase() || "Soubor")} · ${esc(fmtSize(a.s))}</small></span>${ic("download")}</a>`
  }).join("")
  return `<div class="atts">${grid}${other}</div>`
}

export function gifHtml(g) {
  if (!g || !safeUrl(g.u)) return ""
  const w = Math.min(280, g.w)
  return `<button type="button" class="gif" data-act="lightbox" data-u="${esc(g.u)}" data-n="${esc(g.t || "GIF")}" aria-label="GIF: ${esc(g.t || "zvětšit")}" style="width:${w}px;aspect-ratio:${g.w}/${g.h}"><img src="${esc(g.u)}" alt="${esc(g.t || "GIF")}" loading="lazy" referrerpolicy="no-referrer"></button><span class="gif-credit">GIF · Giphy</span>`
}

export function stickerHtml(s) {
  if (!s) return ""
  if (s.e) return `<span class="stk stk-e" role="img" aria-label="Samolepka ${esc(s.e)}">${esc(s.e)}</span>`
  if (!safeUrl(s.u)) return ""
  const k = Math.min(1, 160 / Math.max(s.w, s.h))   // pevná velikost předem, aby po načtení neposkočil seznam
  return `<button type="button" class="stk" data-act="lightbox" data-u="${esc(s.u)}" data-n="Samolepka" aria-label="Samolepka"><img src="${esc(s.u)}" alt="Samolepka" loading="lazy" style="width:${Math.round(s.w * k)}px;height:${Math.round(s.h * k)}px"></button>`
}

// Krátký popis zprávy bez textu (citace, poslední zpráva v seznamu, oznámení).
export function mediaLabel(m) {
  if (m.st) return "Samolepka"
  if (m.gif) return "GIF"
  const l = attList(m.att)
  if (!l.length) return ""
  if (l.length > 1) return `Přílohy (${l.length})`
  return kindOf(l[0]) === "image" ? "Obrázek" : "Soubor: " + l[0].n
}

// Foťák: na telefonu a tabletu (dotykové ovládání) otevře nativní fotoaparát přes <input capture>, jinde živý náhled z kamery v okně a tlačítko Vyfotit.
// fileInput je skrytý <input type=file>, který aplikace už má (po výběru ho zpracuje jeho change); capture z něj ostatní tlačítka sundávají (clearCapture).
export const clearCapture = input => { if (input) { input.removeAttribute("capture"); input.accept = "" } }
export function takePhoto({ fileInput, openModal, closeModal, toast, onFile }) {
  if (matchMedia("(pointer: coarse)").matches && fileInput) { fileInput.accept = "image/*"; fileInput.setAttribute("capture", "environment"); fileInput.click(); return }
  if (!navigator.mediaDevices?.getUserMedia) return toast("Tento prohlížeč neumí fotit.")
  let stream = null, el = null
  const stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null }
  navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false }).then(st => {
    stream = st
    el = openModal({ title: "Vyfotit", kind: "cam-modal", body: `<div class="cam"><video playsinline muted autoplay></video></div>`,
      actions: `<button class="btn" data-act="close-modal">Zrušit</button><button class="btn primary" id="cam-shot">${ic("camera")} Vyfotit</button>`, onClose: stop })
    const v = el.querySelector("video"); v.srcObject = st
    el.querySelector("#cam-shot").addEventListener("click", () => {
      if (!v.videoWidth) return
      const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext("2d").drawImage(v, 0, 0)
      c.toBlob(b => {
        if (!b) return toast("Fotku se nepodařilo pořídit.")
        const d = new Date(), p = n => String(n).padStart(2, "0")
        const file = new File([b], `foto-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.jpg`, { type: "image/jpeg" })
        stop(); closeModal(el); onFile(file)
      }, "image/jpeg", 0.9)
    })
  }).catch(e => toast(/Permission|NotAllowed|Denied/i.test(e.name + e.message) ? "Prohlížeč nemá povolený přístup ke kameře." : "Kameru se nepodařilo zapnout."))
}

