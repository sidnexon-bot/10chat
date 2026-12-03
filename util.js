// Pomocné funkce: bezpečné vykreslení textu zpráv, ikony, čas.

export const esc = s => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

export const $ = (sel, root = document) => root.querySelector(sel)
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)]

// ── Ikony: obrys 1,8 px, bez emoji ────────────────────────────────────
const ICONS = {
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  mic: '<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8"/>',
  micOff: '<path d="m1 1 22 22"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"/><path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23M12 19v4M8 23h8"/>',
  video: '<path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/>',
  videoOff: '<path d="M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2m5.66 0H14a2 2 0 0 1 2 2v3.34l1 1L23 7v10"/><path d="m1 1 22 22"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-4 0"/><path d="M14 10V4a2 2 0 0 0-4 0v2"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  sparkle: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.29 1.29L3 12l5.8 1.9a2 2 0 0 1 1.29 1.29L12 21l1.9-5.8a2 2 0 0 1 1.29-1.29L21 12l-5.8-1.9a2 2 0 0 1-1.29-1.29Z"/>',
  flip: '<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  hash: '<path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7z"/>',
  reply: '<path d="M9 14 4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9.5h.01M15 9.5h.01"/>',
  thread: '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  threads: '<path d="M17 9V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10l3-3h3"/><path d="M21 21l-3-3h-5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v9z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  share: '<path d="M15 14l5-5-5-5"/><path d="M4 20v-7a4 4 0 0 1 4-4h12"/>',
  pin: '<path d="M12 17v5"/><path d="M9 3h6l-1 7 3 3v2H7v-2l3-3z"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  bellOff: '<path d="M13.7 21a2 2 0 0 1-3.4 0"/><path d="M18.6 13A17 17 0 0 1 18 8a6 6 0 0 0-9.3-5"/><path d="M6.3 6.3A6 6 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="m2 2 20 20"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9"/><path d="M16 3.1a4 4 0 0 1 0 7.8"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  tick: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  ticks: '<path d="M1.5 12.5L6 17l8.5-9.5"/><path d="M10 15.5l2 1.5L22 7"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9"/><path d="M10 13h4"/>',
  chat: '<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.6-.8L3 21l1.9-5.4A8.4 8.4 0 1 1 21 11.5z"/>',
  external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14 21 3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  feed: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><path d="M7 13.5h6M7 16.5h9"/>',
  car: '<path d="M5 17H3v-4l2-6h14l2 6v4h-2"/><path d="M3 13h18M8 17h8"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  thumb: '<path d="M7 11v9H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z"/><path d="m7 11 4-8a2.5 2.5 0 0 1 2.5 2.7L13 9h5.3a2 2 0 0 1 2 2.4l-1.3 7A2 2 0 0 1 17 20H7"/>',
  poll: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5L5 20"/>',
  eye: '<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>',
  comment: '<path d="M21 12a8 8 0 0 1-11.6 7.1L3 20.5l1.5-4.9A8 8 0 1 1 21 12z"/>',
  clip: '<path d="m21 11.5-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9"/>',
  sticker: '<path d="M15.5 3H6a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h7l8-8V6a3 3 0 0 0-3-3h-1.5"/><path d="M21 13h-5a3 3 0 0 0-3 3v5"/><path d="M8.5 9.5h.01M14.5 9.5h.01M8.5 14c1 1 2.5 1 3.5 0"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  mega: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  megaOff: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/><path d="m1 1 22 22"/>'
}
export const ic = (name, cls = "") =>
  `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`

// ── Čas ───────────────────────────────────────────────────────────────
const tf = new Intl.DateTimeFormat("cs-CZ", { hour: "2-digit", minute: "2-digit" })
const df = new Intl.DateTimeFormat("cs-CZ", { weekday: "long", day: "numeric", month: "numeric" })
const dfYear = new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "numeric", year: "numeric" })
const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() }
export const fmtTime = ts => ts ? tf.format(new Date(ts)) : ""
export function fmtDay(ts) {
  const diff = Math.round((startOfDay(Date.now()) - startOfDay(ts)) / 864e5)
  if (diff === 0) return "Dnes"
  if (diff === 1) return "Včera"
  return new Date(ts).getFullYear() === new Date().getFullYear() ? df.format(new Date(ts)) : dfYear.format(new Date(ts))
}
export function fmtRel(ts) {
  if (!ts) return ""
  const diff = Date.now() - ts
  if (diff < 60e3) return "právě teď"
  if (diff < 3600e3) return `před ${Math.floor(diff / 60e3)} min`
  const d = Math.round((startOfDay(Date.now()) - startOfDay(ts)) / 864e5)
  if (d === 0) return "dnes " + fmtTime(ts)
  if (d === 1) return "včera " + fmtTime(ts)
  return new Date(ts).toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric" })
}
export const sameDay = (a, b) => startOfDay(a) === startOfDay(b)

export const plural = (n, one, few, many) => n === 1 ? one : (n >= 2 && n <= 4 ? few : many)

// ── Avatar ────────────────────────────────────────────────────────────
// iniciály jako v 10base: první písmeno prvního a posledního slova jména
export const initials = name => String(name || "?").trim().split(/\s+/).filter(Boolean).map(w => w[0]).filter((c, k, a) => k === 0 || k === a.length - 1).join("").toUpperCase() || "?"
export function avatarHue(key) {
  let h = 0
  for (const c of String(key)) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return 200 + (h % 140)      // jen modrá až purpurová, ať se barvy neplést se stavem docházky
}

// ── Text zprávy ───────────────────────────────────────────────────────
// Ukládá se prostý text s tokeny: <@uid> člen, <@&klíč> skupina, <#idMístnosti> kanál nebo vlákno.
// Vykreslení nejdřív vše escapuje, až potom přidává značky; odkazy jen http/https.
export const IMG_RE = /\.(png|jpe?g|gif|webp|avif)(\?[^\s]*)?$/i

export function renderText(text, ctx = {}) {
  const stash = []
  const keep = html => { stash.push(html); return `\u0000${stash.length - 1}\u0000` }
  let s = String(text == null ? "" : text).replace(/\u0000/g, "")
  s = s.replace(/```([\s\S]*?)```/g, (_, c) => keep(`<pre class="code">${esc(c.replace(/^\n/, "").replace(/\n$/, ""))}</pre>`))
  s = s.replace(/`([^`\n]+)`/g, (_, c) => keep(`<code>${esc(c)}</code>`))
  s = esc(s)

  s = s.replace(/&lt;@&amp;(\w+)&gt;/g, (_, k) => keep(`<span class="mention group${ctx.meInGroup?.(k) ? " me" : ""}">@${esc(ctx.groupLabel?.(k) || k)}</span>`))
  s = s.replace(/&lt;@([\w-]{6,64})&gt;/g, (_, u) => keep(`<span class="mention${u === ctx.meUid ? " me" : ""}" data-uid="${esc(u)}" role="button" tabindex="0">@${esc(ctx.userName?.(u) || "člen")}</span>`))
  s = s.replace(/&lt;#([\w-]{4,64})&gt;/g, (_, r) => keep(`<a class="mention room" href="#/${esc(r)}">#${esc(ctx.roomName?.(r) || "kanál")}</a>`))

  s = s.replace(/https?:\/\/[^\s<]*[^\s<.,;:!?)\]}]/g, raw => {
    const url = raw.replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    const own = ctx.ownBase && url.startsWith(ctx.ownBase + "#/") ? url.slice(ctx.ownBase.length + 2).split("/") : null
    if (own && /^[\w-]{1,64}$/.test(own[0] || "")) {
      const [rid, mid] = own
      const label = (ctx.roomName?.(rid) || "místnost") + (mid ? " › zpráva" : "")
      return keep(`<a class="ilink" href="#/${esc(rid)}${mid ? "/" + esc(mid) : ""}">${ic("link")}<span>${esc(label)}</span></a>`)
    }
    return keep(`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url.length > 60 ? url.slice(0, 57) + "…" : url)}</a>`)
  })

  s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
  s = s.replace(/(^|[\s(>])\*([^*\n]+)\*(?=$|[\s).,!?:;<])/g, "$1<em>$2</em>")
  s = s.replace(/(^|[\s(>])_([^_\n]+)_(?=$|[\s).,!?:;<])/g, "$1<em>$2</em>")
  s = s.replace(/~~([^~\n]+)~~/g, "<s>$1</s>")

  const out = []
  let quote = []
  const flush = () => { if (quote.length) { out.push(`<blockquote>${quote.join("<br>")}</blockquote>`); quote = [] } }
  for (const line of s.split("\n")) {
    if (/^&gt; ?/.test(line)) quote.push(line.replace(/^&gt; ?/, ""))
    else { flush(); out.push(line) }
  }
  flush()
  s = out.join("\n").replace(/<\/blockquote>\n/g, "</blockquote>").replace(/\n/g, "<br>")
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => stash[+i] ?? "")
}

export function imageUrls(text) {
  const urls = String(text || "").match(/https:\/\/[^\s<>"']+/g) || []
  return urls.filter(u => IMG_RE.test(u)).slice(0, 3)
}

// Vložená videa a příspěvky (Instagram, YouTube, TikTok, Vimeo): adresa rámu se vždy skládá z ID, které odkaz obsahuje, nikdy se nepřebírá z textu.
const EMBEDS = [
  // kromě instagram.com i zrcadla, přes která se odkazy často sdílejí (kkinstagram, ddinstagram, vxinstagram, instagramez); ID je v nich stejné, rám se vždy skládá z instagram.com
  { cls: "ig", label: "Otevřít na Instagramu", re: /^https:\/\/(?:[a-z]{1,2}\.)?(?:www\.)?(?:instagram|kkinstagram|ddinstagram|vxinstagram|instagramez)\.com\/(?:[\w.]+\/)?(p|reels?|tv)\/([\w-]{5,20})(?![\w-])/, src: m => `https://www.instagram.com/${m[1] === "reels" ? "reel" : m[1]}/${m[2]}/embed/`, url: m => `https://www.instagram.com/${m[1] === "reels" ? "reel" : m[1]}/${m[2]}/` },
  { cls: "yt", label: "Otevřít na YouTube", re: /^https:\/\/(?:www\.|m\.|music\.)?youtube\.com\/watch\?(?:[^\s#]*&)?v=([\w-]{11})(?![\w-])/, src: m => `https://www.youtube-nocookie.com/embed/${m[1]}` },
  { cls: "yt", label: "Otevřít na YouTube", re: /^https:\/\/youtu\.be\/([\w-]{11})(?![\w-])/, src: m => `https://www.youtube-nocookie.com/embed/${m[1]}` },
  { cls: "yt short", label: "Otevřít na YouTube", re: /^https:\/\/(?:www\.|m\.)?youtube\.com\/shorts\/([\w-]{11})(?![\w-])/, src: m => `https://www.youtube-nocookie.com/embed/${m[1]}` },
  { cls: "tt", label: "Otevřít na TikToku", re: /^https:\/\/(?:www\.)?tiktok\.com\/@[\w.]+\/video\/(\d{8,25})(?!\d)/, src: m => `https://www.tiktok.com/embed/v2/${m[1]}` },
  { cls: "vm", label: "Otevřít na Vimeu", re: /^https:\/\/(?:www\.)?vimeo\.com\/(\d{6,12})(?!\d)/, src: m => `https://player.vimeo.com/video/${m[1]}` }
]
const embedOf = u => { for (const e of EMBEDS) { const m = e.re.exec(u); if (m) return { cls: e.cls, label: e.label, src: e.src(m), url: e.url ? e.url(m) : u } } return null }
export function embedsOf(text) {
  const out = [], seen = new Set()
  for (const u of String(text || "").match(/https:\/\/[^\s<>"']+/g) || []) {
    const e = embedOf(u); if (!e || seen.has(e.src)) continue
    seen.add(e.src); out.push(e)
    if (out.length >= 2) break
  }
  return out
}
// zpráva (příspěvek, komentář) je jen odkaz (odkazy) na video: ukáže se samotné video bez bubliny a bez textu odkazu
export const embedOnly = text => { const t = String(text || "").trim().split(/\s+/).filter(Boolean); return t.length > 0 && t.length <= 2 && t.every(u => !!embedOf(u)) }
export const embedsHtml = text => embedsOf(text).map(e => `<div class="embed-wrap"><div class="embed ${e.cls}"><iframe src="${esc(e.src)}" loading="lazy" title="Náhled odkazu" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div><a class="embed-src" href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">${e.label}</a></div>`).join("")

// Úryvek bez značek pro náhledy, odpovědi a oznámení
export function plainSnippet(text, ctx = {}, max = 140) {
  let s = String(text || "")
    .replace(/<@&(\w+)>/g, (_, k) => "@" + (ctx.groupLabel?.(k) || k))
    .replace(/<@([\w-]{6,64})>/g, (_, u) => "@" + (ctx.userName?.(u) || "člen"))
    .replace(/<#([\w-]{4,64})>/g, (_, r) => "#" + (ctx.roomName?.(r) || "kanál"))
    .replace(/```[\s\S]*?```/g, " [kód] ")
    .replace(/[*_~`>]/g, "")
    .replace(/\s+/g, " ").trim()
  return s.length > max ? s.slice(0, max - 1) + "…" : s
}

export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms) } }
export const clip = (s, n) => String(s || "").slice(0, n)
export const fold = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()

// Šířka zástupného textu pole (kolik místa potřebuje, aby se vešel na jeden řádek); pole pro psaní podle ní rozhoduje, jestli tlačítka dát vedle nebo pod text
let _pw
export function placeholderWidth(ta) {
  const cs = getComputedStyle(ta), sp = (_pw ||= Object.assign(document.createElement("span"), { ariaHidden: "true" }))
  Object.assign(sp.style, { position: "absolute", visibility: "hidden", whiteSpace: "nowrap", left: "-9999px", top: "0", font: cs.font, letterSpacing: cs.letterSpacing, textIndent: "0" })
  sp.textContent = ta.placeholder || ""; if (!sp.isConnected) document.body.appendChild(sp)
  return sp.getBoundingClientRect().width
}
