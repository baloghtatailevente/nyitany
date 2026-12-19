# Nyitány

Bálok és rendezvények jelentkezői, befizetései, ülésrendje és beléptetése egy helyen.

- **Jelentkezések és befizetések**: foglalás, részletfizetés, „Befizette” gomb, lemondás és visszaállítás.
- **Egyedi űrlap** eseményenként: te döntöd el, mit kérsz be (menü, allergia, osztály stb.).
- **Nyilvános jelentkezési oldal**: a vendégek maguk jelentkeznek egy linken, és azonnal visszaigazolást kapnak.
- **Foglalás egy név alatt**: a foglaló csak a saját adatait adja meg, és jegytípusonként azt, hány főre foglal. A kísérők automatikusan nevet kapnak („Kovács Anna +1”), de mindenki saját helyet és belépőt kap az ülésrendben és a beléptetésnél.
- **Ülésrend** két nézetben (grafikus és lista), ugyanazokkal az adatokkal. Csoportot is egyben ültethetsz.
- **QR-kódos belépő**: minden vendégnek saját kódja van; a foglaló e-mailben megkapja a társaság összes belépőjét. A bejáratnál a Beléptetés fülre lépve magától elindul az élő kamerakép, és a QR-kódot a keretbe tartva azonnal beléptet; fotóval vagy kézi beírással is megy.
- **Beléptetés hálózat nélkül is**: a vendéglista a telefonra kerül, és ha elmegy a net, a beléptetés ugyanúgy megy tovább; a kapcsolat visszatértekor magától szinkronizál.
- **Támogatói jegy**: eseményenként egy pipával bekapcsolható, saját névvel és árral. Csak a fizetendő összeget növeli: nem jár vele hely, belépő, és nem számít a létszámba.
- **Jegytípusonkénti keret**: beállíthatod, hány darab adható el egy-egy jegyből (például 20 diákjegy).
- **Tömeges műveletek**: a jelentkezéseket kijelölve egyszerre mondhatod le, állíthatod vissza, vagy küldheted ki nekik a bál előtti levelet.
- **Rajzolható terem**: az ülésrend grafikus nézetében a *Terem szerkesztése* gombbal téglalapot, ellipszist, vonalat, nyilat, szabadkézi vonalat és feliratot rajzolhatsz (színpad, bár, ruhatár, útvonalak). Az elemek mozgathatók, átméretezhetők, forgathatók és színezhetők; van visszavonás, rácshoz igazítás, és minden magától mentődik.
- **Automatikus ülésrend**: egy gombbal leülteti azokat, akiknek még nincs helyük, a foglalásokat lehetőleg egy asztalnál tartva.
- **Nyomtatható ülésrend**: asztalonkénti névsor pipálható oszloppal, és kitehető asztalkártyák.
- **E-mail**: automatikus visszaigazolás, és bál előtti levél mindenkinek a saját nevével, asztalával és QR-kódjával. Minden vendégnek menő levél (visszaigazolás, bál előtti levél, várólista, szavazólap) szövege eseményenként átírható a Beállítások *E-mail sablonok* fülén, beszúrható mezőkkel (pl. {név}, {asztal}) és élő előnézettel; az *Alapszöveg visszaállítása* gomb visszahozza a gyári szöveget.
- **Excel export** mindenről, az ülésrend külön is exportálható.
- **Kivetítő és üdvözlő tévé**: a bejárati tévén vagy kivetítőn egy linkkel, bejelentkezés nélkül. Négy nézete van: az épp belépő vendég neve és asztala a terem rajzán; egész este futó üdvözlőkép óra és váltakozó üzenetek mellett, ahol belépéskor az üdvözlés helyére áttűnik az érkező neve és asztala; a szavazás állása élőben; és a szelfi-automata képei egymagukban.
- **Tombola**: a felajánlott tombolatárgyak listája: mi az, ki hozta, és egy megjegyzés. Minden tárgy sorszámot kap, ami törléskor sem tolódik el. Sorsolás nincs, csak nyilvántartás. A felajánlók neve anonimizáláskor törlődik, a tárgyak megmaradnak.
- **Szelfi-automata**: egy kamerás laptopból vagy tabletből egyetlen linkkel fotóautomata lesz. Minden beállítása és a kép terve (szövegek, matricák, logó, háttér) az adminban van. A képek az esemény fájltárának *Szelfik* mappájába kerülnek, a vendég pedig a képernyőn lévő QR-kóddal vagy e-mailben viszi el a sajátját. Amit a vendég enged, az az üdvözlő tévén is megjelenik.
- **Szavazás**: kiírod a kérdést, és egy gombbal e-mailben kiküldöd a már bent lévő vendégeknek (vagy mindenkinek). A levélben lévő gombbal szavaznak, az eredmény élőben számolódik, és a kivetítőn is mutatható.
- **Ruhatár**: a kabát fogasszáma a vendég QR-kódos belépőjéhez kötődik. Leadáskor és kiadáskor is a belépőt kell beolvasni, a rendszer pedig megmondja, melyik fogason van a kabát. A ruhatárosnak külön lapja és jogosultsága van.
- **Várólista**: ha betelt az esemény vagy egy jegytípus, a jelentkezési oldalon fel lehet iratkozni a várólistára. A szervező egy gombbal veszi fel a várólistáról, ha felszabadul hely, és a vendég megkapja a QR-kódos belépőket.
- **Közös fájltár** eseményenként, mappákkal és mappánkénti hozzáféréssel: forgatókönyv, beszédek, zenelista, szerződések. A képek, PDF-ek, videók, hangok és szöveges fájlok letöltés nélkül, előnézetben nyílnak meg.
- **Szerepkörök**: adminisztrátor, valamint segédek, akiknek eseményenként bepipálhatod, mihez férnek hozzá (jelentkezések, befizetések, ülésrend, beléptetés, e-mail, napló).
- **Napló**: ki, mikor, mit csinált.
- **Adatvédelem**: hozzájárulás a jelentkezésnél, és automatikus anonimizálás a bál után.
- **Telefonon is használható**: a teljes felület működik telefonon és tableten, a listák kártyákká rendeződnek, a menü felső szalaggá alakul.

## Indítás Dockerrel

1. Telepítsd a [Docker Desktopot](https://www.docker.com/products/docker-desktop/) (Windows, Mac) vagy a Docker Engine-t (Linux).
2. Csomagold ki a mappát. A mappában másold le a `.env.example` fájlt `.env` néven, és töltsd ki legalább ezeket:
   - `DB_PASSWORD`: az adatbázis jelszava (találj ki egy hosszút);
   - `ADMIN_EMAIL` és `ADMIN_PASSWORD`: ezzel lépsz be először.
3. Nyiss egy terminált a mappában, és indítsd el:

   ```
   docker compose up -d --build
   ```

4. Nyisd meg: **http://localhost:3000**, és lépj be az admin adataiddal.

Az első indítás pár percig tarthat, mert a Docker letölti a szükséges részeket. Leállítás: `docker compose down`. Ez az adatokat nem törli, azok a `pgdata` kötetben maradnak.

## E-mail küldés

Amíg nem adsz meg SMTP-t, a levelek **nem mennek ki a vendégeknek**. Ehelyett a beépített tesztpostafiókba érkeznek, ami a **http://localhost:8025** címen nézhető meg. Így biztonságosan kipróbálhatod a sablonokat.

Éles küldéshez írd be a `.env` fájlba a levelezőszolgáltatód adatait (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`), majd indítsd újra: `docker compose up -d`.

- **Gmail**: kis létszámra jó (napi kb. 500 levél). Kétlépcsős azonosítás után kell egy *alkalmazásjelszó*.
- **Saját domain vagy levélküldő szolgáltató** (pl. Brevo, Mailjet): nagyobb létszámnál ez ajánlott, mert így kevésbé kerülnek a levelek a spambe. Állítsd be a domainhez az SPF és DKIM rekordot a szolgáltató leírása szerint.

Az E-mail lap *Elküldött levelek* listája minden levélről mutatja, hogy elment-e, és ha nem, mi volt a hiba.

## Élő kamerás beléptetés és HTTPS

A böngészők csak biztonságos (HTTPS) kapcsolaton engedik az élő kamerát. A `localhost` cím kivétel, így ugyanazon a gépen azonnal működik. Telefonról viszont csak HTTPS-en.

- **HTTPS nélkül** nem ad a böngésző élő kameraképet. Ilyenkor a *QR-kód beolvasása fotóval* gomb lép a helyére: a telefon kamerájával lefotózod, és a rendszer beolvassa.
- **Saját domainnel**: irányítsd a domaint (pl. `nyitany.example.hu`) a szerver IP-címére, majd a `.env`-ben állítsd be:
  ```
  DOMAIN=nyitany.example.hu
  COOKIE_SECURE=true
  TRUST_PROXY=true
  ```
  Ezután indítsd így: `docker compose --profile https up -d`. A Caddy automatikusan kér és megújít ingyenes tanúsítványt. A jelentkezési link ilyenkor `https://nyitany.example.hu/j/esemeny-neve` lesz.

A bál napján elég, ha a beléptetők telefonon megnyitják az oldalt, belépnek, és a Beléptetés lapon elindítják a kamerát. Több telefon is dolgozhat egyszerre. Ha valakit kétszer olvasnak be, a rendszer jelez.

## Beléptetés gyenge hálózaton

A bál napján a bejáratnál gyakran rossz a wifi, ezért a beléptetés hálózat nélkül is működik.

- Lépj be a telefonon **egyszer, működő hálózaton**, és nyisd meg az esemény *Beléptetés* lapját. Ekkor a vendéglista (név, belépőkód, jegytípus, asztal, hátralék) lekerül a készülékre. E-mail cím és űrlapválaszok nem kerülnek le.
- Ha elmegy a net, a beléptetés ugyanúgy megy: a rendszer helyben ellenőrzi a kódot, és sorba teszi a beléptetést. A lap tetején sárga sáv írja, hány beléptetés vár kiküldésre.
- Amikor a kapcsolat visszajön, a sor magától kimegy; a *Kiküldés most* gombbal kézzel is indíthatod. A naplóba is bekerül.
- **Amíg van kiküldetlen beléptetés, ne lépj ki**: a rendszer ilyenkor nem is enged kilépni, mert a kilépés törölné a helyi adatokat.
- A felület offline újratöltéséhez **HTTPS vagy localhost** kell (ez a böngésző feltétele). HTTP-n a beléptetés addig működik offline, amíg a lapot nyitva hagyod.
- **Több telefon esetén** figyelj arra, hogy offline nem látják egymást: ha ugyanazt a vendéget két készülék is beolvassa, a szinkronizáláskor derül ki, és a rendszer jelzi. A bejáratnál érdemes elosztani, ki melyik sort viszi.

## Várólista

Ha az esemény betelt, vagy a választott jegytípus elfogyott, a jelentkezési oldal a *Jelentkezem* helyett a *Feliratkozom a várólistára* gombot mutatja. A vendég ugyanazt az űrlapot tölti ki, e-mailben visszaigazolást kap, és megtudja, hányadik a sorban. A várólista nem számít a létszámba, és fizetni sem kell érte.

A *Jelentkezések* lap *Várólista* szűrőjén látod a sort. Ha felszabadul hely (lemondás vagy keretbővítés), a *Felvétel* gombbal rendes jelentkezés lesz belőle, és a foglaló megkapja a visszaigazolást a QR-kódos belépőkkel. A gomb addig szürke, amíg nincs elég hely vagy jegy. Az *Áttekintés* teendői között is jelzi, ha valaki azonnal felvehető. A várólista a *Beállításokban* kikapcsolható; az anonimizálás törli.

## Kivetítő és üdvözlő tévé

Az esemény *Kivetítő* lapján a *Kivetítő link létrehozása* gombbal négy link készül:

- **Beléptetés**: nagy betűvel az épp belépő vendég neve és asztala, a terem rajzán kiemelve az asztalával. Ha egyszerre többen érkeznek, sorban mutatja őket.
- **Üdvözlő tévé**: egész este futó kép az esemény nevével, órával és a lapon megadott üzenetekkel (például „Ruhatár a bejárattól balra”, „Vacsora 20:00-kor”). Belépéskor az üdvözlő szöveg elmosódva eltűnik, és a helyén néhány másodpercig az érkező neve és asztala látszik. A köszöntővel váltakozva a szelfi-automata képei is megjelennek (a 30 legfrissebb, amire a vendég engedélyt adott; az újak mennek elsőnek).
- **Szavazás eredménye**: a nyitott, vagy a legutóbb lezárt szavazás állása élőben, nevek nélkül.
- **Szelfik**: csak a szelfi-automata elkészült képei, fejléc és szöveg nélkül, teljes képernyőn, 8 másodpercenként áttűnve. Azok látszanak, amelyekre a vendég az automatán rákoppintott, hogy *Mehet a kivetítőre* (a 200 legfrissebb; az újak mennek elsőnek). Amíg nincs ilyen, egy rövid felhívás látszik.

**Beléptető kivetítők párosítása.** A beléptetés kivetítője megnyitáskor nagyban egy 4 jegyű kódot mutat. A beléptető a saját telefonján, a *Beléptetés* lapon a *Kivetítő párosítása* gombbal beírja a kódot, és onnantól az a kivetítő csak az ezen a telefonon beléptetett vendégeket mutatja. Így ha több bejárat vagy több beléptető van, mindegyik monitoron csak a saját vendégei jelennek meg. Egy telefonhoz több kivetítő is párosítható. Leválasztani a telefonon (ugyanott) vagy a *Kivetítő* lapon lehet; ilyenkor a kivetítő új kódot kap. Minden kivetítő lap vagy ablak külön kivetítőnek számít, akkor is, ha ugyanazon a gépen, ugyanabban a böngészőben nyitod meg: mindegyik saját kódot kap, és külön kell párosítani (a megkettőzött lap sem veszi át az eredeti párosítását). Újratöltéskor a lap párosítva marad, de ha bezárod, és újra megnyitod a linket, újra párosítani kell. A párosítás a telefon böngészőjéhez kötődik: más böngészőből vagy a böngészőadatok törlése után újra kell párosítani. Az üdvözlő tévé és a szavazás nézet továbbra is mindenkit mutat.

A kivetítő háttere elmosott színfoltokból áll, előttük a világosabb szín lassan, folyton változó formában folyik ide-oda; a lapon hét színkombó közül választhatsz, vagy eseményenként legfeljebb három saját színkombót hozhatsz létre (alapszín, három színfolt és a folyó szín; a szöveg színét az alapszín világossága dönti el). Ha egy tévén mást szeretnél, a link végére írd: `&t=smaragd` (a kombók: `ejfel`, `naplemente`, `smaragd`, `pezsgo`, `jeg`, `rozsa`, `bordo`).

A tévén nyisd meg a linket egy böngészőben, és koppints rá a teljes képernyőhöz. A link bejelentkezés nélkül működik, ezért ne tedd ki nyilvánosan. Ha illetéktelen kézbe került, a *Link újragenerálása* gombbal a régi azonnal megszűnik. A *Próbaüdvözlés küldése* gomb néhány másodpercre egy próbavendéget mutat minden nyitott kivetítőn, így a helyszínen kipróbálhatod. A nevek mutatása kikapcsolható: ilyenkor csak az asztal látszik.

## Szavazás

A *Szavazás* lapon írod ki a kérdést és a lehetőségeket, majd a *Kiküldés* gombbal megy ki a levél. Alapból a már beléptetett vendégek kapják meg (akiknek van e-mail címe), de kérheted azt is, hogy mindenki megkapja. Ha később újabb vendégek érkeznek, a *Kiküldés az újaknak* gombbal nekik is elküldheted. Egy e-mail címre egy szavazat jut.

A levélben minden lehetőségnek saját gombja van. A gomb a szavazóoldalt nyitja meg, ahol egy koppintással kell megerősíteni a szavazatot. Erre azért van szükség, mert egyes levelezők minden linket automatikusan megnyitnak ellenőrzésre, és így nem szavazhatnak a vendég helyett. Amíg a szavazás nyitva van, a vendég meggondolhatja magát. Lezárás után a szavazóoldal a végeredményt mutatja.

## Ruhatár

A ruhatárosnak elég a *Csak ruhatár* hozzáférés. A *Ruhatár* lapon ugyanúgy indul a kamera, mint a beléptetésnél.

- **Leadás**: olvasd be a vendég QR-kódját, írd be a fogascédula számát (a rendszer felajánlja a legkisebb szabad számot), és nyomj Entert.
- **Kiadás**: olvasd be újra a QR-kódot. A rendszer nagyban kiírja a fogas számát; a kabát odaadása után nyomd meg a *Kiadva* gombot, és a szám újra kiadható.
- Névre, belépőkódra és fogasszámra is lehet keresni, ha a vendégnél nincs ott a belépő. Elírásnál a *visszavonás* segít.

A ruhatár hálózatot igényel, offline nem működik (az offline mód csak a beléptetésre vonatkozik).

## Fájltár

Az esemény *Fájltár* lapja úgy működik, mint egy Google Drive: mappák és almappák, rács- vagy listanézet, feltöltés gombbal vagy a fájlok behúzásával (fájlonként legfeljebb 25 MB, eseményenként összesen 500 MB). Fájlt és mappát a ⋯ menüből vagy húzással lehet áthelyezni egy mappára vagy a fenti útvonalra.

**Több elem egyszerre.** A fájlok és mappák bal felső sarkában (listanézetben a sor elején) lévő négyzettel több elem jelölhető ki; kattintás közben a Ctrl (Macen ⌘) egy elemet tesz be vagy vesz ki, a Shift az előzőleg kijelölttől tartományt jelöl ki, a Ctrl+A a mappa összes elemét, az Esc pedig megszünteti a kijelölést. A kijelöltek fölött megjelenő sávból egyszerre **letölthetők** (egy ZIP-ben, a mappák teljes tartalmával és szerkezetével; csak az kerül bele, amihez a letöltőnek van hozzáférése), **áthelyezhetők** és **törölhetők**; egy kijelölt elemet húzva az összes kijelölt vele megy. Ha a kijelölés csupa szelfi, e-mailben is elküldhetők. Az áthelyezés és a törlés elemenként a szokásos jogokat követi: amihez valakinek nincs joga, az kimarad, és ezt a gomb és a megerősítés is jelzi.

**Előnézet.** A fájlra kattintva a Nyitány ablakában nyílik meg, letöltés nélkül: kép (PNG, JPG, GIF, WebP, SVG), PDF, videó (MP4, WebM), hang (MP3, M4A, WAV, OGG) és szöveg (TXT, CSV, JSON, MD…). A mappa fájljai között a ← → billentyűkkel lehet lapozni. Más típusnál (pl. Word, Excel) a letöltés gomb jelenik meg.

**Hozzáférés.** A fájltár gyökerében mindenki szerkesztő, aki az eseményhez hozzá van rendelve. Egy mappa alapból a szülőjét követi; a ⋯ menü *Hozzáférés* pontjában egyedi beállítás adható: mindenkinek az eseményen (nincs hozzáférés / megtekintő / szerkesztő), és ettől személyenként el lehet térni. A beállítás az almappákra is érvényes, de almappában legfeljebb annyi jog adható, amennyi a szülőben van. Az adminisztrátor és a mappa létrehozója mindig szerkesztő, és csak ők állíthatják a hozzáférést, illetve törölhetik a mappát (a teljes tartalmával). A *megtekintő* megnyithatja és letöltheti a fájlokat; a *szerkesztő* ezen felül feltölthet, mappát hozhat létre, átnevezhet és áthelyezhet. Fájlt a feltöltője, a mappa létrehozója és az adminisztrátor törölhet. Akinek nincs hozzáférése, az a mappát nem is látja. A fájlok az adatbázisban vannak, így a `pg_dump` mentés ezeket is tartalmazza. Az esemény anonimizálása a fájlokat nem törli, az esemény törlése igen.

## Szelfi-automata

1. Az esemény *Szelfi-automata* lapján hozd létre az automatalinket, és írd be a fotós gép böngészőjébe (Chrome vagy Edge ajánlott). Engedélyezd a kamerát. Bejelentkezni nem kell.
2. A vendég a képernyőre koppint (vagy megnyomja a szóközt, az Entert vagy egy USB-s gombot), és kiválasztja, melyik típust szeretné: egy nagy kép, négyes kép vagy háromképes fotócsík. Visszaszámlálás után elkészül a kép, és megjelenik mellette a QR-kód.

**Beállítások.** Minden az admin lapján állítható: mely típusokból választhat a vendég (ha csak egy van bekapcsolva, nincs választó), visszaszámlálás, kamera, felbontás, tükrözés, hangeffektek (visszaszámlálás, zárhang, kész kép), nyomtatás, QR-kód, feliratok. Az automatán nincs beállítás, így a vendégek nem tudják elállítani. A módosítás pár másodperc múlva, a kezdőképernyőn lép életbe. A kamera gépenként, a link megnyitása után választható ki.

**Saját képtípusok.** A három beépített típus mellé legfeljebb 8 sajátot vehetsz fel (*+ Saját képtípus*): adj neki nevet, válassz lapformát (10×15 fekvő, álló vagy keskeny csík) és fotószámot (1–8). A vendég ugyanúgy választhatja, és a képtervezőben saját terve van.

**Képek.** A fájltár *Szelfik* mappájába kerülnek, és beleszámítanak az esemény 500 MB-os keretébe. A mappát átnevezheted, áthelyezheted, és a hozzáférését is beállíthatod. Ha elmegy a hálózat, a fotózás megy tovább: a képek a fotós gépen várnak, és maguktól felkerülnek, a QR-kód viszont ilyenkor nem jelenik meg. Amíg az admin lap várakozó képet jelez, ne töröld a böngésző adatait a fotós gépen.

**Rövid cím: `/foto`.** Ha a fotós gépen a link nélkül, csak a `/foto` címet nyitod meg, az oldal bekéri az automata kódját (kis- vagy nagybetűvel, kötőjellel vagy anélkül), és átirányít az automata oldalára. A kódtippelés korlátozott (percenként 10 próba).

**Amit a vendég a kész képpel tehet** (ha a képek mentése be van kapcsolva):

- **Küldd el e-mailben**: beírja a címét a képernyő-billentyűzeten (a `@gmail.com`, `@freemail.hu`, `@citromail.hu` stb. egy gombbal hozzáadható), vagy a *Belépő QR-kódja* gombbal a kamera elé tartja a belépőjét. Ilyenkor a kép a belépőhöz tartozó címre megy; ha a vendégnek nincs sajátja, a foglalóéra. A címet a képernyő csak kitakarva mutatja. Egy kép legfeljebb 5 címre mehet, a levelek az E-mail lap *Elküldött levelek* listájában látszanak. A gomb csak beállított SMTP mellett jelenik meg.
- **Mehet a kivetítőre?**: alapból nem. Ha rákoppint, a kép megjelenik az üdvözlő tévén. A gomb csak akkor látszik, ha az eseménynek van kivetítő linkje (*Kivetítő* lap).
- **Törlés**: megerősítés után a kép (a külön mentett felvételekkel együtt) törlődik a fájltárból és a kivetítőről, és a QR-kódja is megszűnik. A már elküldött levelet nem lehet visszahívni. Az *Újra* gomb nem töröl.

Hálózat nélkül mindhárom megvárja a kapcsolatot; a még el nem küldött címet a fotós gép legfeljebb egy napig őrzi. Az e-mail és a kivetítő az automata beállításainál (*Képek és megosztás*) kikapcsolható; ha a kivetítőt kapcsolod ki, a már engedélyezett képek is eltűnnek róla.

**A helyszínen, az automatán is újra megmutatható a QR-kód.** A kezdőképernyő jobb alsó sarkában lévő kis fejre koppintva be kell írni az automata kódját (a link végén áll, a `/foto/` után, például `ABCDE-FGH23`; kis- vagy nagybetűvel, kötőjellel vagy anélkül is jó). Ezután megjelennek a korábbi képek, a legújabb elöl. Egy képre koppintva újra látszik a QR-kódja. Az egyes felvételek nem kerülnek ide, csak a kész képek. 90 másodperc tétlenség után, vagy a *Kilépés* gombbal az automata visszazár, és a képek eltűnnek a képernyőről. Öt hibás kód után 30 másodpercig nem lehet próbálkozni.

**Utólag is elküldheted.** A fájltárban a szelfik ⋯ menüjében és előnézetében a *QR-kód* gomb újra megmutatja a kép kódját, a *Küldés e-mailben* pedig levélben küldi el. A mappa tetején lévő *Szelfi küldése e-mailben* gombbal egyszerre legfeljebb 10 kép is mehet. Ehhez a segédnek Szelfi-automata vagy E-mail hozzáférés kell. Ha a képek együtt 15 MB-nál nagyobbak, a levélbe csak a letöltési linkek kerülnek.

**A QR-kód linkje** a vendég képét nyitja meg, letöltés és megosztás gombbal. Addig él, amíg a képet nem törlöd, illetve amíg az esemény adatait a rendszer nem anonimizálja. Az anonimizálás az automatalinket is megszünteti; a képek a fájltárban maradnak, onnan kézzel törölheted őket.

**Cím és HTTPS.** A böngésző csak HTTPS címen (vagy azon a gépen, ahol a Nyitány fut, a `localhost` címen) engedi a kamerát. A QR-kód a `.env` fájl `APP_URL` vagy `DOMAIN` címére mutat, ennek híján arra a címre, amelyen az automata meg van nyitva. `localhost` címet a vendégek telefonja nem tud megnyitni, ezért éles használathoz állíts be saját domaint (lásd: *Élő kamerás beléptetés és HTTPS*).

**Nyomtatás.** A Nyomtatás gomb a fotós gép alapértelmezett nyomtatójára küldi a képet, 10×15-ös lapra. Ha nem akarod, hogy minden képnél megjelenjen a nyomtatási ablak, indítsd a Chrome-ot a `--kiosk-printing` kapcsolóval.

## Szerepkörök és hozzáférés

Az **adminisztrátor** mindent lát és csinál: eseményt hoz létre, másol és töröl, beállít, felhasználókat kezel, anonimizál.

A **segéd** csak azokon az eseményeken dolgozik, amelyekhez hozzárendelted, és ott is csak ahhoz fér hozzá, amit bepipáltál neki. Ezt eseményenként külön állíthatod: ugyanaz az ember az egyik bálon mindenhez hozzáférhet, a másikon csak beléptethet.

| Terület | Mit enged |
|---|---|
| Áttekintés | számok, teendők, legutóbbi történések |
| Jelentkezések | jelentkezés rögzítése, módosítása, lemondása, visszaigazolás újraküldése, Excel export |
| Befizetések | befizetés rögzítése és törlése (a Jelentkezések lapon) |
| Ülésrend | asztalok és ültetés |
| Beléptetés | QR-kód beolvasása a bejáratnál |
| Ruhatár | fogasszám a belépőhöz, kabát kiadása |
| Kivetítő | a tévé és kivetítő linkjei, üdvözlő üzenetek |
| Szavazás | szavazás kiírása, kiküldése és eredménye |
| Tombola | felajánlott tombolatárgyak: mi az és ki hozta |
| Szelfi-automata | a fotós gép linkje, beállításai és a kép terve |
| E-mail | bál előtti levél kiküldése, elküldött levelek |
| Napló | ki, mikor, mit csinált |

A **Fájltár** lapot mindenki látja, aki az eseményhez hozzá van rendelve; azt, hogy benne melyik mappához fér hozzá, a mappák hozzáférése dönti el (lásd: Fájltár).

Segédet a *Felhasználók* oldalon veszel fel. Az esemény *Beállítások* lapján rendeled hozzá, és ott pipálod be, mihez férhet hozzá. A *Mindenhez*, a *Csak beléptetés* és a *Csak ruhatár* gomb egy kattintással beállítja a leggyakoribb eseteket. Amihez a segédnek nincs hozzáférése, azt a lapot nem is látja. A szerver sem engedi a műveletet, és az oda tartozó adatokat (például a vendégek e-mail címét) sem küldi le neki. A *Beállítások* lap mindig csak az adminisztrátoré.

A kezdő jelszót te adod meg, belépés után a *Jelszó* gombbal megváltoztathatja.

## Mentés és visszaállítás

Mentés egy fájlba (érdemes rendszeresen, és a bál előtt mindenképp):

```
docker compose exec db pg_dump -U nyitany nyitany > mentes-2026-12-01.sql
```

Visszaállítás üres adatbázisba:

```
docker compose exec -T db psql -U nyitany nyitany < mentes-2026-12-01.sql
```

## Frissítés

Ha új verziót kapsz, cseréld le a fájlokat (a `.env`-et hagyd meg), majd futtasd: `docker compose up -d --build`. Az adatbázis-séma magától frissül.

## Adatvédelem

- A nyilvános jelentkezés csak az adatkezelési hozzájárulás bejelölésével küldhető el. A szövegét az esemény beállításainál írhatod át.
- A bál után a beállított napok elteltével (alapból 30) a rendszer magától anonimizálja a vendégek nevét és megadott adatait, és törli a kiküldött levelek listáját. A befizetési összegek és a statisztika megmaradnak. Ugyanez kézzel is elindítható.
- A jelszavakat a rendszer csak titkosított (scrypt) formában tárolja.

## Ha valami nem működik

- **Nem indul**: `docker compose logs app` megmutatja a hibát. Gyakori ok a hiányzó `DB_PASSWORD` vagy egy már foglalt 3000-es port (ilyenkor állítsd át az `APP_PORT`-ot).
- **Nem tudok belépni az első alkalommal**: az admin csak akkor jön létre, ha az adatbázis még üres, és az `ADMIN_PASSWORD` legalább 8 karakter. Javítsd a `.env`-et, majd: `docker compose down -v && docker compose up -d --build`. Vigyázat: a `-v` az összes adatot törli, csak az első beállításkor használd.
- **Nem mennek ki a levelek**: nézd meg az E-mail lapon a hibaüzenetet, és ellenőrizd az SMTP-adatokat.
- **Az Excel export vagy a QR-kód nem jelenik meg**: ezek a böngészőben töltődnek be az internetről, ezért kell hozzájuk internetkapcsolat.

## Felépítés

```
db/schema.sql        adatbázis-séma (induláskor automatikusan lefut)
src/server.js        HTTP szerver, belépés, biztonsági fejlécek
src/api.js           minden API-végpont és jogosultság
src/mail.js          e-mail küldés QR-kóddal (SMTP)
public/              a felület (app.js) és a nyilvános jelentkezési oldal (j.js)
public/screen.*      a kivetítő (bejelentkezés nélkül, titkos linkkel)
public/vote.*        a szavazóoldal, ahová a szavazólevél gombjai vezetnek
public/offline.js    a bejárati vendéglista és a beléptetési sor a böngészőben
public/sw.js         service worker: a felület offline is betöltődik
public/vendor/       helyben tárolt QR-olvasó (offline is kell)
public/theme.js      világos/sötét téma
test/api.test.js     végponttól végpontig tartó teszt
test/ui.smoke.js     böngészős füstteszt (Playwright)
test/ui.features.js  böngészős teszt a keretre, tömeges műveletekre,
                     automatikus és nyomtatható ülésrendre, offline beléptetésre
test/ui.extras.js    böngészős teszt a ruhatárra, a kivetítőre, a szavazásra, a fájltárra és a várólistára
test/ui.resp.js      reszponzív ellenőrzés több képernyőszélességen
test/seed.js         tesztadat felvétele az API-n át (az ui.resp.js ezt használja)
```

A böngészős tesztekhez futnia kell egy szervernek, és kell a Playwright:

```
BASE=http://localhost:3998 node test/ui.smoke.js
```

A reszponzív ellenőrzéshez előbb tesztadat kell. A `seed.js` **üres adatbázist**
vár (a szerver frissen indított, még eseménytelen állapotát):

```
BASE=http://localhost:3998 node test/seed.js && BASE=http://localhost:3998 node test/ui.resp.js
```

Megkeresi a kilógó, egymásra csúszó és a dobozukból kifolyó feliratokat, az oldalra
görgő táblázatokat, a túl kicsi betűs mezőket és a túl kicsi koppintófelületeket.
Alapból 360, 390, 768 és 1024 pixel szélességen fut; a `WIDTHS` környezeti változóval
más szélességek is megadhatók. Képernyőképeket ment, és hibánál nem nulla kóddal lép ki.

Docker nélkül is futtatható, ha van Node.js 20+ és PostgreSQL 14+: `npm install`, majd `DATABASE_URL=postgres://... ADMIN_EMAIL=... ADMIN_PASSWORD=... npm start`.

Tesztek futtatása egy **üres** tesztadatbázison: `DATABASE_URL=postgres://.../nyitany_test npm test`
