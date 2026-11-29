# 10chat

Chat skupiny 10men. Stejná databáze (Firebase `base-39f52`, RTDB uzel `/chat`) a stejné přihlášení (Google přes Firebase Auth, členství z `/membersByUid`, role z `/rolesByUid`) jako 10base, 10space, 10korun a Marek.

Statická aplikace bez sestavování (HTML + ES moduly), hostuje se přes GitHub Pages: https://sidnexon-bot.github.io/10chat/

## Co umí
- **Kanály** s přístupem podle role (Vlastník, Správce, Umělecký vedoucí, Člen, Host = jen čtení); kanály zakládá a upravuje správce.
- **Vlákna**: samostatná témata v kanálu i vlákno z konkrétní zprávy, sledování vlákna, uzavření.
- **Zprávy**: odpověď s citací, úprava, smazání, reakce, připnutí, formátování (**tučně**, *kurzíva*, `kód`, citace, odkazy, náhled obrázků), hledání.
- **Odkazy a sdílení**: „Kopírovat odkaz na zprávu“ (`#/místnost/zpráva`), vložený odkaz se zobrazí jako čip, „Sdílet do…“ pošle kartu zprávy nebo vlákna do jiného kanálu či vlákna.
- **Označování**: `@člen`, `@všichni`, `@1. tenor`, `@správci`…, `#kanál`; zmínky se zvýrazní.
- **Oznámení**: schránka v aplikaci (zmínky, odpovědi, sledovaná vlákna), nepřečtené odznaky, ztlumení místností, Web Push i při zavřené aplikaci.
- Vzhled podle designových pravidel 10men: Apple a Android na telefonu, Fluent na počítači, světlý i tmavý režim.

## Nasazení (jednorázově, provádí správce projektu)
1. **Pravidla databáze**: uzel `chat` je v `database.rules.chat.json` (generuje `node tools/gen-rules.js`). V repu `dataroom-10men` je už vložený do `database.rules.json`; nasadit `firebase deploy --only database`.
2. **Push funkce**: `functions/chat.js` + `exports.chatPush` v `functions/index.js`, klíče VAPID v `functions/.env` (necommitovat). Nasadit `firebase deploy --only functions:chatPush`.
3. **První spuštění**: správce otevře 10chat a v prázdném seznamu klikne na „Vytvořit základní kanály“.
4. Doména: `sidnexon-bot.github.io` už je v Authentication → Authorized domains. Pro vlastní doménu (např. chat.10men.cz) přidat soubor `CNAME`, DNS záznam a doménu do Authorized domains.

## Datový model (`/chat`)
`users/{uid}` profil (e-mail musí sedět s účtem) · `rooms/{id}` kanály a vlákna (`type`, `cid`, `roles`…) · `messages/{room}/{id}` · `reactions/{room}/{msg}/{emoji}/{uid}` · `pins` · `typing` · `followers`, `follows` · `reads/{uid}/{room}` · `prefs/{uid}` · `inbox/{uid}/{id}` oznámení · `push/{uid}/{id}` odběry Web Push (čte jen server) · `presence`.

## Testy
`tools/rulesim.js` a `tools/rulestest.js` ověřují pravidla databáze simulátorem (zápisy aplikace i útoky); spouštějí se proti zkušební kopii s falešným Firebase.
