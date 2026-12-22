# Bezpieczeństwo sygnalizacji

Pakiety MQTT są ograniczone do 256 KiB (bufor odbiorczy 512 KiB), oczekujące wiadomości do 64 na kolejkę, a oczekujący kandydaci ICE do 128 na sesję. Niepoprawne ramki są odrzucane albo powodują rozłączenie z brokerem. Wiadomości sygnalizacyjne wymagają poprawnego identyfikatora, typu, obiektu danych i znacznika czasu w granicach 10 minut; powtórzenia z ostatnio widzianymi identyfikatorami są ignorowane. Zbyt duże lub nadmiarowe wiadomości mogą zostać pominięte — w takim przypadku może być potrzebne ponowne połączenie.

Mechanizmy te ograniczają zużycie pamięci i niektóre błędy wejściowe, ale nie gwarantują odporności na zalewanie ruchu. Nie zmieniono formatu kryptograficznego. Klucz sygnalizacji jest wywodzony z identyfikatora urządzenia, więc nie należy traktować go jako tajemnicy przy znajomości ID; bezpieczeństwo uwierzytelnienia i ochronę przed atakami słownikowymi należy poddać niezależnemu przeglądowi. Nie udostępniaj identyfikatora ani kodu osobom nieupoważnionym.

Testy: `node tests/test.js` i `node tests/signal.test.js`. CI kompiluje również natywnego hosta Androida. Testy nie zastępują prób rzeczywistych sesji przez brokery, VPN, NAT ani testów na urządzeniach.

## Dostęp do urządzeń w sieci

Wymaga pełnego dostępu i osobnej zgody. Strona udostępniająca sama sprawdza każdy adres: tylko IPv4 z zakresów prywatnych, z jej własnej podsieci, bez niej samej, bez nazw domenowych; najwyżej 80 połączeń naraz, z oknem 192 KiB na połączenie. Lokalne adresy tunelu nasłuchują tylko na 127.0.0.0/8 komputera osoby pomagającej, ale są dostępne dla innych programów na tym komputerze do końca połączenia.

## Wtyczka na dekodery

Działa bez potwierdzania, dlatego hasło jest losowe i ma 12 znaków (ok. 59 bitów), a po 8 złych próbach logowanie jest blokowane na 10 minut. Hasło leży w `/etc/enigma2/paker-remote.json` (tylko root) i nie jest wysyłane. Domyślnie dostępny jest wyłącznie sam dekoder. Program działa jako root, więc kto zna ID i hasło, dociera do usług dekodera – same usługi (SSH, panel WWW) nadal pytają o swoje hasło, o ile jest ustawione. Zapamiętane hasła w programie na komputer są szyfrowane kontem użytkownika systemu.

## Terminal

Hasła SSH są trzymane w pamięci tylko na czas logowania. Odcisk klucza SSH każdego urządzenia jest zapisywany w danych programu; zmiana wymaga wyraźnej zgody. Dla starszych dekoderów i routerów dopuszczone są też starsze algorytmy (ssh-rsa, SHA-1, CBC), ale na końcu listy, więc nowsze mają pierwszeństwo. Telnet nie szyfruje połączenia – we własnej sieci używaj go tylko, gdy urządzenie nie ma SSH; przez zdalne połączenie Pomocy Zdalnej ruch między urządzeniami jest szyfrowany.
