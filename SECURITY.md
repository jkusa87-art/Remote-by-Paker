# Bezpieczeństwo sygnalizacji

Pakiety MQTT są ograniczone do 256 KiB (bufor odbiorczy 512 KiB), oczekujące wiadomości do 64 na kolejkę, a oczekujący kandydaci ICE do 128 na sesję. Niepoprawne ramki są odrzucane albo powodują rozłączenie z brokerem. Wiadomości sygnalizacyjne wymagają poprawnego identyfikatora, typu, obiektu danych i znacznika czasu w granicach 10 minut; powtórzenia z ostatnio widzianymi identyfikatorami są ignorowane. Zbyt duże lub nadmiarowe wiadomości mogą zostać pominięte — w takim przypadku może być potrzebne ponowne połączenie.

Mechanizmy te ograniczają zużycie pamięci i niektóre błędy wejściowe, ale nie gwarantują odporności na zalewanie ruchu. Nie zmieniono formatu kryptograficznego. Klucz sygnalizacji jest wywodzony z identyfikatora urządzenia, więc nie należy traktować go jako tajemnicy przy znajomości ID; bezpieczeństwo uwierzytelnienia i ochronę przed atakami słownikowymi należy poddać niezależnemu przeglądowi. Nie udostępniaj identyfikatora ani kodu osobom nieupoważnionym.

Testy: `node tests/test.js` i `node tests/signal.test.js`. CI kompiluje również natywnego hosta Androida. Testy nie zastępują prób rzeczywistych sesji przez brokery, VPN, NAT ani testów na urządzeniach.

## Dostęp do urządzeń w sieci

Wymaga pełnego dostępu i osobnej zgody. Strona udostępniająca sama sprawdza każdy adres: tylko IPv4 z zakresów prywatnych, z jej własnej podsieci, bez niej samej, bez nazw domenowych; najwyżej 80 połączeń naraz, z oknem 192 KiB na połączenie. Lokalne adresy tunelu nasłuchują tylko na 127.0.0.0/8 komputera osoby pomagającej, ale są dostępne dla innych programów na tym komputerze do końca połączenia.

## Wtyczka na dekodery

Działa bez potwierdzania, dlatego hasło jest losowe i ma 12 znaków (ok. 59 bitów), a po 8 złych próbach logowanie jest blokowane na 10 minut. Hasło leży w `/etc/enigma2/paker-remote.json` (tylko root) i nie jest wysyłane. Domyślnie dostępny jest wyłącznie sam dekoder. Program działa jako root, więc kto zna ID i hasło, dociera do usług dekodera – same usługi (SSH, panel WWW) nadal pytają o swoje hasło, o ile jest ustawione. Zapamiętane hasła w programie na komputer są szyfrowane kontem użytkownika systemu.

## Moje komputery (konto Google)

Konto Google jest tylko skrzynką na zaszyfrowane pliki (ukryty folder programu na Dysku, zakres `drive.appdata`). O dostępie decyduje losowy klucz sieci (256 bitów), którego Google nie zna; hasło do komputera to HMAC tego klucza i ID, sprawdzane tym samym wyzwaniem co zwykłe hasło. Przejęcie samego konta Google nie daje dostępu do komputerów – pozwala najwyżej usunąć pliki i wylogować urządzenia.

- Nowe urządzenie pokazuje losowy kod (12 znaków), a właściciel przepisuje go na zaufanym urządzeniu; klucz sieci jest nim szyfrowany (PBKDF2-SHA256, 310 000 iteracji, AES-GCM). Kod awaryjny ma 24 znaki.
- Usunięcie urządzenia losuje nowy klucz i nowy kod awaryjny; pozostałe urządzenia odbierają klucz przez ECDH P-256. Komputer wyłączony w tym czasie pobiera nowy klucz po starcie – do tej chwili zna tylko stary. Jeśli zmianę zrobiło urządzenie dodane podczas jego nieobecności, komputer nie może jej sprawdzić i wylogowuje się.
- Gdy logowanie Google wygaśnie, komputer nadal przyjmuje własne urządzenia, ale nie dowie się o usunięciu innych, dopóki nie zalogujesz się ponownie.
- Podczas trwającego połączenia nie da się zalogować, włączyć stałego dostępu ani zatwierdzić urządzenia.
- Przy pełnym dostępie własne urządzenia mają też dostęp do urządzeń w sieci bez osobnego pytania.
- Klucz i token są szyfrowane kontem użytkownika systemu (DPAPI, Pęk kluczy, libsecret, Android Keystore). Kto ma odblokowane zaufane urządzenie, ten ma dostęp – chroni przed tym opcjonalny kod z aplikacji (TOTP), którego sekret zna tylko dany komputer.

## Terminal

Hasła SSH są trzymane w pamięci tylko na czas logowania. Odcisk klucza SSH każdego urządzenia jest zapisywany w danych programu; zmiana wymaga wyraźnej zgody. Dla starszych dekoderów i routerów dopuszczone są też starsze algorytmy (ssh-rsa, SHA-1, CBC), ale na końcu listy, więc nowsze mają pierwszeństwo. Telnet nie szyfruje połączenia – we własnej sieci używaj go tylko, gdy urządzenie nie ma SSH; przez zdalne połączenie Pomocy Zdalnej ruch między urządzeniami jest szyfrowany.
