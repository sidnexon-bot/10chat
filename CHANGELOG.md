# 10chat: přehled změn

Verze se označují MAJOR.MINOR.PATCH. Číslo je v `version.js`, vydání se označí tagem `vX.Y.Z`.

## 1.2.0 (30. 11. 2026)
Přílohy, GIFy a samolepky. Do zprávy jde přiložit až 6 souborů (obrázky, PDF, dokumenty Office, text, zvuk, video, ZIP; do 8 MB), a to tlačítkem sponky, přetažením do okna nebo vložením (Ctrl/⌘+V). Velké fotky se před nahráním zmenší. Obrázky se zobrazí v bublině a otevřou se v náhledu, zvuk a video mají přehrávač, ostatní soubory jsou karta ke stažení. Tlačítko vedle odeslání otevře výběr: samolepky (vestavěné velké emoji a sdílená knihovna vlastních obrázků, které přidá kdokoli z členů) a GIFy z Giphy. Samolepka a GIF se posílají jednou zprávou; samolepka je bez bubliny. Citace, poslední zpráva v kanálu a oznámení u zpráv bez textu ukazují popis (Obrázek, GIF, Samolepka). Nové: `media.js`, funkce `chatUpload`, `chatGifs` a úklid souborů po smazání zprávy (`functions/chatFiles.js`), pravidla `att`, `gif`, `st` a `/chat/stickers`. Vyžaduje nasazení pravidel a funkcí před nahráním klienta.

## 1.1.0 (29. 11. 2026)
Zprávy jako bubliny (styl Teams a WhatsApp): cizí vlevo s avatarem a jménem, moje vpravo v barvě aplikace, čas uvnitř bubliny. Odpověď je citace přímo v bublině (jméno autora, výňatek, barevný proužek); klepnutím se přejde na původní zprávu. Stejná citace je v pruhu nad psacím polem.

## 1.0.0 (29. 11. 2026)
První vydání. Kanály s přístupem podle role, vlákna (samostatná i ze zprávy), odpovědi s citací, reakce, zmínky (@člen, @skupina, #kanál), sdílení zprávy nebo vlákna do jiného místa, odkazy na konkrétní zprávu, připnuté zprávy, hledání, indikátor psaní, online stav, oznámení v aplikaci a Web Push.
