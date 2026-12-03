# 10chat: přehled změn

Verze se označují MAJOR.MINOR.PATCH. Číslo je v `version.js`, vydání se označí tagem `vX.Y.Z`.

## 2.19.0 (3. 12. 2026)
Oznámení z 10base mají odznáčky a push.
- **Odznáček na záložce Oznámení, na zvonku, v názvu karty a na ikoně aplikace** teď počítá i nová oznámení z 10base (dřív jen zmínky a odpovědi, takže nová oznámení nebyla vidět). Zpětně složená oznámení se nepočítají.
- Nová oznámení se po otevření záložky označí za přečtená a v seznamu zůstanou zvýrazněná, dokud záložku neopustíte.
- **Push:** nová funkce `chatNoticePush` pošle při každém novém oznámení z 10base push všem členům s oznámeními na zařízení (hosté ne, zpětně složená ne). Klepnutí otevře záložku Oznámení (`#/inbox`). Funkce se nasazuje zvlášť na serveru.

## 2.18.0 (3. 12. 2026)
Do záložky Oznámení chodí i denní připomínky a nedělní přehledy z 10base.
- **Nové druhy oznámení:** Dnes je akce (noty), Akce bez programu, Docházka na akci (5 dní předem), Chybí docházka (den předem, se jmény), Zítra je akce (přehled), Přehled týdne (neděle). Každý má svou ikonu.
- Tyto zprávy posílá denní úloha GitHub Actions v 10base přímo na Discord; upravený `.github/scripts/notify.js` je zapisuje i do `/chat/notices` (zápis nikdy neblokuje Discord). Zmínky `<@id>` se v 10chat nahradí jménem člena, ping role se odstraní.
- Zpětně složeno 6 připomínek a přehledů za 27. 11.–3. 12. (štítek „zpětně“; seznam těch, kdo nevyplnili docházku, se zpětně složit nedá).

## 2.17.0 (3. 12. 2026)
Oznámení z 10base v záložce Oznámení.
- **Co 10base posílá do Discordu, to teď chodí i do 10chat:** nová akce, změna akce, zrušení akce, doplněný program, nové opakující se akce a doprava (kdo bere auto, kdo s kým pojede). Server (`sendNotify`) zprávu ukládá do `/chat/notices`; ping role a `@everyone` se odstraní, text zůstává (tučné, přeškrtnuté, odrážky).
- **Záložka Oznámení** míchá osobní oznámení (zmínky, odpovědi) a oznámení z 10base podle času, s filtrem **Vše / Pro mě / 10base**. Každé má kolečko s ikonou podle druhu, štítek 10base a autora; oznámení se zpětně složenými daty mají štítek „zpětně“ a vedou na zeď akce.
- **Zpětné doplnění:** Discord zprávy se nikde neukládaly, proto skript `backfill-chat-notices.js` složil z dat 10base zprávy o vzniku akcí, opakujících se akcí a doplnění programu (čas z ID akce a položek programu). Změny, zrušení a doprava z minulosti se složit nedají.
- **Pravidla:** `/chat/notices` čtou členové kromě hostů, zapisuje jen server (`tools/gen-rules.js`, `tools/accessrules.js`).
- Test `tools/notices-ui-test.js` (35 kontrol); `tools/schedule-ui-test.js` už nezávisí na denní době.

## 2.16.1 (3. 12. 2026)
Opravy nalezené při diagnostice.
- **Nastavení, Vzhled:** volby Motivu (Podle zařízení / Světlý / Tmavý) ležely pod sebou v pilulce vysoké 100 px; pravidlo `.set-row > div` převracelo do sloupce i přepínač. Teď jsou vedle sebe v jedné liště (36 px). Nová kontrola v `tools/settings-ui-test.js` (64 kontrol).
- **Ikona `icons/icon-192.png`** byla poškozená (oříznutá a zdvojená); používá se jako favicon, ikona v manifestu a ikona push oznámení. Přegenerována z `icon-512.png`.

## 2.16.0 (3. 12. 2026)
Nastavení jako stránka podle 10base, 10space a 10korun; profilová fotka v kolečkách místo iniciál.
- **Nastavení je stránka, ne okno** (`settings.js`, adresa `#/settings` a `#/settings/…`). Rozcestník: karta profilu (fotka, jméno, role a hlas), skupiny s barevnými ikonami a šipkami: Přizpůsobit (Vzhled, Oznámení, Ztlumené místnosti), Správa (Kanály a role, jen správce), Účet (Osobní údaje, Ladění), Další aplikace 10men, O aplikaci (verze, Zkontrolovat) a Odhlásit se. Podstránky mají nadpis a tlačítko Zpět; tlačítko Zpět v prohlížeči vrací z podstránky na rozcestník.
- **Počítač:** kategorie vlevo, obsah vpravo (jako Nastavení ve Windows); seznam kanálů zůstává. **Android:** tonální kolečka s ikonou, hodnota pod názvem, bez dělicích čar. Světlý i tmavý režim.
- **Zkontrolovat verzi** v Nastavení ukáže „Máte nejnovější verzi“ nebo číslo nové verze.
- **Profilová kolečka:** v záhlaví stránek na telefonu a v kartě profilu je fotka z Google účtu (výchozí avatar Google s písmenem se za fotku nepovažuje, jako v 10space); bez fotky zůstanou iniciály. Iniciály jsou teď první písmeno prvního a posledního slova jména (JN, ZV), stejně jako v 10base.
- Test `tools/settings-ui-test.js` (WebKit, 61 kontrol: rozcestník, podstránky, Zpět, počítač, Android, tmavý režim, člen bez práv, fotka a iniciály). Upraveny testy `mobile-head-test` a `access-ui-test` (Nastavení už není okno).

## 2.15.0 (3. 12. 2026)
Úvodní obrazovka (splash) jako v 10base.
- Při spuštění se na pozadí aplikace objeví logo **10chat** (42 px, 700; „10“ v barvě textu, „chat“ v barvě akcentu), plynule naskočí a po načtení odezní. Místo dřívějšího kolečka. Splash vydrží nejméně 0,8 s, aby se animace stihla; vždy se řídí světlým i tmavým režimem a Apple i Android motivem a respektuje omezení pohybu.
- Odezní i při přihlašovací obrazovce a obrazovce „Zatím nejste člen“.
- Test `tools/splash-test.js` (WebKit, 22 kontrol: tři motivy, počítač, přihlášení, minimální doba, snímky).

## 2.14.14 (2. 12. 2026)
Přepočet okna na iPhonu jen po klávesnici a po návratu do aplikace, ne po spuštění.
- **Měření na iPhonu:** po spuštění si iOS zkrácené okno srovná samo (zkráceno 456..1561 ms, bez přepočtu). Po klávesnici se bez přepočtu okno nesrovná a pod polem pro zprávu zůstane mezera. Přepočet tedy po klávesnici potřebujeme, po spuštění ne.
- Přepočet se už nespouští po načtení ani po 0,8 s; zůstává po odchodu z pole pro psaní, při návratu do aplikace a po obnovení stránky z mezipaměti (`pageshow` jen s `persisted`).
- Vypínač přepočtu a měření `zkráceno` zůstávají v Nastavení, Ladění (stav se pamatuje v zařízení).

## 2.14.13 (2. 12. 2026)
Měření, zda přepočet okna na iPhonu vůbec pomáhá.
- Zkouška po 2.14.12: `kick 4`, `vp-short false`. Počet pokusů neříká, jestli okno opravil přepočet, nebo si ho iOS po spuštění srovnal sám.
- **Diagnostika:** nový údaj `zkráceno A..B ms` (kdy po načtení stránky se okno zkrátilo a kdy se spravilo).
- **Nastavení, Ladění, Vypnout přepočet okna (zkouška):** přepočet se vypne, měření zůstane. Porovnáním dvou spuštění se pozná, zda kopnutí pomáhá.
- Opraveno: v 2.14.12 se omylem ztratil nadpis „Další aplikace 10men“ v Nastavení.

## 2.14.12 (2. 12. 2026)
Přepočet okna na iPhonu hned a jedním pokusem; zkouška záhlaví odstraněna.
- Zkouška na iPhonu: při každém spuštění se aplikace dvakrát „kopla“ (`kick 2`): první pokus (jen měřítko) okno neopravil, druhý (spolu s přepnutím `viewport-fit`) ano. Každý pokus teď používá kombinaci, která zabrala, a první se spouští hned po načtení (dál i po 0,8 s, po odchodu z pole a po návratu do aplikace). Pojistka `kicking` brání překrývání pokusů.
- Zkouška záhlaví z 2.14.11 (bez blur, nelepí) rozmazání pod stavovým řádkem nezměnila, byla odstraněna; blur nadpisu a profilu tedy pochází ze systému iOS, ne z blur záhlaví nebo jeho přilepení.

## 2.14.11 (2. 12. 2026)
Zkouška záhlaví: rozmazání pod stavovým řádkem na iPhonu začíná příliš brzo (rozmazaný je i nadpis a profil, takže vrstva leží přes záhlaví).
- **Nastavení, Zkouška záhlaví:** Výchozí, Bez blur (záhlaví bez `backdrop-filter`, plné pozadí), Nelepí (záhlaví `position: static`), Obojí. Slouží k určení, zda efekt vyvolává blur záhlaví, jeho přilepení, nebo systém (iOS 26). Po ověření se funkční režim udělá výchozím a zkouška odstraní.

## 2.14.10 (2. 12. 2026)
Pole pro zprávu v chatu má dole stejné odsazení jako pole komentáře.
- Odsazení pod polem je 8 px plus celá dolní bezpečná oblast (dřív bezpečná oblast minus 12 px, tedy o 20 px méně). Při psaní zůstává 8 px.

## 2.14.9 (2. 12. 2026)
Mezera pod polem pro zprávu na iPhonu: opraveno umístěním chatu.
- Zkouška na iPhonu: s pevným umístěním chatu (`position: fixed`) zůstalo okno po klávesnici zkrácené (kick 4, vp-short true), s absolutním (režim C) ho přepočet z 2.14.8 opravil (kick 2, vp-short false). Absolutní umístění je teď výchozí na telefonu.
- Zkouška rozložení A/B/C z Nastavení odstraněna (včetně `data-lm`); diagnostika zůstává.
- Test `viewport-kick-test.js` kontroluje i umístění chatu (13 kontrol), `feed-ui-test.js` očekává absolutní umístění.

## 2.14.8 (2. 12. 2026)
Zkrácené okno na iPhonu po klávesnici: druhý způsob přepočtu a test.
- Přepočet z 2.14.7 mění jen měřítko. Další pokusy (2. až 4.) navíc krátce přepnou `viewport-fit` (cover, auto, cover), čímž WebKit znovu spočítá i bezpečné oblasti okna. Po každém pokusu se meta viewport vrátí na původní hodnotu.
- Nový test `tools/viewport-kick-test.js` (WebKit, 12 kontrol): rozpoznání zkráceného okna, nejvýš čtyři pokusy, ticho při psaní, nové pokusy po odchodu z pole, klid ve správném okně a v běžném Safari. Skutečný iOS se odtud vyvolat nedá; ověřuje se logika, výsledek na telefonu ukáže řádek `kick` v diagnostice (Nastavení, Ladění).

## 2.14.7 (2. 12. 2026)
Okno chatu na iPhonu se po zavření klávesnice zase zkrátí.
- Zkouška z 2.14.6 ukázala, že režimy B a C dají chatu plnou výšku okna, ale po otevření a zavření klávesnice se okno zase zkrátí o stavový řádek. Jde o chování iOS (okno se přepočítá špatně), ne o rozložení.
- **Oprava:** zjistí-li aplikace v aplikaci na ploše zkrácené okno (`innerHeight` + horní bezpečná oblast = výška obrazovky), krátce změní meta viewport, což přinutí WebKit okno přepočítat, a to nejvýš čtyřikrát za sebou. Spouští se po spuštění, po opuštění pole pro psaní, po návratu do aplikace a po zobrazení stránky. Ve správném okně se nic nemění. Diagnostika ukazuje počet pokusů (`kick`) a režim (`lm`).

## 2.14.6 (2. 12. 2026)
Zkouška rozložení chatu: mezera je jen v chatu, jinde (seznam, Feed) je spodní hrana v pořádku.
- Seznam kanálů a Feed jsou běžná posouvaná stránka (`html`/`body` bez `overflow:hidden`, `.app` statická), chat je pevná vrstva přes celé okno (`position:fixed`, `overflow:hidden`). Právě v chatu hlásil iPhone okno nižší o stavový řádek.
- **Nastavení, Zkouška rozložení chatu (iPhone):** výchozí, A (bez `overflow:hidden`), B (chat jako běžná stránka, stejná konfigurace jako seznam kanálů) a C (absolutní místo fixního umístění). Po volbě se aplikace načte znovu; atribut `data-lm` na `html`. Slouží k určení příčiny; po ověření se z funkčního režimu udělá výchozí a ostatní se odstraní.

## 2.14.5 (2. 12. 2026)
Mezera pod polem pro zprávu v aplikaci na ploše iPhonu: příčina určena.
- **Příčina:** v aplikaci na ploše (iOS) je okno webu o výšku stavového řádku nižší než obrazovka (793 místo 852 px); dolních 59 px je mimo web (nativní oblast, do které se nedá kreslit; zkouška roztažení rozložení na celou obrazovku ukázala, že se ořízne). Pole pro zprávu tedy končí o tolik výš a navíc se počítalo s dolní bezpečnou oblastí (lištou domů), která v okně webu vůbec není.
- **Úprava:** v takovém případě (`syncShortVp()` v `app.js`, třída `vp-short` na `html`) se dolní bezpečná oblast nuluje, takže pole pro zprávu má dole jen 10 px místo 22 px. Zbylých 59 px je mimo dosah webu.
- Zkouška „roztáhnout na celou obrazovku“ z 2.14.4 odstraněna; diagnostika zůstává.

## 2.14.4 (2. 12. 2026)
Zkouška opravy mezery pod polem pro zprávu v aplikaci na ploše iPhonu.
- Diagnostika z iPhonu ukázala, že v aplikaci na ploše hlásí okno výšku 793 px (`innerHeight`, `visualViewport`, `100vh`), kdežto obrazovka má 852 px; rozdíl je horní bezpečná oblast (59 px). Aplikace i pole pro zprávu tak končí o tolik výš než obrazovka, přitom dolní bezpečná oblast (34 px) je hlášena správně.
- **Nastavení, Ladění, Zkusit opravu mezery (iPhone):** volitelný přepínač rozloží aplikaci na plnou výšku obrazovky (`screen.height`), jen v aplikaci na ploše a ne při psaní. Je vypnutý, dokud se neověří; po ověření se z něj udělá výchozí chování.
- Diagnostika navíc ukazuje `100vh`, `lvh`, `svh`, `dvh`, rozměry `html` a `body` a dvě čáry pod 793 px (oranžová, purpurová), podle nichž je vidět, jestli se pod původní okraj dá kreslit.

## 2.14.3 (2. 12. 2026)
Diagnostika rozložení pro hledání mezery pod polem pro zprávu na iPhonu.
- **Nastavení, Ladění, Diagnostika rozložení:** přepínač zobrazí nahoře přehled rozměrů (okno, `visualViewport`, obrazovka, bezpečné oblasti, polohy aplikace, seznamu a pole pro zprávu) a vykreslí barevné čáry: červená okraj aplikace, zelená pole pro zprávu, azurová dolní okraj rozložení. Stav se pamatuje v zařízení; vypíná se stejným přepínačem. Slouží k určení příčiny mezery na iPhonu; po vyřešení se odstraní.

## 2.14.2 (2. 12. 2026)
Zrcadla Instagramu, čitelný popisek, pokus o opravu mezery pod polem pro zprávu na iPhonu.
- **Zrcadlové domény Instagramu** (`kkinstagram.com`, `ddinstagram.com` včetně `d.`/`g.`, `vxinstagram.com`, `instagramez.com`) se rozvinou na video stejně jako `instagram.com`. Rám se vždy skládá z `instagram.com`, odkaz pod videem vede na původní adresu `instagram.com`. Zdvojené domény typu `kkinstagram.com.evil.com` se nepřijmou.
- **Popisek „Otevřít na Instagramu“** pod samotným videem byl u vlastních zpráv skoro neviditelný (světlý text na světlém pozadí); má barvu šedého textu.
- **iPhone:** po opuštění pole pro psaní (zavření klávesnice) se stránka vrátí na začátek, protože iOS někdy nechá rozložení posunuté a pod polem zbude prázdné místo. Pokus bez ověření na zařízení.
- **iPhone, mezera pod polem pro zprávu v chatu:** chat (na Apple telefonu) se nově řídí rozměrem viditelné plochy (`visualViewport`, proměnné `--app-h` a `--app-t`), ne rozměrem rozložení, který je v aplikaci na ploše vyšší. Stejně se už dřív řídila karta komentářů, kde mezera nebyla. Příčina odvozena ze screenshotů, bez ověření na zařízení.
- **Telefon (do 480 px):** pole pro psaní (zpráva, příspěvek, komentář, odpověď) je vždy dvouřádkové: nahoře text přes celou šířku, pod ním tlačítka a vpravo Odeslat. Vedle sebe zůstává jen na větších displejích. Kurzor se už nekreslí pod polem: výška pole se nenastavuje, dokud nemá rozložení (dřív se mohla zapsat jako 0).

## 2.14.1 (2. 12. 2026)
Samotné video bez bubliny a bez záhlaví Instagramu.
- **Zpráva jen s odkazem na video** (nebo dvěma) se v chatu i na zdi zobrazí jako samotné video se zaoblenými rohy: bez bubliny a bez textu odkazu. Pod ním je malý odkaz „Otevřít na Instagramu“ (YouTube, TikToku, Vimeu) na původní zdroj. Zpráva s vlastním textem si bublinu nechává a video je v ní. Funkce `embedOnly()` v `util.js`.
- **Instagram:** přehrávač se ořízne, aby byl vidět jen obraz: záhlaví (54 px) se posune mimo rám a zápatí (lajky, komentář; asi 155 px) se odřízne. Poměr stran rámu se nastaví podle výšky obsahu, kterou služba sama pošle (`MEASURE`). Záhlaví a zápatí jsou součástí přehrávače Instagramu, takže jde o ořez, ne o nastavení; změní-li Instagram jejich výšku, ořez je potřeba doladit.

## 2.14.0 (2. 12. 2026)
Přehrávače odkazů na videa a oprava pole pro zprávu na telefonu.
- **Náhled odkazů na videa:** odkaz na Instagram (příspěvek, reel, tv), YouTube (watch, youtu.be, Shorts), TikTok (adresa s `/video/…`) nebo Vimeo se v chatu i na zdi (příspěvky a komentáře) ukáže jako přehrávač přímo ve zprávě; odkaz zůstává v textu. Nejvýš dva přehrávače na zprávu, načítají se až při zobrazení (`loading="lazy"`).
- **Bezpečnost:** adresa rámu se vždy skládá z ID, které odkaz obsahuje, a z pevně daného serveru služby (`embedsOf()` v `util.js`); podvržené adresy (cizí doména s adresou v parametru, `instagram.com.evil.com`, `http`) přehrávač nevytvoří. Rám je v `sandbox` bez přechodu horní stránky. Výška Instagramu se přizpůsobí obsahu (služba sama pošle výšku) a zůstane-li seznam dole, zůstane dole.
- **Pole pro zprávu na telefonu:** na iPhonu se pole po vykreslení neřadilo správně a zástupný text zůstal oříznutý, mezera pod polem při psaní byla zbytečně velká. Nově o rozložení rozhoduje změřená šířka zástupného textu (tlačítka vedle, vejde-li se, jinak pod ním), tlačítka jsou na telefonu užší (32 px) a při psaní (klávesnice) odpadá mezera pro lištu domů.
- Nepodporováno: krátké a sdílecí odkazy, které je potřeba nejdřív rozvinout (`instagram.com/share/…`, `vm.tiktok.com`, `fb.watch`); obecné náhledy stránek s titulkem a obrázkem by vyžadovaly serverovou funkci.

## 2.13.0 (2. 12. 2026)
Foťák místo zavináče v polích pro psaní.
- **Tlačítko foťáku** (ikona fotoaparátu) je v chatu, na zdi u příspěvku, komentáře i odpovědi na prvním místě skupiny tlačítek místo zavináče. Zmínka se píše dál klávesou @ (návrhy členů a kanálů zůstávají).
- **Telefon a tablet (dotykové ovládání):** otevře se nativní fotoaparát (`<input capture="environment">`, jen obrázky). **Počítač:** okno s živým náhledem z kamery a tlačítkem Vyfotit; fotka se uloží jako `foto-RRRRMMDD-HHMMSS.jpg` a přidá se do příloh. Při odepření přístupu ke kameře se ukáže hláška.
- Tlačítko fotky (galerie) a souboru po foťáku `capture` nemají (`clearCapture()`), takže otevírají výběr fotek a souborů jako dřív. Při úpravě zprávy se foťák neukazuje (nelze přidávat přílohy).
- Nová ikona `camera` v `util.js`, funkce `takePhoto()` a `clearCapture()` v `media.js`.

## 2.12.0 (2. 12. 2026)
Pole pro psaní zprávy v chatu jako na zdi.
- **Rozložení:** zástupný text („Napsat zprávu…“) nebo text vlevo, vedle skupina tlačítek (zmínka, emoji, fotka, soubor, samolepky a GIF) a vpravo Odeslat. Jakmile je text delší než řádek nebo obsahuje nový řádek, tlačítka sjedou o řádek níž (třída `multi` na `.comp`, řídí `autosize()`); na úzkém telefonu je zástupný text na prvním řádku a tlačítka pod ním.
- **Nová tlačítka:** emoji vloží znak na pozici kurzoru, fotka nabízí jen obrázky. Při úpravě zprávy zůstává zmínka a emoji.
- Dřív byla tlačítka rozdělená kolem textu (zmínka a soubor vlevo, samolepky a odeslání vpravo) a zástupný text byl „Aa“.

## 2.11.0 (2. 12. 2026)
Zprávy s obrázky a GIFem bez bubliny, pole „Co je nového?“ bez karty.
- **Chat:** zpráva, která obsahuje jen obrázky nebo jen GIF (bez textu, citace, odkazu a jiných příloh), se zobrazí bez bubliny, jen se zaoblenými rohy (třída `media-only`, stejně jako u samolepek). Obrázek má největší šířku 360 px (nejvýš 72 % obrazovky) a výšku 380 px; více obrázků tvoří mřížku stejné šířky. Zpráva s textem, odpovědí nebo souborem si bublinu nechává.
- **Feed:** pole „Co je nového?“ už není v kartě: samo pole je karta stejné šířky a vzhledu jako příspěvky pod ním. Editor ankety má vlastní kartu nad ním.

## 2.10.0 (2. 12. 2026)
Komentáře a odpovědi ve Feedu: tři úrovně a lišta jako u příspěvků.
- **Třetí úroveň vlákna:** komentář, odpověď a odpověď na odpověď. Odpověď na odpověď se zanoří pod odpověď vlastní větví linie (oblouk od avataru odpovědi); odpověď na třetí úroveň se zařadí vedle ní (rodičem je odpověď druhé úrovně), takže se hlouběji nezanořuje. Oslovení čipem funguje beze změny. Smazání odpovědi smaže i její odpovědi. Starší hlubší větve se vykreslí zploštěně pod odpovědí.
- **Lišta komentáře** má jen Reagovat a Odpovědět: SVG ikony s počtem (smajlík s počtem reakcí, šipka s počtem odpovědí; u třetí úrovně jen ikona). Reagovat otevře výběr emoji (jedna reakce na člena), zvýrazní se, když reagujete. Vpravo je badge s nejčastějšími emoji jako u příspěvku (společná funkce `emoBadge()`); klepnutím se ukáže, kdo reagoval.
- Tlačítko „Líbí se mi“ (palec) u komentářů zmizelo, spolu s ním starý řádek s odkazy a mrtvý kód (`rxButton`, `actionBtns`, styly `fc-meta`, `fc-link`, `fa-btn`).

## 2.9.0 (2. 12. 2026)
Pole pro psaní na zdi a tlačítko Komentáře.
- **Tlačítko Komentáře** v liště pod příspěvkem otevře diskusi, aniž by zaměřilo pole pro psaní (na telefonu tedy nevyskočí klávesnice). Na počítači rozbalí všechny komentáře a doroluje k nim.
- **Jednotné pole pro psaní** u příspěvku („Co je nového?“), komentáře i odpovědi: text (zástupný text) na začátku, vedle skupina tlačítek (zmínka, emoji, fotka, soubor, GIF, u příspěvku anketa) a vpravo Odeslat. Jakmile je text delší než řádek nebo je v něm nový řádek, tlačítka sjedou o řádek níž a drží se tam, dokud pole není prázdné. Když pro zástupný text vedle tlačítek nezbývá místo (úzký telefon), je zástupný text na prvním řádku a tlačítka pod ním. Rozložení řídí `autosize()` a `syncLines()` (třída `multi` na `.comp`).
- Příspěvek má nově i emoji a fotku (dřív jen @, soubor, anketa a GIF). Zástupný text komentáře v kartě na telefonu je kratší („Komentář…“).

## 2.8.0 (2. 12. 2026)
Odpovědi na komentáře ve Feedu ve stylu Facebooku.
- **Linie vlákna:** od avataru komentáře vede svislá čára k odpovědím a každá odpověď (i pole pro novou odpověď) do ní zasahuje zaobleným obloukem. Délku čáry měří `syncLines()` po každém vykreslení (podle rozložení a načtených obrázků).
- **Skládané pole pro odpověď:** nahoře čip s oslovením a pole pro text, pod nimi řada tlačítek: zmínit člena, emoji, fotka, soubor, GIF; vpravo Odeslat. Pole má zaoblený tvar s akcentním rámečkem při psaní.
- **Oslovení automaticky:** odpověď oslovuje autora komentáře čipem (jméno v akcentu), který není součástí textu. Zmínka `<@uid>` se na začátek připojí až při odeslání, takže komu odpovídáte, dostane oznámení. Čip leží na začátku prvního řádku a text se zalamuje pod něj (odsazení jen prvního řádku). Čip jde odebrat křížkem nebo klávesou Backspace v prázdném poli; bez něj se zmínka nepřipojí. U odpovědi sobě se čip neukazuje.
- **Emoji a fotka:** nové tlačítko vloží emoji do textu na pozici kurzoru, tlačítko fotky nabízí jen obrázky. Nová ikona `image` v `util.js`; výběr emoji má volitelný název (`openEmojiPicker(…, title)`).
- Odpovědi i pole pro odpověď jsou v jednom kontejneru a pod odpovědí zůstává „Skrýt odpovědi“.

## 2.7.0 (2. 12. 2026)
Zjednodušený vzhled příspěvků na zdi (Feed), vzor Facebook v tmavém režimu.
- **Jedna lišta pod příspěvkem** místo řádku s počty a řádku s tlačítky: reakce, komentáře a zobrazení jako SVG ikony s počítadlem (smajlík, bublina, oko). Reakce otevře výběr emoji (jedna reakce na člena, beze změny), komentáře otevřou diskusi, oko ukáže, kdo příspěvek viděl. Počty se ukazují i s nulou.
- **Vpravo na liště** se překrývají emoji, které členové zvolili (nejčastější tři); klepnutím se ukáže, kdo jak reagoval.
- **Tlačítko Sdílet** ve Feedu nikdy nebylo; místo něj je oko se zobrazeními.
- **Výraznější oddělení příspěvků:** každý příspěvek (i pole pro nový příspěvek) je samostatná zaoblená karta s mezerou 12 px, nad lištou tenká čára.
- Nová ikona `eye` v `util.js`. Obsahuje i 2.6.2 (větší dotyková plocha, nastavení na počítači jen jednou).

## 2.6.2 (2. 12. 2026)
Dotykové plochy a nastavení na počítači (z auditu).
- **Větší plocha pro klepnutí** u malých prvků: reakce pod zprávou, jméno autora, odkaz na kanál v záhlaví vlákna a fajfky. Vzhled se nemění, klepnout jde i těsně kolem (nejméně 30 px na výšku). Lišta minimalizovaného hovoru je vysoká 36 px místo 20.
- **Počítač:** nastavení už není dvakrát. Ikona nahoře vedle hledání zmizela, zůstává tlačítko s profilem dole v postranním panelu.

## 2.6.1 (2. 12. 2026)
Opravy po auditu aplikace (hovory, ikony).
- **Minimalizovaný hovor:** zelená tečka v černém pruhu byla roztažená do elipsy, je zase kulatá.
- **Chat v hovoru** už neukazuje prázdné řádky se jménem a časem; systémové záznamy o hovoru (zahájen, připojil se, odpojil se) se v panelu nezobrazují, v kanálu zůstávají jako červené řádky.
- **Feed:** ztlumení oznámení z akce má ikonu amplionu (přeškrtnutého, když je ztlumeno), takže se nepletou se zvonkem Oznámení vedle.
- **Feed:** odpověď na komentář má ikonu šipky místo bubliny (ta zůstává u Komentovat).

## 2.6.0 (2. 12. 2026)
Hlavička stránek na telefonu jako v ostatních aplikacích 10men (10base, 10space).
- **Nadpis stránky a pod ním název aplikace** (10chat s „chat“ v barvě aplikace) na všech čtyřech stránkách: Kanály, Feed, Oznámení, Členové. Dřív měly Kanály jen velké logo 10chat. Rozměry z 10base: nadpis 22 px (Apple tučně, Android obyčejně), podtitul 13 px.
- **Tlačítko profilu vpravo nahoře** (kruh 40 px s iniciálami v akcentu). Otevře nabídku se jménem, e-mailem a rolí a s položkami **Nastavení** a **Odhlásit se**.
- **Nastavení zmizelo ze spodní lišty** (zůstaly čtyři záložky jako v 10base). Hledání kanálů zůstává vedle profilu na stránce Kanály.
- Počítač a tablet beze změny (logo, ikony a tlačítko se jménem v postranním panelu).

## 2.5.0 (2. 12. 2026)
Naplánování hovoru a propsání do 10base.
- **Naplánovat hovor…** v nabídce místnosti (každý člen s právem psát). Formulář: název (předvyplněný, jde upravit), den, od, do a pro správce a vlastníka přepínač **Propsat jako akci do 10base**.
- **Plán v kanálu:** uloží se do `/chat/plan/{místnost}/{id}`. V kanálu je zpráva o hovoru s odkazem a pruh „Naplánovaný hovor“ s tlačítkem Připojit se, od 24 hodin před začátkem do konce hovoru (při běžícím hovoru má přednost pruh Probíhá hovor). Autor nebo správce může plán bez propsání z pruhu zrušit.
- **Propsání do 10base** (jen správce a vlastník, stejně jako zakládání akcí tam): server založí akci typu Schůzka s odkazem na hovor v poli „Odkaz na online call“, takže 10base ukáže u akce tlačítko **Připojit se** a odkaz nikde nevidí holý. K akci vznikne docházka všem členům kromě hostů a záznam ve frontě Google Kalendáře. K takové akci se nezakládá projekt ani složka na Drivu. Název, čas i zrušení se pak upravují v 10base a pruh v kanálu je následuje (zrušená nebo smazaná akce pruh schová). Na Discord se z 10chat nic neposílá; v 10base je u takové akce oznámení na Discord ve výchozím stavu vypnuté (10base 5.5.2).
- **Úprava, přesun a zrušení** přes „…“ v pruhu (autor plánu, u propsaného plánu správce). Plán propsaný do 10base se mění i tam: název, den a čas akce i fronta kalendáře; zrušení smaže akci jako v 10base (docházka, program, položky grilovačky, událost v kalendáři). V kanálu se o změně a zrušení objeví zpráva.
- **Změny z 10base** (úprava, přesun, zrušení nebo smazání akce) se v kanálu projeví hned: pruh i formulář úpravy berou název a čas z akce a smazaná akce plán odstraní (spouštěč `chatPlanCleanup`).
- **Odkaz** `…/10chat/#/call/{místnost}` otevře kanál a okno pro vstup do hovoru (přihlášený člen s právem psát; ostatní dostanou hlášku o přístupu).
- Pravidla databáze: uzel `plan` (čte člen s přístupem, zapisuje jen server). Server: funkce `chatCallSchedule` (action create, update, delete; nejvýše 5 pokusů za minutu), spouštěč `chatPlanCleanup`; `onAkceCreated` přeskočí akce se značkou `chat_rid`. Nasazuje se nejdřív pravidla a server, pak klient.

## 2.4.0 (2. 12. 2026)
Záznamy o hovoru v konverzaci.
- Uprostřed kanálu nebo vlákna se objevují nenápadné červené řádky malým písmem, podobně jako oddělovač dnů: „Hovor zahájen 14:05“, „Jan se připojil/a k hovoru 14:05“, „Jan se odpojil/a 14:31“, „Hovor ukončen 14:31“.
- Zapisuje je klient člověka, kterého se událost týká: připojení a odpojení každý za sebe, „Hovor ukončen“ ten, kdo odchází jako poslední. Záznamy nejsou zprávy: nemění poslední zprávu a počty v seznamu, nevyvolají nepřečtené ani oznámení, nemají fajfky, nedají se citovat, upravit ani reagovat na ně.
- Odchod se zapíše i při zavření karty. Při pádu aplikace nebo ztrátě signálu řádek o odpojení chybí (kdo v hovoru je, ukazuje pruh v místnosti).
Pravidla databáze: zprávy smějí mít pole `sys` (start, end, join, leave). Nasazuje se nejdřív pravidla, potom klient.

## 2.3.0 (2. 12. 2026)
Interakce v hovoru.
- **Zvednutí ruky:** tlačítko v ovládání, na dlaždici žlutá ikona ruky, ostatním se ukáže upozornění „… zvedá ruku“ a ozve se tón. Stav se přenáší jako atribut účastníka, takže ho vidí i ten, kdo se připojí později.
- **Reakce:** palec, srdce, oslava a úsměv (ikony v designu aplikace). Vyplynou z dlaždice odesílatele; posílají se datovým kanálem LiveKit a nikam se neukládají.
- **Chat v hovoru:** boční panel (na telefonu spodní list) s kanálem nebo vláknem, ze kterého se volá. Zprávy se píšou přímo do něj a zůstanou tam i po hovoru. Nové zprávy při zavřeném panelu ukáže odznak na tlačítku.
- **Seznam účastníků:** panel se jmény, stavem mikrofonu a kamery; kdo zvedá ruku, je nahoře.
- **Připnutí dlaždice:** klepnutím na dlaždici se zvětší a ostatní se přesunou do pruhu; dalším klepnutím se vrátí mřížka.
- Klávesa Esc zavře nabídku reakcí nebo panel.
Server: token hovoru nově povoluje účastníkovi měnit vlastní atributy (`canUpdateOwnMetadata`), bez toho ruka nefunguje. Nejdřív se tedy nasazuje funkce `chatCallToken`, pak klient.

## 2.2.1 (2. 12. 2026)
Zvuky hovorů.
- **Vyzvánění u příjemce:** když se v místnosti, kterou nemáte ztlumenou, zahájí hovor, a aplikace je otevřená, ozve se vyzvánění (nejdéle 40 s; skončí připojením, ukončením hovoru nebo tím, že hovor někdo zavěsí). Na telefonech se k tomu rozvibruje zařízení.
- **Vyzvánění u volajícího:** dokud je ve hovoru sám, slyší tón vyzvánění (nejdéle 60 s), jakmile se připojí další člen, utichne.
- **Příchod a odchod účastníka** doprovází krátký tón.
- Zvuky jsou syntetizované, bez souborů. Prohlížeč smí hrát zvuk až po prvním klepnutí nebo stisku klávesy v aplikaci; do té doby je ticho. Při zavřené aplikaci upozorní jen push oznámení, jehož zvuk určuje systém.

## 2.2.0 (1. 12. 2026)
Konferenční hovory (až 11 členů) přes LiveKit Cloud.
- **Hovor v kanálu nebo vlákně.** Tlačítko se sluchátkem v záhlaví místnosti. Před vstupem se vybere mikrofon a kamera (s náhledem). Kdo hovor zahájí, ostatním členům s právem psát do místnosti přijde oznámení („zahájil/a hovor“, push i v aplikaci); oznámení platí, jen dokud hovor běží.
- **Okno hovoru:** dlaždice účastníků (vlastní první, aktivní řečník s rámečkem, ikona ztlumeného mikrofonu, avatar při vypnuté kameře), mikrofon, kamera, přepnutí přední/zadní kamery (telefon), zavěšení. Mřížka se přizpůsobí počtu lidí i orientaci (11 se vejde na telefonu i počítači). Hovor jde zmenšit na lištu nahoře a vrátit se do chatu. Obnovování spojení, odblokování zvuku, displej zůstane svítit.
- **Pravidla:** hovor jen pro členy (ne hosty) s právem psát do místnosti, nejvýše 11 lidí. Stejný člen na druhém zařízení hovor převezme. V místnosti i v seznamu kanálů je vidět, že hovor běží a kolik lidí v něm je, s tlačítkem Připojit se.
- **Server:** funkce `chatCallToken` ověří člena a přístup do místnosti a vystaví krátkodobý token LiveKit (zvuk a obraz server 10men nevidí). Data: `/chat/calls/{rid}/p/{uid}` (kdo je v hovoru), oznámení typu `call`.
- Bez klíčů LiveKit v `functions/.env` je hovor vypnutý a tlačítko se nezobrazí.
Pravidla databáze: `calls`, typ oznámení `call`. Nasazení: pravidla, funkce `chatCallToken` a `chatPush`, pak klient. Zapnutí hovorů: viz README (účet LiveKit Cloud, tři hodnoty do `functions/.env`).

## 2.1.1 (1. 12. 2026)
Feed: jedna reakce na příspěvek.
- Člen má na jeden příspěvek (komentář) jednu reakci: nová emoji nahradí předchozí, stejná ji zruší. Dřív se reakce nabalovaly.
- Ve Feedu se místo „lajků“ píše „reakce“ (0 reakcí, 1 reakce, 5 reakcí).
Beze změny dat a pravidel, nasazuje se jen klient.

## 2.1.0 (1. 12. 2026)
Zjednodušení chatu a Feedu.
- **Pole pro zprávu** má místo „Napsat do #kanál“ jen „Aa“ (název místnosti zůstává ve čtečkách jako popisek pole).
- **Fajfky** jsou jen u poslední vlastní zprávy v konverzaci; starší zprávy je nemají (pokračující konverzace dokazuje, že odešly). Informace o doručení starší zprávy jde otevřít swipem nebo na počítači nabídkou zprávy.
- **Swipe doleva** (telefon) ukáže čas a po puštění (přetažení aspoň o 64 px) rovnou otevře Informace o zprávě, jako ve WhatsAppu. Odkrytá lišta s tlačítkem Info je pryč.
- **Feed**: pod příspěvkem jsou jen Reagovat a Komentovat (telefon i počítač); „Líbí se mi“ je mezi reakcemi (👍). U komentářů beze změny.
Beze změny dat a pravidel, nasazuje se jen klient.

## 2.0.1 (1. 12. 2026)
Oznámení a reakce: opravy po kontrole aplikace.
- **Reakce na zprávu** jsou menší (výška 20 px, menší emoji i číslo) a visí převážně pod bublinou, takže nezakrývají text jednoslovných zpráv („Ok“, „Super“).
- **Push po zařízeních.** Přepínač „Oznámení na tomto zařízení“ nově platí opravdu jen pro dané zařízení; vypnutí na telefonu už nevypne oznámení na počítači. Server posílá na všechna zařízení s odběrem (`/chat/push`), příznak `prefs.push` už nekontroluje.
- **Úprava zprávy**: kdo je zmíněn až při úpravě, dostane oznámení (kdo už zmíněn byl, podruhé ne).
- **Feed**: zeď akce jde ztlumit zvonkem v záhlaví (klíč `muted/f_{akce}`, platí i na serveru) a ztlumené zdi jsou v Nastavení mezi ztlumenými místnostmi. Místní oznámení z Feedu otevře správný příspěvek.
- Oznámení nemá zvuk ani se neukáže, když právě čtete danou místnost (kromě Safari, které oznámení vyžaduje vždy; tam zmizí za chvíli samo). Je-li na zařízení zapnutý push, místní oznámení se nezdvojuje.
- Místní oznámení má stejný text jako push („vás zmínil/a: …“).
- Řádek nad odpovědí: „Odpověděl(a) vám“ nebo „Odpověď pro Jméno“ (bez opakování jména autora). V oznámení se „# Kanál“ nezalamuje, přepínač vzhledu „Podle zařízení“ je na jednom řádku. Odstraněna zastaralá hláška o push na serveru.
Vyžaduje nasazení funkce `chatPush` (kontrola ztlumení po zařízeních); starý klient s novým serverem funguje, jen starý přepínač nevypne push ostatních zařízení.

## 2.0.0 (1. 12. 2026)
Kanály a vlákna: přístup, role, mazání, Messenger a potvrzení o doručení.
- **Přístup do kanálů a vláken.** Při zakládání i úpravě se nastaví, kdo místnost nevidí, kdo ji jen čte a kdo v ní píše: podle rolí (vestavěné Umělecký vedoucí, Člen, Host i vlastní) a výjimkami pro osoby (včetně „Nevidí“). Správce a vlastník mají přístup vždy. Vlákno může mít vlastní přístup (jinak platí kanálu), nastavuje se při zakládání i později v nabídce ··· (Přístup k vláknu). V místnosti jen ke čtení je místo pole zpráv upozornění. Nevidí-li člen vlákno, nezobrazí se mu ani v postranním panelu.
- **Správa rolí** (Nastavení, Správa, jen správce): vytvoření vlastní role s názvem, barvou a členy, úprava a smazání. Změna členů role se promítne do všech kanálů a vláken, které roli používají.
- **Mazání.** Kanál i vlákno jde nově smazat (nabídka ···, Smazat; kanál se všemi vlákny, zprávy, reakce, připnutí a soubory zmizí), vedle archivace.
- **Vzhled jako Messenger.** Vlastní zprávy jsou v barevných bublinách vpravo, cizí v šedých vlevo, souvislé zprávy jednoho autora se spojují do skupiny a avatar je jen u poslední zprávy skupiny. V bublině je jen samotná zpráva: jméno autora je nad ní, u odpovědi je nad bublinou řádek „Jméno odpověděl(a) Jménu“ a bledá bublina s citací původní zprávy, reakce sedí na rohu bubliny, připnutí a „upraveno“ jsou pod ní. Oddělovač dne je jen centrovaný popisek.
- **Dvě fajfky** jsou pod poslední bublinou vlastní skupiny zpráv: jedna odesláno, dvě šedé doručeno všem příjemcům, dvě modré zobrazeno všem. Příjemci jsou členové s přístupem do místnosti, kteří chat už otevřeli.
- **Swipe doleva** (telefon) odkryje u zprávy čas a tlačítko Info; Info (na počítači nabídka zprávy „Informace o zprávě“ nebo klepnutí na fajfky) ukáže, kdy byla odeslána, kdo ji dostal a kdo ji viděl a kdy.
- Feed zůstává beze změny: píšou v něm všichni členové (host jen čte) a vidí ho všichni.
Pravidla databáze: `roles`, `roleUsers`, přístup v `rooms` (`roles` s hodnotami true / 'r' / 'w', `acc`, `uacc`, `croles`, `own`), hromadné mazání místnosti, `receipts` a `delivered`. Vyžaduje nasazení pravidel před nahráním klienta. Známé omezení: název a poslední zpráva (náhled) místnosti zůstávají čitelné pro všechny členy v databázi (aplikace je skrývá); obsah zpráv je chráněn.

## 1.8.1 (1. 12. 2026)
Feed: řádek s počty pod příspěvkem je vidět vždy, i s nulami (na telefonu chyběl počet zobrazení, dokud příspěvek nikdo neviděl). Vlevo „N lajků“ (klepnutí otevře seznam, kdo reagoval, s emoji), vpravo „N komentářů“ a „N zobrazení“. Beze změny dat a pravidel, nasazuje se jen klient.

## 1.8.0 (1. 12. 2026)
Feed: zobrazení a seznamy uživatelů. Pod příspěvkem je řádek s počty: vlevo souhrn reakcí (emoji a počet lidí), vpravo „N komentářů“ a „N zobrazení“. Zobrazení se počítá, když člen příspěvek měl zhruba z poloviny na obrazovce asi vteřinu (u dlouhých příspěvků aspoň půl obrazovky); vlastní příspěvek se nepočítá a každý člen se započítá jednou. Klepnutí na počet reakcí otevře okno se seznamem lidí (profilovka, jméno a vpravo emoji, kterým reagovali) a záložkami Vše a podle emoji, jako na Facebooku. Klepnutí na počet zobrazení otevře seznam lidí, kteří příspěvek viděli (profilovka a jméno). U komentářů je pod nimi souhrn reakcí, který otevře stejný seznam. Ikony Líbí se mi, Komentovat a Reagovat už na počítači nemají čísla, ta jsou v řádku s počty.
Pravidla databáze: nový uzel `/chat/feed/views/{akce}/{příspěvek}/{uid}` (čas prvního zobrazení; zapisuje si ho člen jen za sebe, jednou, bez možnosti přepsat; čtou členové; smazáním příspěvku zmizí). Vyžaduje nasazení pravidel před nahráním klienta.

## 1.7.0 (1. 12. 2026)
Feed na telefonu jako na Facebooku: příspěvek a pod ním řádek s počty (souhrn reakcí vlevo, „N komentářů“ vpravo) a tlačítka Líbí se mi, Komentovat, Reagovat; potom další příspěvek. Vlákna komentářů už nejsou pod příspěvky. Po klepnutí na „N komentářů“ nebo Komentovat vyjede zespoda karta až skoro nahoru, kde jsou vlákna (odpovědi, reakce, nabídky, rozbalování) a nahoře i dole zavřít křížkem nebo klepnutím mimo; dole je pole pro nový komentář, které se drží nad klávesnicí. Odkaz z oznámení na komentář otevře rovnou kartu. Počítač zůstává beze změny (komentáře pod příspěvkem). Beze změny dat a pravidel, nasazuje se jen klient.

## 1.6.1 (1. 12. 2026)
Feed: komentáře a odpovědi mají stejný formát jako příspěvky. Řádek 1: tučné jméno, čas od zveřejnění a nabídka ···. Řádek 2: obsah. Řádek 3: tlačítka (Líbí se mi s počtem, Odpovědět, další reakce a štítky ostatních reakcí). Vlákno má dvě úrovně: příspěvek, komentář a pod ním odpovědi, mezi které patří i odpovědi na odpovědi (řadí se chronologicky vedle sebe, komu se odpovídá, ukazuje zmínka v textu). Avatar komentáře leží pod jménem autora příspěvku a avatar odpovědi pod jménem autora komentáře (na počítači navíc 32 px). Starší hlubší větve se zobrazí zploštěně. Beze změny dat a pravidel, nasazuje se jen klient.

## 1.6.0 (1. 12. 2026)
Feed: propracovanější anketa. Při vytváření se nahoře zadá název ankety, pod ním se vybere typ (jedna možnost, nebo více možností) a dole se přidávají možnosti (2 až 6) a datum uzávěrky; text příspěvku je u ankety nepovinný. V anketě s jednou volbou se hlasuje kolečkem, v anketě s více volbami zaškrtávacími políčky (hlas jde přidat, odebrat i změnit do uzávěrky); procenta u více voleb jsou podíl hlasujících. Autor může anketu po zveřejnění upravit (nabídka ··· u příspěvku, Upravit anketu): název, text možností, přidat či odebrat možnosti a posunout uzávěrku, včetně znovuotevření uzavřené ankety; typ jde změnit jen dokud nikdo nehlasoval. Hlasy pro odebranou možnost se přestanou počítat (před odebráním možnosti s hlasy aplikace varuje). Upravená anketa nese značku „upraveno“.
Pravidla databáze: `poll` má volitelný `title` a `multi`, možnosti `o0` až `o5` (aspoň dvě), autor smí upravovat anketu včetně uzávěrky, hlas je řetězec (jedna volba) nebo objekt `{ id: true }` (více voleb). Hlasy z verze 1.5.0 (řetězec) zůstávají platné. Vyžaduje nasazení pravidel před nahráním klienta.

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
