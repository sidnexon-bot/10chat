# 10chat

Chat skupiny 10men. Stejná databáze (Firebase `base-39f52`, RTDB uzel `/chat`) a stejné přihlášení (Google přes Firebase Auth, členství z `/membersByUid`, role z `/rolesByUid`) jako 10base, 10space, 10korun a Marek.

Statická aplikace bez sestavování (HTML + ES moduly), hostuje se přes GitHub Pages: https://sidnexon-bot.github.io/10chat/

## Co umí
- **Kanály** s přístupem po rolích (Vlastník, Správce, Umělecký vedoucí, Člen, Host i vlastní role) a výjimkami pro osoby: kdo nevidí, kdo jen čte, kdo píše; kanály zakládá, upravuje a maže správce. Vlastní role spravuje správce v Nastavení.
- **Vlákna**: samostatná témata v kanálu i vlákno z konkrétní zprávy, volitelně s vlastním přístupem, sledování vlákna, uzavření, smazání.
- **Potvrzení o doručení**: dvě fajfky (doručeno, zobrazeno) a po swipe doleva informace, kdo zprávu dostal a viděl a kdy.
- **Zprávy**: odpověď s citací, úprava, smazání, reakce, připnutí, formátování (**tučně**, *kurzíva*, `kód`, citace, odkazy, náhled obrázků), hledání.
- **Odkazy a sdílení**: „Kopírovat odkaz na zprávu“ (`#/místnost/zpráva`), vložený odkaz se zobrazí jako čip, „Sdílet do…“ pošle kartu zprávy nebo vlákna do jiného kanálu či vlákna.
- **Přílohy, GIFy, samolepky**: až 6 souborů na zprávu (obrázky, PDF, Office, text, zvuk, video, ZIP; do 8 MB), přetažení nebo vložení ze schránky, náhled obrázků; samolepky (vestavěné i vlastní sdílené) a GIFy z Giphy.
- **Feed**: zeď ke každé akci z databáze (bez zkoušek): příspěvky s přílohami a GIFy, komentáře, odpovědi na komentáře a reakce jako na Facebooku; oznámení o zmínkách a komentářích.
- **Označování**: `@člen`, `@všichni`, `@1. tenor`, `@správci`…, `#kanál`; zmínky se zvýrazní.
- **Hovory**: konferenční audio a video hovory až pro 11 členů přímo v kanálu nebo vlákně (LiveKit Cloud), s oznámením o zahájeném hovoru.
- **Nastavení** jako stránka (rozcestník s profilem, skupinami a podstránkami, na počítači dva sloupce): vzhled, oznámení, ztlumené místnosti, správa kanálů a rolí, osobní údaje, ladění.
- **Oznámení**: schránka v aplikaci (zmínky, odpovědi, sledovaná vlákna), nepřečtené odznaky, ztlumení místností, Web Push i při zavřené aplikaci.
- Vzhled podle designových pravidel 10men: Apple a Android na telefonu, Fluent na počítači, světlý i tmavý režim.

## Nasazení (jednorázově, provádí správce projektu)
1. **Pravidla databáze**: uzel `chat` je v `database.rules.chat.json` (generuje `node tools/gen-rules.js`). V repu `dataroom-10men` je už vložený do `database.rules.json`; nasadit `firebase deploy --only database`.
2. **Push funkce**: `functions/chat.js` + `exports.chatPush` v `functions/index.js`, klíče VAPID v `functions/.env` (necommitovat). Nasadit `firebase deploy --only functions:chatPush`.
3. **Přílohy a samolepky**: `functions/chatFiles.js` + exporty `chatUpload`, `chatGifs`, `chatCleanupMessage`, `chatCleanupSticker` v `functions/index.js` (region europe-west1). Nasadit `firebase deploy --only functions:chatUpload,functions:chatGifs,functions:chatCleanupMessage,functions:chatCleanupSticker` a znovu pravidla databáze.
   **Feed** (1.3.0): navíc `functions:chatCleanupFeedPost,functions:chatCleanupFeedComment` a `functions:chatPush` (odkaz z oznámení o komentáři); pravidla `feed` jsou v témže `database.rules.chat.json`. Soubory jdou do Storage (`chat-files/…`, `chat-stickers/…`), zapisuje je jen server. **GIFy**: klíč Giphy (https://developers.giphy.com, typ API) vložit do RTDB na `/chat_config/giphyKey`; bez něj karta GIF ukáže hlášku, zbytek funguje.
   **Hovory** (2.2.0): `functions/chatCall.js` + export `chatCallToken` v `functions/index.js`; pravidla `calls` a typ oznámení `call` (znovu nasadit pravidla databáze) a `functions:chatPush`. **Zapnutí:** založit projekt na https://cloud.livekit.io (region Evropa), v Settings, Keys vytvořit klíč a do `functions/.env` doplnit `LIVEKIT_URL=wss://…livekit.cloud`, `LIVEKIT_API_KEY=…`, `LIVEKIT_API_SECRET=…`, pak `firebase deploy --only functions:chatCallToken`. Bez nich je hovor vypnutý a tlačítko se nezobrazí (stav: `GET chatCallToken` vrací `{"enabled":true|false}`). Knihovna `livekit-client` se načítá z jsDelivr (verze v `call.js`).
   **Naplánovaný hovor** (2.5.0): `functions/chatCall.js` (`schedule`) + export `chatCallSchedule` v `functions/index.js`, `onAkceCreated` přeskakuje akce s `chat_rid`, pravidla `plan` (znovu nasadit pravidla databáze). Nasadit `firebase deploy --only functions:chatCallSchedule,functions:chatPlanCleanup,functions:onAkceCreated`, pak klient. Změny a zrušení jdou přes `chatCallSchedule` (action update, delete); plán v `/chat/plan` klient jen čte. Plán je v `/chat/plan/{místnost}/{id}`; propsaná akce má typ Schůzka a `call_url` na `…/10chat/#/call/{místnost}` (10base z `call_url` dělá tlačítko Připojit se); do 10base propisují role v `SCHEDULE_ROLES` (ADMIN, Owner).
5. **První spuštění**: správce otevře 10chat a v prázdném seznamu klikne na „Vytvořit základní kanály“.
6. Doména: `sidnexon-bot.github.io` už je v Authentication → Authorized domains. Pro vlastní doménu (např. chat.10men.cz) přidat soubor `CNAME`, DNS záznam a doménu do Authorized domains.

## Datový model (`/chat`)
`users/{uid}` profil (e-mail musí sedět s účtem) · `rooms/{id}` kanály a vlákna (`type`, `cid`, `roles`…) · `messages/{room}/{id}` (volitelně `att`, `gif`, `st`) · `stickers/{id}` sdílené samolepky · `feed/posts|comments|reactions/{akce}/…`, `feed/meta/{akce}`, `feed/reads/{uid}/{akce}` zeď akce · `reactions/{room}/{msg}/{emoji}/{uid}` · `pins` · `typing` · `followers`, `follows` · `reads/{uid}/{room}` · `prefs/{uid}` · `inbox/{uid}/{id}` oznámení · `push/{uid}/{id}` odběry Web Push (čte jen server) · `presence` · `calls/{room}/p/{uid}` kdo je v hovoru místnosti (ts, jméno; mizí při odchodu nebo výpadku).

## Testy
`tools/mediarules.js` ověřuje pravidla pro přílohy, GIFy a samolepky (`node tools/mediarules.js cesta/k/database.rules.json`). `tools/media-ui-test.js` je test klienta v prohlížeči proti falešnému Firebase (`tools/fake-firebase.js`); potřebuje `npm i playwright` a `npx playwright install chromium`.
`tools/feedrules.js` ověřuje pravidla Feedu (příspěvky, komentáře, odpovědi, reakce, mazání) a mazání zprávy v kanálu; `tools/feed-ui-test.js` je test Feedu v prohlížeči (42 kontrol, na konci přehraje zápisy proti pravidlům: `RULES=cesta/k/database.rules.json`).
`tools/rulesim.js` a `tools/rulestest.js` ověřují pravidla databáze simulátorem (zápisy aplikace i útoky); spouštějí se proti zkušební kopii s falešným Firebase.

`tools/settings-ui-test.js` testuje stránku Nastavení (61 kontrol), `tools/splash-test.js` úvodní obrazovku, `tools/viewport-kick-test.js` přepočet okna na iPhonu (WebKit, `NODE_PATH` na Playwright 1.49).
`tools/mobile-head-test.js` testuje hlavičku stránek a nabídku profilu na telefonu (Apple, Android, tmavý režim, počítač beze změny; 41 kontrol).
`tools/call-schedule-test.js` testuje serverové plánování hovoru (zápis akce, docházky, kalendáře, Discord, kontroly), `tools/schedule-ui-test.js` formulář, pruh a odkaz v prohlížeči (51 kontrol, včetně obousměrné synchronizace s akcí v 10base).
`tools/call-ui-test.js` testuje hovory v prohlížeči (96 kontrol, včetně ruky, reakcí, chatu v hovoru, připnutí a záznamů o hovoru v konverzaci): přístup k tokenu proti skutečné funkci `functions/chatCall.js`, klient proti falešnému Firebase a věrné zkratce knihovny LiveKit (`tools/fake-livekit.js`), zápisy proti pravidlům. `tools/callrules.js` ověřuje pravidla hovorů. Skutečný přenos zvuku a obrazu se testuje ručně (dva prohlížeče a skutečný LiveKit).
