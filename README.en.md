# Remote Help by Paker — connect and help

Remote assistance from the Paker family. Connects computers, phones and Android TVs: one person shares their **ID and password** (or shows a **QR code**), the other connects, and the first one **accepts and picks the access level**. No account, free. [Polski](README.md)

| Version | Folder | What it does |
|---|---|---|
| Windows | `desktop/` (Electron) | shares the screen with control and connects to others |
| Linux (AppImage) | `desktop/` | same; control through `xdotool` (X11) |
| Android and Android TV | `android/` | shares the screen (touch control through an accessibility service) and connects to others |
| Browser | `web/` | connects to others; can only show its own screen (no control) |

## Access levels
- **View only** — sees the screen, can't click.
- **Control** — mouse, keyboard, clipboard (Android: tap, swipe, type, Back/Home).
- **Full access** — plus file transfer, installed programs with uninstall, system settings, Task Manager, lock, restart and **blanking the screen** (Windows: the monitor goes black while the helper still sees the desktop; the person at the computer always gets an *Unblank* / *Disconnect* bar and the **Ctrl+Alt+Shift+U** shortcut).

The level can be changed during the session and the connection can be ended at any time.

## Devices on the network
The other person's phone, Android TV or computer can act as a gateway to their home network. With full access, the helper (computer version) clicks the network icon and the other person taps **I agree** – nothing to type. The app finds devices (Enigma2 receivers such as Zgemma are recognised by name) and opens their web panel, SSH, FTP or remote desktop at a local `127.77.x.y` address. Nothing is installed on the receiver. Only private addresses on the same network are reachable; access can be withdrawn at any time and ends with the connection.

## Enigma2 receiver plugin
`enigma/` runs on Zgemma and other Enigma2 receivers (ARM and MIPS). The receiver gets a permanent ID and password, starts on boot and can be reached without a phone, computer or port forwarding. Install it with **Install the plugin on the receiver** in the built-in terminal, or with `Remote-Enigma2.ipk` from the release. On the TV (Menu › Plugins) you see the ID, password and status; the remote control can turn access off, change the password or add other network devices (by default only the receiver is reachable). Connections are announced on the TV. Reflashing the image removes the plugin.

## SSH and Telnet terminal
Built into the computer version. For a remote receiver use **Terminal** in the device list; for devices on your own network use **SSH and Telnet terminal** in the main window. Device keys are remembered and a change triggers a warning; passwords are never stored.

## Calls and scam protection
Text chat, file transfer both ways, **voice and video calls** during a session. When a banking/payment/crypto site or app is in front on the shared device, the helper instantly loses picture and control, screen blanking is switched off and the person at the device gets a warning with a **Disconnect** button. Chat messages with words like “BLIK”, “transfer”, “money”, “SMS code” are shown with a warning.

## Security
Peer-to-peer WebRTC (DTLS-SRTP). The signalling server (public MQTT brokers (EMQX, HiveMQ) by default, configurable) only matches IDs. The password is never sent: an HMAC-SHA256 challenge bound to both sides' DTLS fingerprints proves it. Every connection needs consent at the device unless unattended access with a permanent password is turned on there.

## Limits
Windows: elevated windows and UAC prompts can't be controlled remotely; Ctrl+Alt+Del isn't sent. Android: control needs the accessibility service; Android asks for screen-recording consent for each connection; no screen blanking or clipboard. A strict NAT may need your own TURN server.

## Build
`cd desktop && npm install && npm start` · `./sync.sh && cd android && gradle assembleDebug` · `node tests/test.js` · release: push tag `vX.Y.Z`.

License: GNU GPL v3. Author: pakersoft.com.
