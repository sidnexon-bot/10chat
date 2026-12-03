// Nastavení jako stránka (stejná struktura jako v 10base, 10space a 10korun): rozcestník s profilem, skupiny s barevnými ikonami a šipkami,
// podstránky (Vzhled, Oznámení, …) v adrese #/settings/…, na počítači kategorie vlevo a obsah vpravo.
import { esc, ic, $ } from "./util.js"

const SUBS = { vzhled: "Vzhled", oznameni: "Oznámení", ztlumene: "Ztlumené místnosti", sprava: "Správa", ladeni: "Ladění", osobni: "Osobní údaje" }
const THEMES = [["auto", "Podle zařízení"], ["light", "Světlý"], ["dark", "Tmavý"]]
const APPS = [["10base", "https://app.10men.cz", "Docházka, akce a zkušebna"], ["10space", "https://space.10men.cz", "Soubory a data"], ["10korun", "https://cash.10men.cz", "Účetnictví"], ["Marek", "https://marek.10men.cz", "Asistent"]]

export function createSettings(h) {
  const { S, nameOf, avatar, roomTitle, akceName, devicePushOn, lsGet, isMod, isDesktop, roleLabel, memberOf, checkVersion } = h
  let sub = null, on = false, from = "#/", area = null

  const mutedList = () => Object.keys(S.prefs.muted || {}).filter(r => S.rooms[r] || (r.startsWith("f_") && akceName(r.slice(2))))
  const subs = () => Object.keys(SUBS).filter(k => k !== "sprava" || isMod())
  const cz = (n, a, b, c) => n === 1 ? a : n >= 2 && n <= 4 ? b : c
  const perm = () => "Notification" in window ? Notification.permission : "unsupported"

  const navRow = (go, icon, color, label, value, below) =>
    `<button type="button" class="st-nav${below ? " st-below" : ""}" data-go="${go}"><span class="st-nic" style="background:${color}" aria-hidden="true">${ic(icon)}</span><span class="st-nl">${esc(label)}${value ? `<span class="st-nsub">${esc(value)}</span>` : ""}</span>${value && !below ? `<span class="st-nv" aria-hidden="true">${esc(value)}</span>` : ""}<span class="st-nchev" aria-hidden="true">${ic("chevron")}</span></button>`
  const linkRow = ([name, url, desc]) =>
    `<a class="st-nav st-below" href="${url}" target="_blank" rel="noopener"><span class="st-nic" style="background:#8e8e93" aria-hidden="true">${ic("external")}</span><span class="st-nl">${esc(name)}<span class="st-nsub">${esc(desc)}</span></span><span class="st-nchev" aria-hidden="true">${ic("chevron")}</span></a>`

  function hubHtml() {
    const m = memberOf(S.email) || {}, theme = (THEMES.find(t => t[0] === S.themePref) || THEMES[0])[1]
    const muted = mutedList().length, pushOn = devicePushOn()
    const subline = [roleLabel(S.role), m.voice].filter(Boolean).join(" · ")
    const V = globalThis.TEN_VERSION || {}
    return `<button type="button" class="st-grp st-prof" data-go="osobni">${avatar(S.uid, "lg")}<span class="st-nl"><b>${esc(nameOf(S.uid))}</b>${subline ? `<span class="st-nsub" style="display:block">${esc(subline)}</span>` : ""}</span><span class="st-nchev" aria-hidden="true">${ic("chevron")}</span></button>
    <h3 class="st-sec">Přizpůsobit</h3>
    <div class="st-grp">${navRow("vzhled", "sun", "#5856d6", "Vzhled", theme)}${navRow("oznameni", "bell", "#ff3b30", "Oznámení", perm() === "unsupported" ? "Nepodporováno" : pushOn ? "Zapnuta" : "Vypnuta")}${navRow("ztlumene", "bellOff", "#ff9500", "Ztlumené místnosti", muted ? muted + " " + cz(muted, "místnost", "místnosti", "místností") : "Žádné")}</div>
    ${isMod() ? `<h3 class="st-sec">Správa</h3><div class="st-grp">${navRow("sprava", "sliders", "#007aff", "Kanály a role", "Nový kanál, správa rolí", true)}</div>` : ""}
    <h3 class="st-sec">Účet</h3>
    <div class="st-grp">${navRow("osobni", "user", "#8e8e93", "Osobní údaje", "Jméno, e-mail, role", true)}${navRow("ladeni", "info", "#8e8e93", "Ladění", "Diagnostika rozložení", true)}</div>
    <h3 class="st-sec">Další aplikace 10men</h3>
    <div class="st-grp">${APPS.map(linkRow).join("")}</div>
    <h3 class="st-sec">O aplikaci</h3>
    <div class="st-grp"><div class="st-nav st-static"><span class="st-nic" style="background:#5856d6" aria-hidden="true">${ic("chat")}</span><span class="st-nl">10chat ${esc(V.version || "")}<span class="st-nsub" style="display:block">Vydáno ${esc(V.date ? V.date.split("-").reverse().map(Number).join(". ") : "")}</span></span><button type="button" class="btn sm" data-check-update="1"><span id="st-upd-label">Zkontrolovat</span></button></div></div>
    <div class="st-foot"><button type="button" class="btn danger" data-act="logout">Odhlásit se</button></div>`
  }

  const info = (label, value) => `<div class="st-info"><span class="st-name">${esc(label)}</span><span class="st-val${value ? "" : " st-empty-v"}">${esc(value || "—")}</span></div>`
  const sw = (act, label, desc, onState, extra = "") => `<div class="set-row"><div><b>${esc(label)}</b><small>${esc(desc)}</small></div><button class="switch${onState ? " on" : ""}" role="switch" aria-checked="${onState}" data-act="${act}" aria-label="${esc(label)}" ${extra}><i></i></button></div>`

  function viewHtml(v) {
    if (v === "vzhled") return `<div class="st-card"><div class="set-row st-col"><div><b>Motiv</b><small>Světlý, tmavý, nebo podle nastavení telefonu či počítače. Platí na tomto zařízení.</small></div>
      <div class="seg wide" role="radiogroup" aria-label="Motiv">${THEMES.map(([k, l]) => `<button role="radio" aria-checked="${S.themePref === k}" class="${S.themePref === k ? "on" : ""}" data-act="theme" data-t="${k}">${l}</button>`).join("")}</div></div></div>`
    if (v === "oznameni") {
      const p = perm()
      return `<div class="st-card">${sw("push-toggle", "Oznámení na tomto zařízení", p === "unsupported" ? "Prohlížeč oznámení nepodporuje. Na iPhonu nejdřív přidejte aplikaci na plochu." : p === "denied" ? "Oznámení jsou v prohlížeči zakázaná. Povolte je v nastavení webu." : "Zmínky, odpovědi a sledovaná vlákna i při zavřené aplikaci.", devicePushOn(), p === "unsupported" || p === "denied" ? "disabled" : "")}</div>`
    }
    if (v === "ztlumene") {
      const list = mutedList()
      return list.length ? `<div class="st-card">${list.map(r => `<div class="set-row"><div><b>${esc(S.rooms[r] ? roomTitle({ ...S.rooms[r] }) : "Feed: " + akceName(r.slice(2)))}</b></div><button class="btn sm" data-act="unmute" data-rid="${esc(r)}">Zapnout</button></div>`).join("")}</div>`
        : `<div class="st-card"><p class="st-hint">Žádná místnost není ztlumená. Ztlumit ji můžete v nabídce kanálu nebo vlákna.</p></div>`
    }
    if (v === "sprava") return `<div class="st-card"><div class="set-row"><div><b>Nový kanál</b><small>Založí kanál s přístupem podle rolí.</small></div><button class="btn sm" data-act="new-channel">Přidat</button></div>
      <div class="set-row"><div><b>Správa rolí</b><small>Vlastní role a jejich členové.</small></div><button class="btn sm" data-act="manage-roles">Otevřít</button></div></div>`
    if (v === "ladeni") return `<div class="st-card">${sw("debug-toggle", "Diagnostika rozložení", "Ukáže rozměry plochy a barevné čáry okrajů. Pro hledání chyb zobrazení; pošlete mi snímek obrazovky.", lsGet("10chat_debug") === "1")}
      ${sw("nokick-toggle", "Vypnout přepočet okna (zkouška)", "Jen pro hledání chyb: aplikace pak okno po klávesnici nepřepočítává. Po přepnutí se načte znovu.", lsGet("10chat_nokick") === "1")}</div>`
    const m = memberOf(S.email) || {}
    return `<div class="st-card"><p class="st-hint">Údaje jsou jen pro čtení. Změnu nebo doplnění ti udělá správce v 10base.</p>
      <div class="st-who">${avatar(S.uid, "xl")}</div>
      ${info("Jméno a příjmení", nameOf(S.uid))}${info("E-mail", S.email)}${info("Hlas", m.voice)}${info("Uživatelská role", roleLabel(S.role))}</div>`
  }

  function pageHtml() {
    if (sub && !subs().includes(sub)) sub = null
    if (isDesktop()) {   // počítač: kategorie vlevo, obsah vpravo (jako Nastavení ve Windows)
      const cur = sub || "vzhled"; sub = cur
      return `<div class="st-two"><div class="st-top"><button type="button" class="st-back" data-back="1">${ic("back")}<span>Zpět</span></button><h2 class="st-title">Nastavení</h2></div>
        <div class="st-two-body"><nav class="st-two-nav" aria-label="Nastavení">${hubHtml().replace(`data-go="${cur}"`, `data-go="${cur}" data-sel="1"`)}</nav>
        <section class="st-two-pane"><h2 class="st-ptitle" tabindex="-1">${esc(SUBS[cur])}</h2>${viewHtml(cur)}</section></div></div>`
    }
    return `<div class="st-wrap${sub ? " st-sub-view" : ""}"><button type="button" class="st-back" data-back="1">${ic("back")}<span>${sub ? "Nastavení" : "Zpět"}</span></button>
      ${sub ? `<h2 class="st-ptitle" tabindex="-1">${esc(SUBS[sub])}</h2>${viewHtml(sub)}` : `<h2 class="st-title">Nastavení</h2>${hubHtml()}`}</div>`
  }

  function render(anim) {
    area = $("#settings"); if (!area || !on) return
    const y = window.scrollY, keep = area.querySelector(".st-two-pane")?.scrollTop || 0
    area.innerHTML = pageHtml()
    if (anim) { const w = area.querySelector(".st-wrap"); if (w) w.classList.add("st-anim"); window.scrollTo(0, 0); area.querySelector(".st-ptitle")?.focus({ preventScroll: true }) }
    else { window.scrollTo(0, y); const p = area.querySelector(".st-two-pane"); if (p) p.scrollTop = keep }
  }
  function open(s, prevHash) {
    const was = on, old = sub
    if (!was) from = /^#\/settings/.test(prevHash || "") || !prevHash ? "#/" : prevHash
    on = true; sub = s && SUBS[s] ? s : null
    return { changed: !was || old !== sub }
  }
  function close() { on = false; sub = null }

  function onClick(e) {
    const t = e.target.closest?.("[data-go],[data-back],[data-check-update]"); if (!t || !area?.contains(t)) return
    if (t.dataset.go) { location.hash = "#/settings/" + t.dataset.go; return }
    if (t.dataset.back) { location.hash = sub && !isDesktop() ? "#/settings" : from; return }
    if (t.dataset.checkUpdate) {
      const lb = $("#st-upd-label"); if (lb) lb.textContent = "Kontroluji…"
      checkVersion().then(r => { const l = $("#st-upd-label"); if (l) l.textContent = r === false ? "Máte nejnovější verzi" : r === null ? "Nepodařilo se zjistit" : "Nová verze " + r })
    }
  }
  document.addEventListener("click", onClick)

  return { open, close, render, get active() { return on }, get sub() { return sub }, from: () => from }
}
