# Remote Help and Access by Paker / Pomoc i Dostęp Zdalny by Paker

## Polski
1. Uruchom dodatek i włącz „Pokaż na pasku bocznym”.
2. Otwórz jego stronę. Zobaczysz ID, hasło i kod QR.
3. Na telefonie z Androidem zainstaluj **Pomoc i Dostęp Zdalny by Paker** (PakerSoft.com) i zeskanuj w niej kod QR.
4. Zaloguj się do Home Assistanta jak zwykle.

- Połączenie jest szyfrowane i idzie prosto między telefonem a domem. Nie trzeba przekierowywać portów ani zakładać konta.
- Domyślnie z zewnątrz widać tylko Home Assistanta. Inne urządzenia w domu włącza się osobno na stronie dodatku.
- Nadal obowiązuje logowanie do Home Assistanta. ID, hasło i kod QR trzymaj dla siebie.
- Home Assistant widzi te połączenia jako `127.0.0.1`. Nie wpisuj tego adresu do `trusted_networks`, bo wejście byłoby bez hasła.
- Gdy bezpośrednie połączenie się nie udaje (niektóre sieci komórkowe), pomaga własny serwer TURN w konfiguracji dodatku.

## English
1. Start the add-on and turn on “Show in sidebar”.
2. Open its page to see the ID, password and QR code.
3. Install **Remote Help and Access by Paker** (PakerSoft.com) on your Android phone and scan the QR code with it.
4. Sign in to Home Assistant as usual.

- The connection is encrypted and goes directly between the phone and your home. No port forwarding, no account.
- By default only Home Assistant is reachable. Other devices at home are switched on separately on the add-on page.
- Signing in to Home Assistant is still required. Keep the ID, password and QR code private.
- Home Assistant sees these connections as `127.0.0.1`. Do not add that address to `trusted_networks`, or access would need no password.
- If a direct connection is not possible (some mobile networks), set your own TURN server in the add-on configuration.
