# DIE BÜHNE vendégapp · 1. fejlesztési szakasz

Német alapnyelvű, telepíthető vendégalkalmazás a zwieseli Die Bühne Event & Musik Bar számára. A vendégfelületen angol, magyar és cseh is választható. A szerkesztett étlap, ajánlatok és helyi információk a személyzet által megadott nyelven jelennek meg.

## Mi van a csomagban?

- Kezdőlap, étel- és itallap kereséssel, napi és következő ajánlatok, nyitvatartás, hírek, akciók és rendezvényközlemény.
- Négy óráig érvényes asztali munkamenet, adminisztrátori QR-kód-kiállítás, pincérhívás és számlakérés, vendégstátusz és visszavonás.
- A staff.html felületen a személyzet fogadja, elfogadja és lezárja a jelzéseket. A Realtime mellett a lista kapcsolatvesztés után rendszeresen újratölt. A hanghoz eszközönként egyszer koppints a Ton aktivieren gombra.
- Az admin.html oldalon szerkeszthető az étlap, az árak, a napi ajánlat, a nyitvatartás, a közlemények és a jogi oldalak.
- A Web Push csomag személyzeti háttérértesítést és próbaértesítést tartalmaz. Szüksége van az Edge Functionre, a VAPID kulcsokra, az ütemezésre és eszközönként az engedélyre.
- A későbbi szakaszokhoz tartozik az önálló rendelés, foglalás, alaprajz, rendezvénynaptár és regisztráció, karaoke, közösségi modulok, galéria, vendégoldali push, hűségprogram és fizetés. A „Noch etwas bestellen” személyzetet kér az asztalhoz.

## 1. Supabase-projekt

1. A [Supabase kezelőfelületén](https://supabase.com/dashboard) hozz létre egy külön projektet, lehetőleg EU-régióban. A hosszú adatbázisjelszót jelszókezelőben mentsd.
2. A projekt **SQL Editor → New query** ablakába másold a **supabase/schema.sql** teljes tartalmát, majd futtasd egyszer az új projekten. Ez létrehozza az adatbázist, a soronkénti hozzáférési szabályokat és a Realtime publikációt. Hiba esetén az SQL-tranzakció visszagördül.
3. Az **Authentication → Sign In / Providers** részen engedélyezd az anonymous sign-in lehetőséget az asztalnál érkező vendégeknek. A személyzeti fiókok az e-mail szolgáltatót használják. A nyilvános, állandó fiókok regisztrációját hagyd kikapcsolva, ha a beállítás ezt az anonymous sign-in megtartásával engedi.
4. Nyilvános induláshoz hozz létre Cloudflare Turnstile-kulcsot a GitHub Pages hostnévhez. A titkos kulcsot az **Authentication → Attack Protection** CAPTCHA-beállításába illeszd, a publikus site key a config.js fájlba kerül. Ellenőrizd az anonymous sign-in korlátait az Authentication rate limit beállításaiban.
5. A projekt **Connect** paneljén vagy a **Settings → API Keys** alatt keresd a projekt URL-jét és a **Publishable key** értékét. A config.js fájlban töltsd ki a url és publishableKey mezőt a config.example.js mintája alapján. A service role/secret kulcs és a privát VAPID kulcs soha ne kerüljön ide.

[Supabase útmutató az anonim bejelentkezéshez](https://supabase.com/docs/guides/auth/auth-anonymous)

## 2. Első admin és személyzet

Az **Authentication → Users → Add user** menüben hozz létre egy megerősített fiókot minden munkatársnak, saját e-mail-címmel és egyedi jelszóval. Másold ki a User UID értéket. Az SQL Editorban add ki, az UUID helyére a kimásolt értéket illesztve:

```sql
insert into public.staff_members(user_id, is_admin)
values ('IDE-MASOLD-A-USER-UUID-T', true);
```

Normál munkatársnál a true helyett false szerepeljen. Egy fiók hozzáférését a staff_members sor törlésével tudod visszavonni. A vendég-, illetve személyzeti munkamenetek külön böngészőtárat használnak. Az admin és a személyzeti oldal közös bejelentkezést használ.

## 3. GitHub Pages

1. A GitHubon válaszd a **New repository** lehetőséget, névnek add meg a **DieBuehne-App** értéket, majd hozd létre. Az ingyenes GitHub Pageshez publikus repót használj. A korábbi, belső PWA külön repóban marad.
2. Csomagold ki a ZIP-et. A **DieBuehne-App** mappán belüli fájlokat töltsd fel az új repó gyökerébe az **Add file → Upload files** menüvel. Az index.html legyen közvetlenül a repó gyökerében. A ponttal kezdődő .nojekyll fájlt is töltsd fel. Telefonon bontsd ki a ZIP-et a fájlkezelőben, és szükség esetén kérj asztali nézetet. Ha a böngésző nem tölti fel a mappákat, Surface-ről egyszerűbb megőrizni a könyvtárstruktúrát.
3. **Settings → Pages → Build and deployment → Deploy from a branch → main → /(root) → Save**.
4. Nyisd meg az ott megjelenő HTTPS-címet. A vendégoldal a repó gyökerén, a dolgozói és adminisztrációs oldal az URL végén staff.html és admin.html útvonalon nyílik meg.
5. Az adminban töltsd ki a tényleges helyi információkat és jogi szövegeket. A heti nyitvatartás mintája: {"fri":[["17:00","24:00"]],"sat":[["00:00","02:00"],["17:00","24:00"]]}. Az éjfélen átnyúló időszakot oszd ketté. A kezdőoldal a berlini időzónát használja.

[GitHub Pages hivatalos beállítása](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 4. QR-kódok és étlap

Az **admin.html → Tisch-QR-Code ausstellen** részen add meg az asztalszámot, erősítsd meg a kiállítást, töltsd le a PNG-t vagy nyomtasd ki. Mindig a végleges Pages URL-en készítsd a kódokat. Az új kód érvényteleníti a korábbit és az adott asztal aktív asztali munkameneteit. A már leadott hívásokat a személyzet továbbra is lezárhatja. Az asztalszám önmagában nem ad jogosultságot.

A nyomtatott QR-kód helyszíni hozzáférési kód. Egy lefényképezett, továbbküldött érvényes kód is beváltható a rotációig. Ha kiszivárog, állíts ki helyette újat. A munkamenet négy óra után lejár, asztalonként egyszerre egy kérés aktív és a kérések között legalább 45 másodperc telik el.

A **Speise- und Getränkekarte → Neuer Eintrag** részen például „Bier” és „Burger” kategóriát adhatsz meg. A fotóhoz HTTPS-cím kell, erre a Supabase Storage jó lehet. A **Tagesangebote** részen dátumonként szerkesztheted az ajánlatokat. Az alapár 12,90 €, a kezdő és befejező idő változtatható. Az engedély nélkül közzé nem tehető képeket ne töltsd fel.

## 5. Személyzeti háttérértesítés

1. A VAPID kulcspárt a saját gépeden generáld: **npx web-push@3.6.7 generate-vapid-keys**. A publikus értéket illeszd a config.js vapidPublicKey mezőjébe.
2. A Supabase **Edge Functions → Secrets** részben állítsd be a VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY és VAPID_SUBJECT értékeket (az utóbbi például mailto: a tényleges karbantartói e-mail-címmel), illetve az APP_ORIGINS értékét a Pages originre, például https://USERNAME.github.io, útvonal és záró perjel nélkül. Hozz létre egy hosszú, véletlenszerű PUSH_CRON_SECRET értéket. A SUPABASE_URL és a SUPABASE_SERVICE_ROLE_KEY a Supabase környezetében rendelkezésre áll.
3. A kicsomagolt mappában, telepített Supabase CLI-vel jelentkezz be a **supabase login** paranccsal. Töltsd fel a függvényt: **supabase functions deploy notify --project-ref PROJEKTREFERENCIA --no-verify-jwt**. A függvény saját ellenőrzést végez, a tesztküldéshez a bejelentkezett fiók tokenje és saját személyzeti eszköz szükséges, az időzítő külön titkot használ.
4. A Supabase Vaultban hozd létre a **buehne_push_url** és **buehne_push_secret** titkokat a supabase/push-cron.sql fejlécében megadott értékekkel. Az Edge telepítése után futtasd ezt az SQL-fájlt az SQL Editorban. Az ütemezés 15 másodpercenként vizsgálja a függő kéréseket, és csak akkor indít HTTP-hívást, ha van küldhető feladat vagy lejárt sor. Az értesítés a megtelt sor, az eszköz energiatakarékos módja vagy a háttérszolgáltatás miatt késhet.
5. A személyzet a staff.html oldalon nyomja meg a **Hintergrundmeldungen aktivieren**, majd a **Testmeldung senden** gombot. iOS-en a Web Pushhoz kezdőképernyőre telepített alkalmazás és támogatott iOS-verzió kell. A tesztet lezárt kijelzővel is ismételd meg.

[Supabase Edge Function telepítése](https://supabase.com/docs/guides/functions/deploy) · [Supabase Cron](https://supabase.com/docs/guides/cron/quickstart)

A szolgáltatások ingyenes csomaggal kipróbálhatók a mindenkori kvótákon belül. Éles használat előtt ellenőrizd a Realtime-, Auth-, tárhely- és Edge Function-korlátokat, valamint a projekt szüneteltetési feltételeit. Az első szakasz nem kezel online fizetést.

## 6. Telepítés eszközre és helyszíni próba

- **Android** — Nyisd meg a Pages-címet Chrome-ban, majd a böngésző menüjében válaszd a telepítést vagy a kezdőképernyőhöz adást.
- **Windows / Surface** — Edge-ben nyisd meg a Pages-címet. A hárompontos menüben keresd az **Apps → Install this site as an app** lehetőséget.
- **iPhone / iPad** — Safari → Megosztás → Hozzáadás a Főképernyőhöz.

1. Egy Android telefonon olvasd be a kiállított asztali QR-kódot. A személyzeti Androidon vagy Surface-en jelentkezz be a staff.html oldalon. Próbáld külön internetkapcsolaton is.
2. A vendég küldjön pincérhívást. Ellenőrizd mindkét oldalon az asztalszámot, a megérkezést és a hangot. A személyzet fogadja el, majd zárja le a hívást. A vendég lássa mindkét változást.
3. Két személyzeti eszköz nyomjon majdnem egyszerre az elfogadásra. Egyik kapja meg a hívást. Próbálj új hívást ugyanarról az asztalról aktív kérésnél és közvetlenül lezárás után. Ellenőrizd a számlakérést, visszavonást, lejárt vagy régi QR-t és az asztalszámot tartalmazó, kód nélküli linket.
4. Próbálj vendégként belépni a staff és admin felületre. Próbáld kikapcsolt internettel, majd kapcsolat helyreállása után. A megszakadt küldést ellenőrizd a listában, mielőtt újra küldöd.
5. A próbaértesítés után indíts új valódi hívást zárt vagy háttérben lévő személyzeti felülettel. Figyeld meg a push megérkezését és megnyitását. Ez külön próba a nyitott oldalon működő Realtime-hoz képest.

## 7. Frissítés és éles használat

Tartalmi módosításhoz használd az adminoldalt. Kódfrissítéshez cseréld a módosított fájlokat a GitHub main ágán, a Service Worker változásánál növeld a cache verzióját. Adatbázis-frissítéshez használj új migrációt. A teljes schema.sql új, üres projektre való.

Éles indulás előtt töltsd ki a saját Impressum és Datenschutzhinweise szöveget, és ellenőriztesd a tényleges adatkezelést és megőrzési időt. Az anonim Auth-fiókok, a szabad szöveges kérések és a push-előfizetések kezelését is vedd számba. A QR-kód a böngészőben készül, a kódot a rendszer a link töredékében továbbítja. Tartsd meg a no-referrer beállítást, és kezeld a nyomtatott kódokat helyszíni hozzáférésként.

Ez a forráscsomag konfiguráció nélkül publikusan is feltölthető, de a valódi vendég–személyzet kommunikációhoz a fenti Supabase-projekt kell. Készülékes elfogadási próbát csak a saját telepített példányon jelölj sikeresnek.

## Átadáskori ellenőrzés

Helyi Chromiumban ellenőrizve a mobil navigáció, a négy nyelv, az offline oldal, a Service Worker települése, valamint a jogi és a konfigurálatlan védett oldalak. Helyi teszt háttérrendszerrel, két elkülönített böngészőmunkamenetben ellenőrizve a kód nélküli asztallink, a QR-munkamenet megnyitása, a hívás, az elfogadás, a lezárás, a fizetési preferenciák és a visszavonás felületi folyamata.

A Supabase SQL futtatása, a valódi Realtime, a CDN-ről betöltött QR-könyvtár, a GitHub Pages telepítése, a fizikai eszközök közti próba és a lezárt kijelzős Web Push a saját telepített példányon ellenőrizendő. A forráscsomag átadásakor nem történt GitHub- vagy Supabase-publikálás.