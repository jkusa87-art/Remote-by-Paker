## Remote by Paker 1.9.8

- Dekodery: panel OSCam lub NCam otwiera się także przez połączenie zdalne i ma własny przycisk obok „Panel WWW”. Numer portu program odczytuje z dekodera, więc może być dowolny.
- Urządzenia w sieci: ponad 250 popularnych portów (komputery, drukarki, NAS, kamery, routery) otwiera się od razu, a każdy inny port TCP można wpisać jako `adres:port`.
- Enigma2: nowa, wyraźna ikona w menu wtyczek. ID, hasło i ustawienia dekodera zostają bez zmian.
- Do działania OSCama wystarczy nowa wersja programu u osoby pomagającej; wtyczki na dekoderze nie trzeba aktualizować.

## English

- Receivers: the OSCam or NCam panel now opens over a remote connection too and has its own button next to “Web panel”. Its port is read from the receiver, so any port works.
- Devices on the network: over 250 common ports (computers, printers, NAS, cameras, routers) open at once, and any other TCP port can be entered as `address:port`.
- Enigma2: a new, clear icon in the plugin menu. The receiver’s ID, password and settings are kept.
- For OSCam only the helper’s app needs updating; the receiver plugin does not.

Verified with automated tests and a simulated receiver; not yet verified on a physical receiver.
