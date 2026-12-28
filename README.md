# TramStats

Osobní tramvajová evidence. Aktivní aplikace: PHP, MariaDB a JavaScript. Produkční konfigurace je předmětem F8.

## Aktuální rozsah

Živé části:

- **Směny**
- **Seznam směn** (`/smeny/`) a **detail směny** (`/smena/{yyyymmdd}/`)
- **Vozy** (`/vozy/`)
- **Detail vozu** (`/vuz/{evc}/`)
- **Statistiky** (`/statistiky/`) – sedm tematických sekcí a úvodní přehled; období rok, měsíc, celá historie a vlastní rozsah; srovnávání období, měsíční přiblížení, přehledy linek a vozů

Další entity a detailnější analytika se budou rozšiřovat nad současnou datovou a doménovou vrstvou. Statistiky vycházejí ze stejných read-only dat jako ostatní stránky; chybějící rozpad kilometrů po linkách se neodhaduje.

## Spuštění

Bez buildu frontendové části. Lokálně je nutné PHP a MariaDB; router `backend/router.php` obsluhuje `/tramstats/`. Statický HTTP server bez PHP není podporován.

## Data

Jediným runtime zdrojem je MariaDB přes PHP API `/tramstats/api/`.

Tok dat:

`MariaDB → PHP API → assets/data.js → doménové vrstvy → UI`

Frontend načítá základní tabulky `shifts`, `shift_parts`, `shift_part_lines`, `vehicles`, `depots`, `lines`, `shift_types` a navíc fotografické tabulky `photos`, `photo_variants`, `shift_photos`, `shift_part_photos`, `vehicle_photos` přes stejné read-only API. Případná nedostupnost fotografických endpointů neblokuje zobrazení směn.

`assets/data.js` normalizuje relační data do lehkého view modelu. Odpovědi s evidencí se neukládají do `sessionStorage`; při nedostupnosti API se nepoužívá starý statický snapshot.

## Doménová logika směn

Společná pravidla jsou v `assets/shift-domain.js`. Dashboard, Směny a detail směny používají stejnou implementaci pro:

- bloky směny,
- `split_seq` u šejdru,
- rozsah a délku směny,
- přechod přes půlnoc,
- agregaci výkonů,
- Zálohu (`Z`),
- Cvičnou jízdu (`73`),
- skrytí `MJ` a `JP` v kompaktním přehledu,
- slučování linek stejného kurzu.

## Doménová logika vozů

`assets/vehicle-domain.js` je společný zdroj pro seznam i detail vozů.

- výskyt vozu je nyní jeden doložený výskyt v `ShiftPart`,
- u soupravy se stejná osobní kilometráž části vztahuje k oběma skutečně přítomným vozům,
- počet jízd, km a čas se agregují celkem i po letech,
- roky bez výskytu se nezobrazují,
- historie detailu vozu je řazena od nejnovějšího záznamu a dělena tyrkysovým předělem podle roku,
- family (`T3`, `14T`, `15T`, `KT`, `52T`…) je primární zobrazovaný typ; konkrétní subtype zůstává v databázi.

### Fotografie
Nový lokální fotografický modul používá MariaDB a autorizované souborové URL. Historické manifesty a snapshoty již nejsou zdrojem runtime dat. Čtyři historické JPG v repozitáři byly určeny k odstranění bez migrace (F7.7).

Fotografie lze navázat nezávisle na směnu (`shift_photos`), její část (`shift_part_photos`) i viditelný vůz (`vehicle_photos`). `assets/data.js` relace normalizuje, `assets/photo-gallery.js/.css` vykreslují společnou galerii.

- pokud pro směnu/vůz není fotografie, galerie ani placeholder se nezobrazuje,
- pokud fotografie existují, detail může zobrazit galerii,
- ikona fotografie u konkrétního výskytu vozu má v galerii aktivovat fotografii navázanou na danou `ShiftPart`, nikoli otevřít jinou stránku,
- kliknutí mimo foto ikonu na řádek historie vozu vede na detail příslušné směny.

## Struktura UI

- `index.html` — přesměrování na přehled směn
- `smeny/index.html` + `assets/shifts-page.js/.css` — Směny
- `assets/shift-detail.js/.css` — dynamický detail směny
- `vozy/index.html` + `assets/vehicles-page.js/.css` — seznam vozů
- `assets/vehicle-detail.js/.css` — dynamický detail vozu
- `assets/shift-domain.js` — společná logika směn
- `assets/vehicle-domain.js` — společná agregace vozů
- `assets/shifts-date-range.js/.css` — datumový filtr Směn
- `assets/app.js` — společný runtime přehledu a seznamů
- `assets/app.css` — tokeny, základní styly, obálka stránky a navigace
- `assets/components.css` — panely, karty, ovládací prvky, metriky, grafové stopy, odkazy, stavové hlášky a patička
- `assets/shared.js` — společná navigace, patička a značení neúplných souhrnů
- `statistiky/index.html` + `assets/statistics.js/.css` — statistický dashboard a sedm tematických pohledů

CSS stránek určuje jejich vlastní mřížky a rozložení. Sdílenou komponentu zapoj třídou v šabloně nebo rendereru a případnou odchylku vyjádři parametrem, například `--panel-padding`. Odsazení, typografie a barvy mají společné hodnoty v `app.css`. Navigace přepíná při 650 CSS px, hranice jednotlivých mřížek vycházejí z jejich obsahu.

Dynamické detaily směn a vozů směruje PHP router na společnou šablonu `404.html`. Historická statická kopie šablony není aktivní cestou v PHP aplikaci.

Při změně JS nebo CSS aktualizuj `?v=` pro daný soubor ve všech HTML šablonách. Příkaz `node scripts/check.mjs` kontroluje shodu verzí a existenci odkazovaných souborů.

## Kontrola

Základní regresní kontrola:

`node scripts/check.mjs`

Test hlídá relační normalizaci, doménovou logiku směn a vozů a přítomnost aktuálních runtime modulů.


## Navigace a úplnost souhrnů

Seznamy uchovávají filtry, hledání, počet načtených řádků a pozici v rámci relace prohlížeče. Zablokované sessionStorage nebrání používání webu.

Neznámé km a časy se zobrazují jako `—`; částečně známé součty jako `≥ hodnota`. Skutečná nula zůstává nulou. Dashboard u neúplných souhrnů neukazuje číselný trend a extrémy vybírá jen z úplných hodnot. Počet výskytů vozu znamená počet částí výkonu, nikoli počet směn.

## Mapa aplikace (F7.7)

Hlavní menu (desktop i mobil):

1. **Směny** – filtry, seznam a detail jednotlivé směny (`/smena/YYYYMMDD/`).
2. **Vozy** – katalog evidovaných tramvají a detail každého vozu (`/vuz/EVČ/`).
3. **Kalendář** – skutečné směny a podle oprávnění plán.
4. **Statistiky** – souhrn a tematické podsekce; výchozí posledních 30 dní.
5. **Správa** – pouze administrátor.

Statistiky (`/statistiky/`) mají přehled, směny, linky, vozy, kilometry, čas, vozovny a rekordy. Časové filtry: rok, měsíc, celá historie nebo vlastní interval. Detail linky je zatím součástí statistik, například `/statistiky/?tab=lines&period=all&line=3`; nejde o oddělenou entitní stránku. Samostatné stránky pro katalog linek a katalog vozoven zatím neexistují. Statistiky nepředpokládají chybějící km, nesčítají soupravy dvakrát do osobních kilometrů a nezahrnují aktuální neuzavřený den ani budoucí směny.

### Propojení

- Směny → statistiky směn; detail směny → statistiky příslušného roku a linky; evidenční číslo → detail vozu.
- Vozy → statistiky vozů; detail vozu → jeho historie směn, statistiky vozů a rekordy.
- Statistiky → seznam směn, katalog vozů; linky → detail linky a jeho doložené směny; žebříček vozů → detail vozu.
- Všechny stránky používají jednu sdílenou hlavičku, menu a patičku.

### Známá omezení

- Veřejná verze je pouze ke čtení; BP a plánované směny jsou neveřejné.
- Zápisy povoluje pouze oprávněný administrátor přes specializované editory.
- Rozsáhlejší analytika (např. porovnání více linek vedle sebe či samostatné nehodové statistiky) není implementována.
- Před vydáním je nutné ověřit produkční vykreslení na skutečných datech a spustit `node scripts/check.mjs` v běžném Node prostředí.

## F7.7

Servisní editor a generické zápisové akce byly odstraněny; vyhrazené editory, import a číselníky zůstávají. Veřejná evidence vyžaduje minulý den nástupu a ukončené části směny v časové zóně Europe/Prague. Historická tabulka `planned_shifts` zůstává beze změny. Regrese: `php scripts/test-public-policy.php`, `php scripts/test-public-policy-db.php` (pouze `tramstats_test`) a `scripts/test-local.ps1 -PhotoLocation`.


## TramStats 1.3 regression baseline

Branch `tramstats-1.3`; production unchanged until local acceptance. CI uses PHP 8.5, Node 22, MariaDB 10.11, disposable `tramstats_test` and isolated photo storage. Six required jobs cover syntax, frontend/PHP regressions, database and HTTP integration. Frontend suites: `node scripts/check.mjs routes` (also dashboard, list, detail, statistics), plus `node scripts/test-f77-data.mjs`. Windows: `powershell -ExecutionPolicy Bypass -File scripts/test-local.ps1` with XAMPP and Node installed; recreates only `tramstats_test`. Legacy photo switches are compatibility-only. Actual PID cache readiness: `php scripts/test-photo-location.php --require-pid-cache`. All application HTML entrypoints use asset version `ts13a2`; bump consistently when changing assets. Browser/Apache acceptance remains separate from CI. Approved navigation: vehicle detail retains own statistics; global statistics accessible through main menu. Audit: https://github.com/anlexcz/tramstats/issues/5.
