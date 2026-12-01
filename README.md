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
- **Oznámení**: schránka v aplikaci (zmínky, odpovědi, sledovaná vlákna), nepřečtené odznaky, ztlumení místností, Web Push i při zavřené aplikaci.
- Vzhled podle designových pravidel 10men: Apple a Android na telefonu, Fluent na počítači, světlý i tmavý režim.

## Nasazení (jednorázově, provádí správce projektu)
1. **Pravidla databáze**: uzel `chat` je v `database.rules.chat.json` (generuje `node tools/gen-rules.js`). V repu `dataroom-10men` je už vložený do `database.rules.json`; nasadit `firebase deploy --only database`.
2. **Push funkce**: `functions/chat.js` + `exports.chatPush` v `functions/index.js`, klíče VAPID v `functions/.env` (necommitovat). Nasadit `firebase deploy --only functions:chatPush`.
3. **Přílohy a samolepky**: `functions/chatFiles.js` + exporty `chatUpload`, `chatGifs`, `chatCleanupMessage`, `chatCleanupSticker` v `functions/index.js` (region europe-west1). Nasadit `firebase deploy --only functions:chatUpload,functions:chatGifs,functions:chatCleanupMessage,functions:chatCleanupSticker` a znovu pravidla databáze.
   **Feed** (1.3.0): navíc `functions:chatCleanupFeedPost,functions:chatCleanupFeedComment` a `functions:chatPush` (odkaz z oznámení o komentáři); pravidla `feed` jsou v témže `database.rules.chat.json`. Soubory jdou do Storage (`chat-files/…`, `chat-stickers/…`), zapisuje je jen server. **GIFy**: klíč Giphy (https://developers.giphy.com, typ API) vložit do RTDB na `/chat_config/giphyKey`; bez něj karta GIF ukáže hlášku, zbytek funguje.
4. **První spuštění**: správce otevře 10chat a v prázdném seznamu klikne na „Vytvořit základní kanály“.
5. Doména: `sidnexon-bot.github.io` už je v Authentication → Authorized domains. Pro vlastní doménu (např. chat.10men.cz) přidat soubor `CNAME`, DNS záznam a doménu do Authorized domains.

## Datový model (`/chat`)
`users/{uid}` profil (e-mail musí sedět s účtem) · `rooms/{id}` kanály a vlákna (`type`, `cid`, `roles`…) · `messages/{room}/{id}` (volitelně `att`, `gif`, `st`) · `stickers/{id}` sdílené samolepky · `feed/posts|comments|reactions/{akce}/…`, `feed/meta/{akce}`, `feed/reads/{uid}/{akce}` zeď akce · `reactions/{room}/{msg}/{emoji}/{uid}` · `pins` · `typing` · `followers`, `follows` · `reads/{uid}/{room}` · `prefs/{uid}` · `inbox/{uid}/{id}` oznámení · `push/{uid}/{id}` odběry Web Push (čte jen server) · `presence`.

## Testy
`tools/mediarules.js` ověřuje pravidla pro přílohy, GIFy a samolepky (`node tools/mediarules.js cesta/k/database.rules.json`). `tools/media-ui-test.js` je test klienta v prohlížeči proti falešnému Firebase (`tools/fake-firebase.js`); potřebuje `npm i playwright` a `npx playwright install chromium`.
`tools/feedrules.js` ověřuje pravidla Feedu (příspěvky, komentáře, odpovědi, reakce, mazání) a mazání zprávy v kanálu; `tools/feed-ui-test.js` je test Feedu v prohlížeči (42 kontrol, na konci přehraje zápisy proti pravidlům: `RULES=cesta/k/database.rules.json`).
`tools/rulesim.js` a `tools/rulestest.js` ověřují pravidla databáze simulátorem (zápisy aplikace i útoky); spouštějí se proti zkušební kopii s falešným Firebase.
