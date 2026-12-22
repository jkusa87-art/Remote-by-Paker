# Pomoc Zdalna by Paker / Remote Help by Paker — połącz się i pomóż

Program do pomocy zdalnej z rodziny Paker. Łączy komputery, telefony i telewizory z Androidem: jedna osoba podaje swoje **ID i hasło** (albo pokazuje **kod QR**), druga się łączy, a pierwsza **akceptuje połączenie i wybiera poziom dostępu**. Bez konta i bez opłat. [English](README.en.md)

| Wersja | Folder | Co umie |
|---|---|---|
| Windows | `desktop/` (Electron) | udostępnia ekran ze sterowaniem i łączy się z innymi |
| Linux (AppImage) | `desktop/` | to samo; sterowanie przez `xdotool` (X11) |
| macOS (Apple Silicon i Intel) | `desktop/` | łączy się z innymi; własny ekran pokazuje bez sterowania |
| Android i Android TV | `android/` | udostępnia ekran (sterowanie dotykiem przez usługę ułatwień dostępu) i łączy się z innymi |
| Dekodery Enigma2 (Zgemma i inne) | `enigma/` | udostępnia panel WWW, SSH, FTP i strumienie dekodera (bez obrazu ekranu) |
| Przeglądarka | `web/` | łączy się z innymi; własny ekran może tylko pokazać (bez sterowania) |

## Jak to działa
1. Osoba, która potrzebuje pomocy, otwiera program i podaje **ID** (9 cyfr) i **hasło jednorazowe** — albo pokazuje **kod QR**.
2. Osoba pomagająca wpisuje ID i hasło (albo skanuje kod aparatem telefonu lub przyciskiem „Zeskanuj kod QR”) i wybiera, o jaki dostęp prosi.
3. Na urządzeniu pomocy pojawia się okno z prośbą. Można odrzucić albo zaakceptować i wybrać poziom:
   - **Tylko podgląd** — widzi ekran, niczego nie kliknie,
   - **Sterowanie** — mysz, klawiatura, schowek (na Androidzie: dotyk, przesuwanie, pisanie, Wstecz/Ekran główny),
   - **Pełny dostęp** — do tego przesyłanie plików, lista programów z odinstalowaniem, ustawienia systemu, Menedżer zadań, blokada, ponowne uruchomienie i **zasłonięcie ekranu**.
4. Poziom można zmienić w trakcie, a połączenie zakończyć w każdej chwili (przycisk w programie, pasek u góry ekranu na Windows, powiadomienie na Androidzie).

**Zasłonięcie ekranu (Windows):** osoba pomagająca może wygasić monitor drugiej osoby, a sama nadal widzi pulpit (np. gdy loguje się do swoich kont albo wpisuje hasło). Osoba przy komputerze widzi komunikat i pasek z przyciskami **Odsłoń ekran** i **Rozłącz**, a skrót **Ctrl+Alt+Shift+U** zawsze odsłania ekran.

**Urządzenia w sieci (dekoder, router, inny komputer):** telefon, telewizor z Androidem albo komputer drugiej osoby może być bramą do jej sieci domowej. Osoba pomagająca (w programie na komputer, przy pełnym dostępie) klika ikonę sieci na pasku, a druga osoba potwierdza to jednym przyciskiem **Zgadzam się** – niczego nie wpisuje. Program znajduje urządzenia (dekodery z Enigma2, np. Zgemma, rozpoznaje z nazwy) i otwiera ich panel WWW, SSH, FTP lub pulpit zdalny pod lokalnym adresem `127.77.x.y`. Na dekoderze nic się nie instaluje. Dostęp obejmuje tylko prywatne adresy z tej samej sieci, można go cofnąć w każdej chwili i znika po rozłączeniu. Dla własnych urządzeń można w ustawieniach włączyć dostęp bez pytania (stałe hasło).

**Wtyczka na dekodery Enigma2 (`enigma/`):** działa na Zgemmie i innych dekoderach z Enigma2 (procesory ARM i MIPS). Dekoder ma stałe ID i hasło, sam startuje po włączeniu i łączy się bez telefonu, komputera i przekierowania portów. Instalacja: przycisk **Zainstaluj wtyczkę na dekoderze** w terminalu programu albo pakiet `Remote-Enigma2.ipk` z wydania. Na telewizorze (Menu › Wtyczki) widać ID, hasło i stan; pilotem można wyłączyć dostęp, zmienić hasło i dołączyć inne urządzenia z sieci (domyślnie dostępny jest tylko dekoder). Połączenie jest pokazywane na ekranie telewizora.

**Terminal SSH i Telnet (program na komputer):** wbudowany, bez PuTTY i innych programów. Dla zdalnego dekodera otwiera się przyciskiem **Terminal** na liście urządzeń, a dla urządzeń we własnej sieci – przyciskiem **Terminal SSH i Telnet** w głównym oknie. Kopiowanie: zaznacz i Ctrl+C (lub prawy przycisk), wklejanie: Ctrl+V. Program pamięta klucz każdego urządzenia i ostrzega, gdy się zmieni; hasła nie są zapisywane. Stąd też jednym przyciskiem instaluje się wtyczkę na dekoderze.

**Rozmowy:** czat tekstowy, przesyłanie plików w obie strony, **rozmowa głosowa** i **rozmowa wideo** w trakcie połączenia (każda strona może zadzwonić, druga odbiera albo odrzuca). Na Androidzie po stronie udostępniającej – rozmowa głosowa.

**Ochrona przed oszustwami:** gdy na udostępnianym urządzeniu jest na wierzchu strona lub aplikacja finansowa (bank, BLIK, płatności, przelewy, kryptowaluty – lista w `shared/guard.js`), osoba pomagająca natychmiast traci obraz i sterowanie, zasłonięcie ekranu wyłącza się, a osoba przy urządzeniu widzi ostrzeżenie z przyciskiem **Rozłącz**. Obraz wraca sam po zamknięciu strony; pokazać go wcześniej można dopiero po 10 sekundach namysłu. Wiadomości na czacie ze słowami typu „BLIK”, „przelew”, „pieniądze”, „kod z SMS” wyświetlają się z ostrzeżeniem. Na Windows sprawdzane są tytuły widocznych okien, na Androidzie aplikacje i adresy w przeglądarkach (przez usługę ułatwień dostępu).

**Inne funkcje:** kilka monitorów, pełny ekran, klawisze specjalne (Win, Alt+Tab, Ctrl+Shift+Esc…), wysyłanie tekstu, ostatnie połączenia (3 widoczne, reszta pod „Pokaż więcej”), stałe hasło i dostęp bez potwierdzania (dla własnego komputera lub telewizora), uruchamianie z Windows, pilot telewizora jako mysz (strzałki + OK), sterowanie z telefonu dotykiem (stuknięcie = klik, przytrzymanie = prawy klik, dwa palce = przewijanie).

**Języki (14):** polski, angielski, niemiecki, francuski, hiszpański, włoski, portugalski, niderlandzki, czeski, słowacki, ukraiński, rosyjski, turecki, chiński. Motyw: jak w systemie / jasny / ciemny.

## Bezpieczeństwo
- Obraz i polecenia idą bezpośrednio między urządzeniami (WebRTC, szyfrowanie DTLS-SRTP). Wiadomości łączące idą przez publiczne brokery MQTT (EMQX i HiveMQ naraz), zaszyfrowane i pod skrótem ID.
- Hasło nigdy nie jest wysyłane: sprawdza je wyzwanie HMAC-SHA256 powiązane z odciskami certyfikatów obu stron, więc serwer pośredniczący nie może się podszyć.
- Każde połączenie wymaga zgody osoby przy urządzeniu (chyba że sama włączy dostęp bez potwierdzania ze stałym hasłem). Po złym haśle hasło jednorazowe zmienia się samo, a po wielu próbach połączenia są blokowane na 10 minut.
- W oknie zgody jest ostrzeżenie: bank, policja ani urząd nie proszą o zdalny dostęp.
- W ustawieniach można podać własny broker MQTT (wss://…) i serwer TURN.

## Ograniczenia
- Windows: nie da się sterować oknami uruchomionymi jako administrator ani oknem zgody UAC (tak działa zabezpieczenie Windows) — takie okno musi potwierdzić osoba przy komputerze. Ctrl+Alt+Del nie jest przesyłane.
- Android: sterowanie wymaga włączenia usługi ułatwień dostępu „Pomoc Zdalna by Paker”. Android pyta o zgodę na nagrywanie ekranu przy każdym połączeniu (na Androidzie 14+ zawsze). Zasłonięcie ekranu i schowek nie są dostępne. Na telewizorze aplikacje sterowane wyłącznie pilotem mogą nie reagować na dotknięcia.
- Za bardzo restrykcyjnym NAT-em połączenie bezpośrednie może się nie udać — wtedy pomaga własny serwer TURN (Ustawienia › Zaawansowane).

- Urządzenia w sieci: urządzenie pośredniczące musi być w Wi-Fi lub na kablu w tej samej sieci co dekoder. Na macOS i Linuksie adres FTP jest kopiowany do schowka zamiast otwierania programu.

- Dekoder: nowy obraz systemu (flash) usuwa wtyczkę. Pierwsza instalacja wymaga dostępu do SSH dekodera i jego hasła.

## Uruchomienie i budowanie
- Komputer: `cd desktop && npm install && npm start` (na Windows najpierw zbuduj `helper/PakerInput.exe` z `PakerInput.cs`, jak w workflow)
- Strona: `./sync.sh` i serwuj folder `web/` (https)
- Android: `./sync.sh && cd android && gradle assembleDebug` (JDK 17 + Android SDK)
- Testy: `node tests/test.js`, `node tests/signal.test.js`, `sudo node tests/lan.test.js`, `cd desktop && npm install && cd .. && node tests/term.test.js`, `cd enigma && go test .`
- Wtyczka na dekodery: `enigma/build.sh 1.5.0` → `enigma/dist/paker-remote.ipk`
- Tłumaczenia: `i18n/*.txt` → `python3 tools/gen-i18n.py`; teksty Androida: `tools/android-strings.py`; instalator: `tools/gen-nsi.py`
- Ikona i animacja: `python3 art/icon.py`

Po zmianie czegokolwiek w `shared/` uruchom `./sync.sh`.

## Wydanie
Tag `vX.Y.Z` (albo gałąź `wydaj-vX.Y.Z`) uruchamia workflow `Release`: `Remote-Windows.exe` (instalator NSIS), `Remote-Android.apk`, `Remote-Linux.AppImage`, `Remote-macOS-AppleSilicon.dmg`, `Remote-macOS-Intel.dmg`. Strona w przeglądarce: https://jkusa87-art.github.io/Remote-by-Paker/

## Licencja
GNU GPL v3 — zob. `LICENSE.txt`. Autor: pakersoft.com.
