# 10chat: přehled změn

Verze se označují MAJOR.MINOR.PATCH. Číslo je v `version.js`, vydání se označí tagem `vX.Y.Z`.

## 1.5.0 (1. 12. 2026)
Feed: minimalistický vzhled jako na Facebooku a Instagramu. Příspěvek je plochý blok: avatar, tučné jméno, vedle něj čas („Jméno · před 5 m“), pod tím text a řádek ikon (Líbí se mi, komentáře, další reakce, vedle nich počty). Komentáře už nejsou v bublinách, ale jeden řádek „Jméno text“ s drobným řádkem Líbí se mi, Odpovědět, čas. Pole pro příspěvek je bez výplně, jen s čárou. Odznak správce a umělecké vedoucí se ve Feedu nezobrazuje.
Feed: anketa. Tlačítko s grafem v poli příspěvku otevře editor: otázka je text příspěvku, přidá se 2 až 6 možností a datum uzávěrky (výchozí za 3 dny, nejdéle rok). Do uzávěrky může každý člen hlasovat, hlas změnit nebo zrušit klepnutím na vybranou možnost; výsledky v procentech vidí všichni hned, po najetí myší jména hlasujících. Po uzávěrce se anketa sama uzavře (po půlnoci zvoleného dne), nejde hlasovat a vítězná možnost je zvýrazněná. Uzávěrku ani možnost ankety nejde dodatečně změnit a smazáním příspěvku zmizí i hlasy.
Pravidla databáze: nový uzel `/chat/feed/votes/{akce}/{příspěvek}/{uid}` (hlas jen do uzávěrky, jen pro existující možnost), validace ankety v příspěvku. Vyžaduje nasazení pravidel před nahráním klienta.

## 1.4.0 (1. 12. 2026)
Feed ve stylu Facebooku: příspěvky už nejsou karty, jsou to ploché bloky oddělené čárou. Nahoře avatar, tučné jméno a pod ním čas (právě teď, před X m, h, d, od týdne datum; celé datum a čas po najetí myší), pod tím obsah, počty reakcí a komentářů a řádek Líbí se mi, reakce, Komentovat. Komentáře jsou v bublinách s řádkem Líbí se mi, Reagovat, Odpovědět, čas. Vlákna odpovědí se větví na tři úrovně (komentář, odpověď, odpověď na odpověď) a rozbalují se nabídkou „Zobrazit N odpovědí“ u každého komentáře, s čárou větve pod avatarem a odkazem „Skrýt odpovědi“. Odpověď na třetí úroveň se řadí vedle ní. Smazání komentáře smaže celé vlákno pod ním.
Pravidla databáze: povolena třetí úroveň odpovědí (`parent` může být i odpověď, čtvrtá úroveň ne) a vlákno pod komentářem smaže i autor původního komentáře. Vyžaduje nasazení pravidel před nahráním klienta.

## 1.3.2 (1. 12. 2026)
Telefon: přirozený posun stránky. Seznam kanálů, Oznámení, Členové, seznam akcí a zeď Feedu se posouvají celým dokumentem (gumové okraje, klepnutí na stavový řádek vrátí nahoru, Safari schová lištu), záhlaví zdi zůstává nahoře. Rámeček s vnitřním posunem zůstává jen v konverzaci (seznam zpráv se drží dole a nad klávesnicí). Menší odsazení pod polem zprávy na iPhonu (bylo 12 px + celá spodní zóna, teď o 12 px méně).

## 1.3.1 (1. 12. 2026)
Vzhled a ovládání na telefonu: zakázané přibližování dvojklepem i štípnutím (iOS), pole komentáře má 16 px, takže stránku při psaní nepřiblíží. Feed: odstraněn zdvojený text nad polem příspěvku, kratší popisek komentáře (už se neořezává), „Reagovat“ pod komentářem je na telefonu ikona, takže řádek akcí se vejde do jednoho řádku, karty příspěvků jsou na telefonu bez okraje podle designových pravidel.
Spodní lišta na iPhonu je stejná jako v 10base a 10space: Liquid Glass (rozostřený základ, okraj čočky, odlesk), vybraná záložka je kapka skla, která se přesouvá a jde ji chytit a přetáhnout prstem, při posunu dolů se lišta zmenší (bez popisků) a nahoře se vrátí. Má pevnou výšku 64 px a šířku nejvýš 420 px; v aplikaci přidané na plochu je soustředná s rohem displeje (odsazení R − 32 px, na iPhonu 15 23 px), takže zmizelo velké odsazení pod lištou. Nový soubor `glass.js`. Android beze změny.

## 1.3.0 (1. 12. 2026)
Feed: nová záložka (v postranním panelu i ve spodní liště telefonu) se zdí ke každé akci z databáze, kromě zkoušek a šablon opakovaných akcí (stejná logika jako výpis projektů v 10space). Seznam akcí je rozdělený na nadcházející, bez termínu a proběhlé či zrušené, jde v něm hledat a nepřečtené akce jsou označené. Na zdi akce se píší příspěvky (text, zmínky `@člen`, až 6 příloh, GIF); pod každým je diskuse jako na Facebooku: komentáře, odpovědi na komentáře, reakce (Líbí se mi i další emoji) na příspěvky i komentáře, úprava a mazání vlastních (správce maže cizí). Zmínka, odpověď na komentář a komentář pod vaším příspěvkem přijdou do oznámení (i jako push) a odkaz z oznámení otevře přímo příslušný komentář; odkaz na příspěvek jde zkopírovat (`#/feed/akce/příspěvek`). Nové: `feed.js`, pravidla `/chat/feed/*`, příloha přes `chatUpload?kind=feed&aid=…`, úklid souborů po smazání příspěvku nebo komentáře (`chatCleanupFeedPost`, `chatCleanupFeedComment`), push pro komentáře.
Oprava: smazání zprávy v kanálu se v databázi odmítlo (aplikace v jedné dávce maže i reakce a připnutí zprávy a pravidla to nepovolovala, uživatel viděl „Zprávu se nepodařilo smazat“). Pravidla teď dovolí autorovi zprávy nebo správci smazat reakce a připnutí společně se zprávou.
Vyžaduje nasazení pravidel a funkcí před nahráním klienta.

## 1.2.0 (30. 11. 2026)
Přílohy, GIFy a samolepky. Do zprávy jde přiložit až 6 souborů (obrázky, PDF, dokumenty Office, text, zvuk, video, ZIP; do 8 MB), a to tlačítkem sponky, přetažením do okna nebo vložením (Ctrl/⌘+V). Velké fotky se před nahráním zmenší. Obrázky se zobrazí v bublině a otevřou se v náhledu, zvuk a video mají přehrávač, ostatní soubory jsou karta ke stažení. Tlačítko vedle odeslání otevře výběr: samolepky (vestavěné velké emoji a sdílená knihovna vlastních obrázků, které přidá kdokoli z členů) a GIFy z Giphy. Samolepka a GIF se posílají jednou zprávou; samolepka je bez bubliny. Citace, poslední zpráva v kanálu a oznámení u zpráv bez textu ukazují popis (Obrázek, GIF, Samolepka). Nové: `media.js`, funkce `chatUpload`, `chatGifs` a úklid souborů po smazání zprávy (`functions/chatFiles.js`), pravidla `att`, `gif`, `st` a `/chat/stickers`. Vyžaduje nasazení pravidel a funkcí před nahráním klienta.

## 1.1.0 (29. 11. 2026)
Zprávy jako bubliny (styl Teams a WhatsApp): cizí vlevo s avatarem a jménem, moje vpravo v barvě aplikace, čas uvnitř bubliny. Odpověď je citace přímo v bublině (jméno autora, výňatek, barevný proužek); klepnutím se přejde na původní zprávu. Stejná citace je v pruhu nad psacím polem.

## 1.0.0 (29. 11. 2026)
První vydání. Kanály s přístupem podle role, vlákna (samostatná i ze zprávy), odpovědi s citací, reakce, zmínky (@člen, @skupina, #kanál), sdílení zprávy nebo vlákna do jiného místa, odkazy na konkrétní zprávu, připnuté zprávy, hledání, indikátor psaní, online stav, oznámení v aplikaci a Web Push.
