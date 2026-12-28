; Instalator „Remote Help by Paker” (Pomoc Zdalna by Paker) – NSIS 3, kodowanie UTF-8 z BOM
; Plik generowany: tools/gen-nsi.py z tools/remote.nsi.in
Unicode true
ManifestDPIAware true
!define APPNAME "Remote Help by Paker"
!define EXE "Remote Help by Paker.exe"
!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!ifndef SRCDIR
  !define SRCDIR "..\dist\win-unpacked"
!endif
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\PakerRemote"

!ifdef LEGACY ; 32 bity, Windows 7 i nowsze
OutFile "Remote-Windows7.exe"
InstallDir "$PROGRAMFILES32\Remote Help by Paker"
!else
OutFile "Remote-Setup-${VERSION}.exe"
InstallDir "$PROGRAMFILES64\Remote Help by Paker"
!endif
InstallDirRegKey HKLM "${UNINSTKEY}" "InstallLocation"
RequestExecutionLevel admin
SetCompressor /SOLID lzma
SetCompressorDictSize 64
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "FileDescription" "Instalator ${APPNAME}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Copyright © 2026 PakerSoft (pakersoft.com) – licencja GPL v3"
VIAddVersionKey "CompanyName" "Paker"

!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!ifdef LEGACY
  !include "WinVer.nsh"
!endif
!include "nsDialogs.nsh"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "welcome.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "header.bmp"
!define MUI_ABORTWARNING
!define MUI_LANGDLL_REGISTRY_ROOT "HKLM"
!define MUI_LANGDLL_REGISTRY_KEY "Software\Paker\Remote"
!define MUI_LANGDLL_REGISTRY_VALUENAME "InstallerLanguage"

!define MUI_WELCOMEPAGE_TITLE "$(T_WELCOME)"
!ifdef LEGACY
  !define MUI_WELCOMEPAGE_TEXT "$(T_WELCOME_TEXT)$\r$\n$\r$\n$(T_WIN7)"
!else
  !define MUI_WELCOMEPAGE_TEXT "$(T_WELCOME_TEXT)"
!endif
!define MUI_PAGE_CUSTOMFUNCTION_SHOW WelcomeAnimShow
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE WelcomeAnimLeave
!insertmacro MUI_PAGE_WELCOME
Page custom LangPageShow LangPageLeave

; ───── animowany ekran powitalny (4 klatki, kolejność tam i z powrotem) ─────
Var AnimIdx
Var AnimImg
Function WelcomeAnimShow
  InitPluginsDir
  File "/oname=$PLUGINSDIR\wa1.bmp" "welcome-1.bmp"
  File "/oname=$PLUGINSDIR\wa2.bmp" "welcome-2.bmp"
  File "/oname=$PLUGINSDIR\wa3.bmp" "welcome-3.bmp"
  File "/oname=$PLUGINSDIR\wa4.bmp" "welcome-4.bmp"
  StrCpy $AnimIdx 0
  StrCpy $AnimImg ""
  ${NSD_CreateTimer} WelcomeAnimTick 250
FunctionEnd
Function WelcomeAnimTick
  Push $0
  IntOp $AnimIdx $AnimIdx + 1
  ${If} $AnimIdx >= 6
    StrCpy $AnimIdx 0
  ${EndIf}
  ${If} $AnimIdx > 3
    IntOp $0 7 - $AnimIdx
  ${Else}
    IntOp $0 $AnimIdx + 1
  ${EndIf}
  ${If} $AnimImg != ""
    ${NSD_FreeImage} $AnimImg
  ${EndIf}
  ${NSD_SetStretchedImage} $mui.WelcomePage.Image "$PLUGINSDIR\wa$0.bmp" $AnimImg
  Pop $0
FunctionEnd
Function WelcomeAnimLeave
  ${NSD_KillTimer} WelcomeAnimTick
FunctionEnd

!insertmacro MUI_PAGE_LICENSE "license.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES

!define MUI_FINISHPAGE_TITLE "$(T_FINISH)"
!define MUI_FINISHPAGE_TEXT "$(T_FINISH_TEXT)"
!define MUI_FINISHPAGE_RUN ""
!define MUI_FINISHPAGE_RUN_TEXT "$(T_RUN)"
!define MUI_FINISHPAGE_RUN_FUNCTION RunAsUser
!define MUI_PAGE_CUSTOMFUNCTION_SHOW FinishImgShow
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!define LP_FULL
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Polish"
!insertmacro MUI_LANGUAGE "German"
!insertmacro MUI_LANGUAGE "French"
!insertmacro MUI_LANGUAGE "Spanish"
!insertmacro MUI_LANGUAGE "Italian"
!insertmacro MUI_LANGUAGE "PortugueseBR"
!insertmacro MUI_LANGUAGE "Dutch"
!insertmacro MUI_LANGUAGE "Czech"
!insertmacro MUI_LANGUAGE "Slovak"
!insertmacro MUI_LANGUAGE "Ukrainian"
!insertmacro MUI_LANGUAGE "Russian"
!insertmacro MUI_LANGUAGE "Turkish"
!insertmacro MUI_LANGUAGE "SimpChinese"
!include "langpage.nsh"
!ifdef LEGACY
  !include "win7.nsh"
!endif
!insertmacro MUI_RESERVEFILE_LANGDLL

Name "$(APPTITLE)"
BrandingText "$(APPTITLE) ${VERSION}"
LangString T_WELCOME_TEXT ${LANG_ENGLISH} "Free remote help from the Paker family – no account needed.$\r$\n$\r$\nConnect to a computer, phone or Android TV with an ID and password, or let someone you trust help you. The other person always has to accept and chooses the access level.$\r$\n$\r$\nClick Next to continue."
LangString T_WELCOME_TEXT ${LANG_POLISH} "Darmowa pomoc zdalna z rodziny programów Paker – bez konta.$\r$\n$\r$\nPołącz się z komputerem, telefonem lub telewizorem z Androidem za pomocą ID i hasła albo pozwól zaufanej osobie sobie pomóc. Druga strona zawsze musi zaakceptować połączenie i wybiera poziom dostępu.$\r$\n$\r$\nKliknij Dalej, aby kontynuować."
LangString T_WELCOME_TEXT ${LANG_GERMAN} "Kostenlose Fernhilfe aus der Paker-Familie – ohne Konto.$\r$\n$\r$\nVerbinden Sie sich per ID und Passwort mit einem Computer, Handy oder Android-TV oder lassen Sie sich von einer vertrauten Person helfen. Die Gegenseite muss immer annehmen und wählt die Zugriffsstufe.$\r$\n$\r$\nKlicken Sie auf Weiter."
LangString T_WELCOME_TEXT ${LANG_FRENCH} "Assistance à distance gratuite de la famille Paker – sans compte.$\r$\n$\r$\nConnectez-vous à un ordinateur, un téléphone ou une TV Android avec un ID et un mot de passe, ou laissez une personne de confiance vous aider. L’autre personne doit toujours accepter et choisit le niveau d’accès.$\r$\n$\r$\nCliquez sur Suivant pour continuer."
LangString T_WELCOME_TEXT ${LANG_SPANISH} "Asistencia remota gratuita de la familia Paker, sin cuenta.$\r$\n$\r$\nConéctate a un equipo, móvil o TV Android con un ID y contraseña, o deja que alguien de confianza te ayude. La otra persona siempre debe aceptar y elige el nivel de acceso.$\r$\n$\r$\nHaz clic en Siguiente para continuar."
LangString T_WELCOME_TEXT ${LANG_ITALIAN} "Assistenza remota gratuita della famiglia Paker, senza account.$\r$\n$\r$\nCollegati a un computer, telefono o TV Android con ID e password, oppure fatti aiutare da una persona di fiducia. L’altra persona deve sempre accettare e sceglie il livello di accesso.$\r$\n$\r$\nFai clic su Avanti per continuare."
LangString T_WELCOME_TEXT ${LANG_PORTUGUESEBR} "Ajuda remota gratuita da família Paker – sem conta.$\r$\n$\r$\nConecte-se a um computador, celular ou TV Android com ID e senha, ou deixe alguém de confiança ajudar você. A outra pessoa sempre precisa aceitar e escolhe o nível de acesso.$\r$\n$\r$\nClique em Avançar para continuar."
LangString T_WELCOME_TEXT ${LANG_DUTCH} "Gratis hulp op afstand uit de Paker-familie – zonder account.$\r$\n$\r$\nVerbind met een computer, telefoon of Android-tv met ID en wachtwoord, of laat iemand die u vertrouwt u helpen. De ander moet altijd accepteren en kiest het toegangsniveau.$\r$\n$\r$\nKlik op Volgende om door te gaan."
LangString T_WELCOME_TEXT ${LANG_CZECH} "Bezplatná vzdálená pomoc z rodiny Paker – bez účtu.$\r$\n$\r$\nPřipojte se k počítači, telefonu nebo televizoru s Androidem pomocí ID a hesla, nebo si nechte pomoci důvěryhodnou osobou. Druhá strana musí vždy přijmout a vybírá úroveň přístupu.$\r$\n$\r$\nPokračujte kliknutím na Další."
LangString T_WELCOME_TEXT ${LANG_SLOVAK} "Bezplatná vzdialená pomoc z rodiny Paker – bez účtu.$\r$\n$\r$\nPripojte sa k počítaču, telefónu alebo televízoru s Androidom pomocou ID a hesla, alebo si nechajte pomôcť dôveryhodnou osobou. Druhá strana musí vždy prijať a vyberá úroveň prístupu.$\r$\n$\r$\nPokračujte kliknutím na Ďalej."
LangString T_WELCOME_TEXT ${LANG_UKRAINIAN} "Безкоштовна віддалена допомога від родини Paker – без облікового запису.$\r$\n$\r$\nПідключайтеся до комп’ютера, телефона чи Android TV за ID і паролем або дозвольте довіреній людині допомогти вам. Інша сторона завжди має прийняти підключення й обирає рівень доступу.$\r$\n$\r$\nНатисніть «Далі», щоб продовжити."
LangString T_WELCOME_TEXT ${LANG_RUSSIAN} "Бесплатная удалённая помощь от семейства Paker – без учётной записи.$\r$\n$\r$\nПодключайтесь к компьютеру, телефону или Android TV по ID и паролю или позвольте доверенному человеку помочь вам. Другая сторона всегда должна принять подключение и выбирает уровень доступа.$\r$\n$\r$\nНажмите «Далее», чтобы продолжить."
LangString T_WELCOME_TEXT ${LANG_TURKISH} "Paker ailesinden ücretsiz uzaktan yardım – hesap gerekmez.$\r$\n$\r$\nKimlik ve parolayla bir bilgisayara, telefona veya Android TV’ye bağlanın ya da güvendiğiniz birinin size yardım etmesine izin verin. Diğer taraf her zaman kabul etmeli ve erişim düzeyini seçer.$\r$\n$\r$\nDevam etmek için İleri’ye tıklayın."
LangString T_WELCOME_TEXT ${LANG_SIMPCHINESE} "来自 Paker 系列的免费远程协助,无需账户。$\r$\n$\r$\n通过 ID 和密码连接电脑、手机或 Android 电视,或让你信任的人协助你。对方必须接受连接并选择访问级别。$\r$\n$\r$\n单击“下一步”继续。"
LangString T_FINISH ${LANG_ENGLISH} "Done"
LangString T_FINISH ${LANG_POLISH} "Gotowe"
LangString T_FINISH ${LANG_GERMAN} "Fertig"
LangString T_FINISH ${LANG_FRENCH} "Terminé"
LangString T_FINISH ${LANG_SPANISH} "Listo"
LangString T_FINISH ${LANG_ITALIAN} "Fatto"
LangString T_FINISH ${LANG_PORTUGUESEBR} "Pronto"
LangString T_FINISH ${LANG_DUTCH} "Klaar"
LangString T_FINISH ${LANG_CZECH} "Hotovo"
LangString T_FINISH ${LANG_SLOVAK} "Hotovo"
LangString T_FINISH ${LANG_UKRAINIAN} "Готово"
LangString T_FINISH ${LANG_RUSSIAN} "Готово"
LangString T_FINISH ${LANG_TURKISH} "Tamam"
LangString T_FINISH ${LANG_SIMPCHINESE} "完成"
LangString T_FINISH_TEXT ${LANG_ENGLISH} "Remote Help and Access by Paker is installed.$\r$\n$\r$\nNobody can connect without your ID, password and your consent. You can end a connection at any time."
LangString T_FINISH_TEXT ${LANG_POLISH} "Pomoc i Dostęp Zdalny by Paker – program jest zainstalowany.$\r$\n$\r$\nNikt nie połączy się bez Twojego ID, hasła i Twojej zgody. Połączenie możesz zakończyć w każdej chwili."
LangString T_FINISH_TEXT ${LANG_GERMAN} "Fernhilfe und Fernzugriff by Paker ist installiert.$\r$\n$\r$\nOhne Ihre ID, Ihr Passwort und Ihre Zustimmung kann sich niemand verbinden. Sie können jede Verbindung jederzeit beenden."
LangString T_FINISH_TEXT ${LANG_FRENCH} "Assistance et accès à distance by Paker est installé.$\r$\n$\r$\nPersonne ne peut se connecter sans votre ID, votre mot de passe et votre accord. Vous pouvez couper une connexion à tout moment."
LangString T_FINISH_TEXT ${LANG_SPANISH} "Asistencia y acceso remoto by Paker está instalado.$\r$\n$\r$\nNadie puede conectarse sin tu ID, tu contraseña y tu consentimiento. Puedes terminar una conexión en cualquier momento."
LangString T_FINISH_TEXT ${LANG_ITALIAN} "Assistenza e accesso remoto by Paker è installato.$\r$\n$\r$\nNessuno può collegarsi senza il tuo ID, la tua password e il tuo consenso. Puoi chiudere una connessione in qualsiasi momento."
LangString T_FINISH_TEXT ${LANG_PORTUGUESEBR} "Ajuda e acesso remoto by Paker está instalado.$\r$\n$\r$\nNinguém se conecta sem o seu ID, sua senha e seu consentimento. Você pode encerrar uma conexão a qualquer momento."
LangString T_FINISH_TEXT ${LANG_DUTCH} "Hulp en toegang op afstand by Paker is geïnstalleerd.$\r$\n$\r$\nNiemand kan verbinden zonder uw ID, wachtwoord en toestemming. U kunt een verbinding altijd beëindigen."
LangString T_FINISH_TEXT ${LANG_CZECH} "Vzdálená pomoc a přístup by Paker – program je nainstalován.$\r$\n$\r$\nBez vašeho ID, hesla a souhlasu se nikdo nepřipojí. Připojení můžete kdykoli ukončit."
LangString T_FINISH_TEXT ${LANG_SLOVAK} "Vzdialená pomoc a prístup by Paker – program je nainštalovaný.$\r$\n$\r$\nBez vášho ID, hesla a súhlasu sa nikto nepripojí. Pripojenie môžete kedykoľvek ukončiť."
LangString T_FINISH_TEXT ${LANG_UKRAINIAN} "Віддалена допомога і доступ by Paker встановлено.$\r$\n$\r$\nНіхто не підключиться без вашого ID, пароля та згоди. Підключення можна завершити будь-коли."
LangString T_FINISH_TEXT ${LANG_RUSSIAN} "Удалённая помощь и доступ by Paker – программа установлена.$\r$\n$\r$\nНикто не подключится без вашего ID, пароля и согласия. Подключение можно завершить в любой момент."
LangString T_FINISH_TEXT ${LANG_TURKISH} "Uzaktan Yardım ve Erişim by Paker yüklendi.$\r$\n$\r$\nKimliğiniz, parolanız ve onayınız olmadan kimse bağlanamaz. Bağlantıyı istediğiniz an sonlandırabilirsiniz."
LangString T_FINISH_TEXT ${LANG_SIMPCHINESE} "远程协助与访问 by Paker 已安装。$\r$\n$\r$\n没有你的 ID、密码和同意,任何人都无法连接。你可以随时结束连接。"
LangString T_RUN ${LANG_ENGLISH} "Run Remote Help and Access by Paker"
LangString T_RUN ${LANG_POLISH} "Uruchom Pomoc i Dostęp Zdalny by Paker"
LangString T_RUN ${LANG_GERMAN} "Starten: Fernhilfe und Fernzugriff by Paker"
LangString T_RUN ${LANG_FRENCH} "Lancer Assistance et accès à distance by Paker"
LangString T_RUN ${LANG_SPANISH} "Ejecutar Asistencia y acceso remoto by Paker"
LangString T_RUN ${LANG_ITALIAN} "Avvia Assistenza e accesso remoto by Paker"
LangString T_RUN ${LANG_PORTUGUESEBR} "Executar Ajuda e acesso remoto by Paker"
LangString T_RUN ${LANG_DUTCH} "Start Hulp en toegang op afstand by Paker"
LangString T_RUN ${LANG_CZECH} "Spustit Vzdálená pomoc a přístup by Paker"
LangString T_RUN ${LANG_SLOVAK} "Spustiť Vzdialená pomoc a prístup by Paker"
LangString T_RUN ${LANG_UKRAINIAN} "Запустити Віддалена допомога і доступ by Paker"
LangString T_RUN ${LANG_RUSSIAN} "Запустить Удалённая помощь и доступ by Paker"
LangString T_RUN ${LANG_TURKISH} "Çalıştır: Uzaktan Yardım ve Erişim by Paker"
LangString T_RUN ${LANG_SIMPCHINESE} "运行 远程协助与访问 by Paker"
LangString M_X64 ${LANG_ENGLISH} "This program requires 64-bit Windows 10 or 11."
LangString M_X64 ${LANG_POLISH} "Ten program wymaga 64-bitowego Windows 10 lub 11."
LangString M_X64 ${LANG_GERMAN} "Dieses Programm benötigt Windows 10 oder 11 (64 Bit)."
LangString M_X64 ${LANG_FRENCH} "Ce programme nécessite Windows 10 ou 11 en 64 bits."
LangString M_X64 ${LANG_SPANISH} "Este programa requiere Windows 10 u 11 de 64 bits."
LangString M_X64 ${LANG_ITALIAN} "Questo programma richiede Windows 10 o 11 a 64 bit."
LangString M_X64 ${LANG_PORTUGUESEBR} "Este programa requer Windows 10 ou 11 de 64 bits."
LangString M_X64 ${LANG_DUTCH} "Dit programma vereist 64-bits Windows 10 of 11."
LangString M_X64 ${LANG_CZECH} "Tento program vyžaduje 64bitový Windows 10 nebo 11."
LangString M_X64 ${LANG_SLOVAK} "Tento program vyžaduje 64-bitový Windows 10 alebo 11."
LangString M_X64 ${LANG_UKRAINIAN} "Для програми потрібна 64-бітна Windows 10 або 11."
LangString M_X64 ${LANG_RUSSIAN} "Для программы нужна 64-разрядная Windows 10 или 11."
LangString M_X64 ${LANG_TURKISH} "Bu program 64 bit Windows 10 veya 11 gerektirir."
LangString M_X64 ${LANG_SIMPCHINESE} "本程序需要 64 位 Windows 10 或 11。"
LangString M_SHORTCUT ${LANG_ENGLISH} "Remote help: connect and help"
LangString M_SHORTCUT ${LANG_POLISH} "Pomoc zdalna: połącz się i pomóż"
LangString M_SHORTCUT ${LANG_GERMAN} "Fernhilfe: verbinden und helfen"
LangString M_SHORTCUT ${LANG_FRENCH} "Assistance à distance"
LangString M_SHORTCUT ${LANG_SPANISH} "Asistencia remota"
LangString M_SHORTCUT ${LANG_ITALIAN} "Assistenza remota"
LangString M_SHORTCUT ${LANG_PORTUGUESEBR} "Ajuda remota"
LangString M_SHORTCUT ${LANG_DUTCH} "Hulp op afstand"
LangString M_SHORTCUT ${LANG_CZECH} "Vzdálená pomoc"
LangString M_SHORTCUT ${LANG_SLOVAK} "Vzdialená pomoc"
LangString M_SHORTCUT ${LANG_UKRAINIAN} "Віддалена допомога"
LangString M_SHORTCUT ${LANG_RUSSIAN} "Удалённая помощь"
LangString M_SHORTCUT ${LANG_TURKISH} "Uzaktan yardım"
LangString M_SHORTCUT ${LANG_SIMPCHINESE} "远程协助"
LangString APPTITLE ${LANG_ENGLISH} "Remote Help and Access by Paker"
LangString T_WELCOME ${LANG_ENGLISH} "Remote Help and Access by Paker"
LangString APPTITLE ${LANG_POLISH} "Pomoc i Dostęp Zdalny by Paker"
LangString T_WELCOME ${LANG_POLISH} "Pomoc i Dostęp Zdalny by Paker"
LangString APPTITLE ${LANG_GERMAN} "Fernhilfe und Fernzugriff by Paker"
LangString T_WELCOME ${LANG_GERMAN} "Fernhilfe und Fernzugriff by Paker"
LangString APPTITLE ${LANG_FRENCH} "Assistance et accès à distance by Paker"
LangString T_WELCOME ${LANG_FRENCH} "Assistance et accès à distance by Paker"
LangString APPTITLE ${LANG_SPANISH} "Asistencia y acceso remoto by Paker"
LangString T_WELCOME ${LANG_SPANISH} "Asistencia y acceso remoto by Paker"
LangString APPTITLE ${LANG_ITALIAN} "Assistenza e accesso remoto by Paker"
LangString T_WELCOME ${LANG_ITALIAN} "Assistenza e accesso remoto by Paker"
LangString APPTITLE ${LANG_PORTUGUESEBR} "Ajuda e acesso remoto by Paker"
LangString T_WELCOME ${LANG_PORTUGUESEBR} "Ajuda e acesso remoto by Paker"
LangString APPTITLE ${LANG_DUTCH} "Hulp en toegang op afstand by Paker"
LangString T_WELCOME ${LANG_DUTCH} "Hulp en toegang op afstand by Paker"
LangString APPTITLE ${LANG_CZECH} "Vzdálená pomoc a přístup by Paker"
LangString T_WELCOME ${LANG_CZECH} "Vzdálená pomoc a přístup by Paker"
LangString APPTITLE ${LANG_SLOVAK} "Vzdialená pomoc a prístup by Paker"
LangString T_WELCOME ${LANG_SLOVAK} "Vzdialená pomoc a prístup by Paker"
LangString APPTITLE ${LANG_UKRAINIAN} "Віддалена допомога і доступ by Paker"
LangString T_WELCOME ${LANG_UKRAINIAN} "Віддалена допомога і доступ by Paker"
LangString APPTITLE ${LANG_RUSSIAN} "Удалённая помощь и доступ by Paker"
LangString T_WELCOME ${LANG_RUSSIAN} "Удалённая помощь и доступ by Paker"
LangString APPTITLE ${LANG_TURKISH} "Uzaktan Yardım ve Erişim by Paker"
LangString T_WELCOME ${LANG_TURKISH} "Uzaktan Yardım ve Erişim by Paker"
LangString APPTITLE ${LANG_SIMPCHINESE} "远程协助与访问 by Paker"
LangString T_WELCOME ${LANG_SIMPCHINESE} "远程协助与访问 by Paker"

; Uruchomienie programu na koncie użytkownika (bez uprawnień administratora) – przez Eksploratora.
Function RunAsUser
  Exec '"$WINDIR\explorer.exe" "$INSTDIR\${EXE}"'
FunctionEnd

Var FinImg
Function FinishImgShow
  InitPluginsDir
  File "/oname=$PLUGINSDIR\fin.bmp" "welcome.bmp"
  ${NSD_SetStretchedImage} $mui.FinishPage.Image "$PLUGINSDIR\fin.bmp" $FinImg
FunctionEnd

Section "Program" SecMain
  SectionIn RO
  SetShellVarContext all
  nsExec::Exec 'taskkill /im "${EXE}" /f'
  nsExec::Exec 'taskkill /im "PakerInput.exe" /f'
  Sleep 400
  ${GetFileName} "$INSTDIR" $0
  ${If} $0 != "Remote Help by Paker"
    StrCpy $INSTDIR "$INSTDIR\Remote Help by Paker"
  ${EndIf}
!ifdef LEGACY
  !insertmacro PakerInnaKopia "${UNINSTKEY}"
!endif
  SetOutPath "$INSTDIR"
  File /r /x "*.pdb" "${SRCDIR}\*.*"
  File "license.txt"
  WriteUninstaller "$INSTDIR\Odinstaluj.exe"

  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\App Paths\${EXE}" "" "$INSTDIR\${EXE}"
  Delete "$SMPROGRAMS\Remote Help and Access by Paker.lnk"
  Delete "$SMPROGRAMS\Pomoc i Dostęp Zdalny by Paker.lnk"
  Delete "$SMPROGRAMS\Fernhilfe und Fernzugriff by Paker.lnk"
  Delete "$SMPROGRAMS\Assistance et accès à distance by Paker.lnk"
  Delete "$SMPROGRAMS\Asistencia y acceso remoto by Paker.lnk"
  Delete "$SMPROGRAMS\Assistenza e accesso remoto by Paker.lnk"
  Delete "$SMPROGRAMS\Ajuda e acesso remoto by Paker.lnk"
  Delete "$SMPROGRAMS\Hulp en toegang op afstand by Paker.lnk"
  Delete "$SMPROGRAMS\Vzdálená pomoc a přístup by Paker.lnk"
  Delete "$SMPROGRAMS\Vzdialená pomoc a prístup by Paker.lnk"
  Delete "$SMPROGRAMS\Віддалена допомога і доступ by Paker.lnk"
  Delete "$SMPROGRAMS\Удалённая помощь и доступ by Paker.lnk"
  Delete "$SMPROGRAMS\Uzaktan Yardım ve Erişim by Paker.lnk"
  Delete "$SMPROGRAMS\远程协助与访问 by Paker.lnk"
  Delete "$SMPROGRAMS\Ajuda remota by Paker.lnk"
  Delete "$SMPROGRAMS\Asistencia remota by Paker.lnk"
  Delete "$SMPROGRAMS\Assistance à distance by Paker.lnk"
  Delete "$SMPROGRAMS\Assistenza remota by Paker.lnk"
  Delete "$SMPROGRAMS\Fernhilfe by Paker.lnk"
  Delete "$SMPROGRAMS\Hulp op afstand by Paker.lnk"
  Delete "$SMPROGRAMS\Pomoc Zdalna by Paker.lnk"
  Delete "$SMPROGRAMS\Remote Help by Paker.lnk"
  Delete "$SMPROGRAMS\Uzaktan Yardım by Paker.lnk"
  Delete "$SMPROGRAMS\Vzdialená pomoc by Paker.lnk"
  Delete "$SMPROGRAMS\Vzdálená pomoc by Paker.lnk"
  Delete "$SMPROGRAMS\Віддалена допомога by Paker.lnk"
  Delete "$SMPROGRAMS\Удалённая помощь by Paker.lnk"
  Delete "$SMPROGRAMS\远程协助 by Paker.lnk"
  CreateShortCut "$SMPROGRAMS\$(APPTITLE).lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0 SW_SHOWNORMAL "" "$(M_SHORTCUT)"

  ; zapora: zezwól na połączenia WebRTC programu (bez okna z pytaniem przy pierwszym połączeniu)
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Remote Help by Paker"'
  nsExec::Exec 'netsh advfirewall firewall add rule name="Remote Help by Paker" dir=in action=allow program="$INSTDIR\${EXE}" enable=yes profile=any'

  WriteRegStr HKLM "${UNINSTKEY}" "DisplayName" "$(APPTITLE)"
  WriteRegStr HKLM "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\${EXE},0"
  WriteRegStr HKLM "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "${UNINSTKEY}" "Publisher" "pakersoft.com"
  WriteRegStr HKLM "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Odinstaluj.exe"'
  WriteRegStr HKLM "${UNINSTKEY}" "QuietUninstallString" '"$INSTDIR\Odinstaluj.exe" /S'
  WriteRegDWORD HKLM "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINSTKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKLM "${UNINSTKEY}" "EstimatedSize" "$0"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

Function .onInstSuccess
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/RUN" $R1
  ${IfNot} ${Errors}
    Exec '"$WINDIR\explorer.exe" "$INSTDIR\${EXE}"'
  ${EndIf}
FunctionEnd

Function .onInit
  Call LangParse
!ifdef LEGACY
  ${IfNot} ${AtLeastWin7}
    MessageBox MB_ICONSTOP "$(M_WIN7)"
    Abort
  ${EndIf}
  ${If} ${RunningX64} ; ten sam wpis co wydanie 64-bitowe, żeby widział go Menedżer
    SetRegView 64
  ${EndIf}
!else
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "$(M_X64)"
    Abort
  ${EndIf}
  SetRegView 64
!endif
FunctionEnd

Function un.onInit
  !insertmacro MUI_UNGETLANGUAGE
  ${If} ${RunningX64}
    SetRegView 64
  ${EndIf}
FunctionEnd

Section "Uninstall"
  SetShellVarContext all
  nsExec::Exec 'taskkill /im "${EXE}" /f'
  nsExec::Exec 'taskkill /im "PakerInput.exe" /f'
  Sleep 300
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Remote Help by Paker"'
  DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\App Paths\${EXE}"
  DeleteRegKey HKLM "Software\Paker\Remote"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "io.github.jkusa87art.remote"
  Delete "$SMPROGRAMS\Remote Help and Access by Paker.lnk"
  Delete "$SMPROGRAMS\Pomoc i Dostęp Zdalny by Paker.lnk"
  Delete "$SMPROGRAMS\Fernhilfe und Fernzugriff by Paker.lnk"
  Delete "$SMPROGRAMS\Assistance et accès à distance by Paker.lnk"
  Delete "$SMPROGRAMS\Asistencia y acceso remoto by Paker.lnk"
  Delete "$SMPROGRAMS\Assistenza e accesso remoto by Paker.lnk"
  Delete "$SMPROGRAMS\Ajuda e acesso remoto by Paker.lnk"
  Delete "$SMPROGRAMS\Hulp en toegang op afstand by Paker.lnk"
  Delete "$SMPROGRAMS\Vzdálená pomoc a přístup by Paker.lnk"
  Delete "$SMPROGRAMS\Vzdialená pomoc a prístup by Paker.lnk"
  Delete "$SMPROGRAMS\Віддалена допомога і доступ by Paker.lnk"
  Delete "$SMPROGRAMS\Удалённая помощь и доступ by Paker.lnk"
  Delete "$SMPROGRAMS\Uzaktan Yardım ve Erişim by Paker.lnk"
  Delete "$SMPROGRAMS\远程协助与访问 by Paker.lnk"
  Delete "$SMPROGRAMS\Ajuda remota by Paker.lnk"
  Delete "$SMPROGRAMS\Asistencia remota by Paker.lnk"
  Delete "$SMPROGRAMS\Assistance à distance by Paker.lnk"
  Delete "$SMPROGRAMS\Assistenza remota by Paker.lnk"
  Delete "$SMPROGRAMS\Fernhilfe by Paker.lnk"
  Delete "$SMPROGRAMS\Hulp op afstand by Paker.lnk"
  Delete "$SMPROGRAMS\Pomoc Zdalna by Paker.lnk"
  Delete "$SMPROGRAMS\Remote Help by Paker.lnk"
  Delete "$SMPROGRAMS\Uzaktan Yardım by Paker.lnk"
  Delete "$SMPROGRAMS\Vzdialená pomoc by Paker.lnk"
  Delete "$SMPROGRAMS\Vzdálená pomoc by Paker.lnk"
  Delete "$SMPROGRAMS\Віддалена допомога by Paker.lnk"
  Delete "$SMPROGRAMS\Удалённая помощь by Paker.lnk"
  Delete "$SMPROGRAMS\远程协助 by Paker.lnk"
  ${un.GetFileName} "$INSTDIR" $0
  ${If} $0 == "Remote Help by Paker"
    RMDir /r "$INSTDIR"
  ${Else}
    Delete "$INSTDIR\${EXE}"
    Delete "$INSTDIR\Odinstaluj.exe"
    RMDir "$INSTDIR"
  ${EndIf}
  DeleteRegKey HKLM "${UNINSTKEY}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd
