# LifeMode fejlesztési terv — 2026-12-28

Cél: a lifemode.site tartalmi, automatizálási és monetizálási fejlesztése szisztematikusan, fázisonként, minden fázis végén élő bizonyítékkal. Egy fázis csak akkor kész, ha a nyilvános felületen ellenőrizve van (pipa = rendben, felkiáltójel/X = hiba).

Kiinduló állapot (2026-12-28-i ellenőrzés):
- 76 kereshető tartalom; kategóriaeloszlás: Home & Garden 27, Food & Kitchen 11, Everyday Essentials 10, Health & Wellness 8, Travel 8, Deals 5, Beauty 3, Money 2, Pets 2.
- 6 interaktív eszköz, 4 checklist.
- Napi tartalomrendszer él, puffer 2027-01-10-ig, heti újratöltés hétfőnként.
- Guide-social 5 platformon bizonyított (2026-12-25 kézi 5/5, 2026-12-26 ütemezett 5/5).
- Reset funnel él: free 7-Day Reset → 29/39 USD Paddle checkout.
- Ismert hiba: 2026-12-28-án a mai cikk 10:53-kor még 404 volt, a napi újraépítés késett.

## 0. fázis — Azonnali stabilitás (1 nap)

1. A 2026-12-28-i cikk élesítése és visszaellenőrzése élő URL-en.
2. Napi publikálás-ellenőrzés: minden reggel automatikus ellenőrzés, hogy a mai cikk él-e (HTTP 200 + szerepel a search.json-ben); ha nem, riasztás és újraépítés indítása.
3. Uptime- és méretfigyelés: lifemode.site és reset.lifemode.site elérhetősége és oldal mérete heti ellenőrzésben (a 2026-12-27-i 6,7 MB-os landing esete miatt).
Bizonyíték: mai cikk élő, ellenőrző futás jelentése pipa.

## 1. fázis — Funnel szűk keresztmetszet (2–3 nap)

1. Reset CTA minden releváns cikkbe (Health, Everyday, Home, Money kategóriák), UTM-paraméterekkel, egységes komponenssel.
2. Oldal-szintű e-mail feliratkozó sáv (free 7-Day Reset), Sender bekötéssel, double opt-innel.
3. Money cikkekbe Complete/Money Reset CTA.
4. Kattintásmérés: CTA-kattintások és feliratkozások heti jelentésben.
Bizonyíték: élő cikkeken CTA látható, tesztfeliratkozás megérkezik, kattintás mérhető.

## 2. fázis — Tartalmi egyensúly és klaszterek (2–4 hét, napi rendszerbe építve)

1. Money klaszter: pillér oldal + heti 2 money cikk a kalendáriumban, belső linkekkel a Money Reset felé.
2. Beauty és Pets kategória feltöltése heti 1–1 cikkel, amíg el nem érik a 8–10 cikket.
3. Reset klaszter pillér oldal, meglévő cikkek belső linkelése.
4. Régi/szezonális cikkek frissítési sor: frissítési dátum, új kép, belső linkek, újraposztolás Pinteresten.
5. Kategóriánként 1 ingyenes checklist lead magnetként.
6. Szerzői profil és „frissítve” dátum a cikkeken; egészségügyi/pénzügyi cikkeken forrásmegjelölés.
Bizonyíték: kategóriaeloszlás mérhetően javul, klaszter oldalak élnek, frissített cikkek újraposztolva.

## 3. fázis — Automatizálás mélyítése (1 hét, párhuzamosan a 2. fázissal)

1. Tokenlejárat-figyelés Pinterest (fő + Everyday) és Threads tokenekre, riasztással lejárat előtt 7 nappal.
2. Instagram-duplikátum pinek kezelése: döntés után vagy auto-publikálás leállítása, vagy automatikus linkjavítás.
3. Heti link- és képellenőrző: törött belső/affiliate linkek, túl nagy képek jelentése.
4. Cikkenként 2–3 pin-változat (cím + kép) automatikus generálása és ütemezése.
5. Heti összefoglaló jelentés: forgalom, legjobb cikkek, CTA-kattintások, feliratkozások, social eredmények, hibák felkiáltójellel.
Bizonyíték: ellenőrző futások jelentései, duplikátum-probléma megszűnése bizonyítva új pinen.

## 4. fázis — Monetizálás bővítése (a 1–2. fázis után)

1. Affiliate Picks bővítése Reset/Money témához illő, kutatott termékekkel, árral és linkkel, disclosure megtartásával.
2. Következő saját mini csomag kategóriaválasztása a forgalmi és feliratkozási adatok alapján.
3. AdSense csak bizonyított forgalom után, külön döntéssel; addig csak verifikációs tag marad.
4. Szponzorált tartalom csak elérésnövekedés után.
Bizonyíték: affiliate kattintások mérhetők, első affiliate bevétel vagy annak hiánya őszintén jelentve.

## Szabályok minden fázisra

- Éles kódmódosítás, deployment és publikálás csak jóváhagyással.
- Tiltott helyi fájlok (a felhasználó Windows-repójában commitolatlan social fájlok) nem módosulnak a másolatban.
- Minden cikkhez egyedi, témához keresett kép.
- „Kész” csak élő, nyilvános felületen ellenőrzött állapotra mondható.
- Heti jelentés hétfőnként: mi készült el, mi a bizonyíték, mi a következő lépés.
