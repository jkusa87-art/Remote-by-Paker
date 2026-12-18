# Bezpieczeństwo sygnalizacji

Pakiety MQTT są ograniczone do 256 KiB (bufor odbiorczy 512 KiB), oczekujące wiadomości do 64 na kolejkę, a oczekujący kandydaci ICE do 128 na sesję. Niepoprawne ramki są odrzucane albo powodują rozłączenie z brokerem. Wiadomości sygnalizacyjne wymagają poprawnego identyfikatora, typu, obiektu danych i znacznika czasu w granicach 10 minut; powtórzenia z ostatnio widzianymi identyfikatorami są ignorowane. Zbyt duże lub nadmiarowe wiadomości mogą zostać pominięte — w takim przypadku może być potrzebne ponowne połączenie.

Mechanizmy te ograniczają zużycie pamięci i niektóre błędy wejściowe, ale nie gwarantują odporności na zalewanie ruchu. Nie zmieniono formatu kryptograficznego. Klucz sygnalizacji jest wywodzony z identyfikatora urządzenia, więc nie należy traktować go jako tajemnicy przy znajomości ID; bezpieczeństwo uwierzytelnienia i ochronę przed atakami słownikowymi należy poddać niezależnemu przeglądowi. Nie udostępniaj identyfikatora ani kodu osobom nieupoważnionym.

Testy: `node tests/test.js` i `node tests/signal.test.js`. CI kompiluje również natywnego hosta Androida. Testy nie zastępują prób rzeczywistych sesji przez brokery, VPN, NAT ani testów na urządzeniach.
