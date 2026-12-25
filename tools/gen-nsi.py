#!/usr/bin/env python3
"""Tworzy desktop/installer/remote.nsi (UTF-8 z BOM, 14 języków, English pierwszy)."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
N = json.load(open(os.path.join(ROOT, 'i18n', 'names.json'), encoding='utf-8'))
LANGS = [('en','ENGLISH','English'),('pl','POLISH','Polish'),('de','GERMAN','German'),('fr','FRENCH','French'),('es','SPANISH','Spanish'),('it','ITALIAN','Italian'),('pt','PORTUGUESEBR','PortugueseBR'),('nl','DUTCH','Dutch'),('cs','CZECH','Czech'),('sk','SLOVAK','Slovak'),('uk','UKRAINIAN','Ukrainian'),('ru','RUSSIAN','Russian'),('tr','TURKISH','Turkish'),('zh','SIMPCHINESE','SimpChinese')]
T = {
 'T_WELCOME_TEXT': {
  'en':'Free remote help from the Paker family – no account needed.$\\r$\\n$\\r$\\nConnect to a computer, phone or Android TV with an ID and password, or let someone you trust help you. The other person always has to accept and chooses the access level.$\\r$\\n$\\r$\\nClick Next to continue.',
  'pl':'Darmowa pomoc zdalna z rodziny programów Paker – bez konta.$\\r$\\n$\\r$\\nPołącz się z komputerem, telefonem lub telewizorem z Androidem za pomocą ID i hasła albo pozwól zaufanej osobie sobie pomóc. Druga strona zawsze musi zaakceptować połączenie i wybiera poziom dostępu.$\\r$\\n$\\r$\\nKliknij Dalej, aby kontynuować.',
  'de':'Kostenlose Fernhilfe aus der Paker-Familie – ohne Konto.$\\r$\\n$\\r$\\nVerbinden Sie sich per ID und Passwort mit einem Computer, Handy oder Android-TV oder lassen Sie sich von einer vertrauten Person helfen. Die Gegenseite muss immer annehmen und wählt die Zugriffsstufe.$\\r$\\n$\\r$\\nKlicken Sie auf Weiter.',
  'fr':'Assistance à distance gratuite de la famille Paker – sans compte.$\\r$\\n$\\r$\\nConnectez-vous à un ordinateur, un téléphone ou une TV Android avec un ID et un mot de passe, ou laissez une personne de confiance vous aider. L’autre personne doit toujours accepter et choisit le niveau d’accès.$\\r$\\n$\\r$\\nCliquez sur Suivant pour continuer.',
  'es':'Asistencia remota gratuita de la familia Paker, sin cuenta.$\\r$\\n$\\r$\\nConéctate a un equipo, móvil o TV Android con un ID y contraseña, o deja que alguien de confianza te ayude. La otra persona siempre debe aceptar y elige el nivel de acceso.$\\r$\\n$\\r$\\nHaz clic en Siguiente para continuar.',
  'it':'Assistenza remota gratuita della famiglia Paker, senza account.$\\r$\\n$\\r$\\nCollegati a un computer, telefono o TV Android con ID e password, oppure fatti aiutare da una persona di fiducia. L’altra persona deve sempre accettare e sceglie il livello di accesso.$\\r$\\n$\\r$\\nFai clic su Avanti per continuare.',
  'pt':'Ajuda remota gratuita da família Paker – sem conta.$\\r$\\n$\\r$\\nConecte-se a um computador, celular ou TV Android com ID e senha, ou deixe alguém de confiança ajudar você. A outra pessoa sempre precisa aceitar e escolhe o nível de acesso.$\\r$\\n$\\r$\\nClique em Avançar para continuar.',
  'nl':'Gratis hulp op afstand uit de Paker-familie – zonder account.$\\r$\\n$\\r$\\nVerbind met een computer, telefoon of Android-tv met ID en wachtwoord, of laat iemand die u vertrouwt u helpen. De ander moet altijd accepteren en kiest het toegangsniveau.$\\r$\\n$\\r$\\nKlik op Volgende om door te gaan.',
  'cs':'Bezplatná vzdálená pomoc z rodiny Paker – bez účtu.$\\r$\\n$\\r$\\nPřipojte se k počítači, telefonu nebo televizoru s Androidem pomocí ID a hesla, nebo si nechte pomoci důvěryhodnou osobou. Druhá strana musí vždy přijmout a vybírá úroveň přístupu.$\\r$\\n$\\r$\\nPokračujte kliknutím na Další.',
  'sk':'Bezplatná vzdialená pomoc z rodiny Paker – bez účtu.$\\r$\\n$\\r$\\nPripojte sa k počítaču, telefónu alebo televízoru s Androidom pomocou ID a hesla, alebo si nechajte pomôcť dôveryhodnou osobou. Druhá strana musí vždy prijať a vyberá úroveň prístupu.$\\r$\\n$\\r$\\nPokračujte kliknutím na Ďalej.',
  'uk':'Безкоштовна віддалена допомога від родини Paker – без облікового запису.$\\r$\\n$\\r$\\nПідключайтеся до комп’ютера, телефона чи Android TV за ID і паролем або дозвольте довіреній людині допомогти вам. Інша сторона завжди має прийняти підключення й обирає рівень доступу.$\\r$\\n$\\r$\\nНатисніть «Далі», щоб продовжити.',
  'ru':'Бесплатная удалённая помощь от семейства Paker – без учётной записи.$\\r$\\n$\\r$\\nПодключайтесь к компьютеру, телефону или Android TV по ID и паролю или позвольте доверенному человеку помочь вам. Другая сторона всегда должна принять подключение и выбирает уровень доступа.$\\r$\\n$\\r$\\nНажмите «Далее», чтобы продолжить.',
  'tr':'Paker ailesinden ücretsiz uzaktan yardım – hesap gerekmez.$\\r$\\n$\\r$\\nKimlik ve parolayla bir bilgisayara, telefona veya Android TV’ye bağlanın ya da güvendiğiniz birinin size yardım etmesine izin verin. Diğer taraf her zaman kabul etmeli ve erişim düzeyini seçer.$\\r$\\n$\\r$\\nDevam etmek için İleri’ye tıklayın.',
  'zh':'来自 Paker 系列的免费远程协助,无需账户。$\\r$\\n$\\r$\\n通过 ID 和密码连接电脑、手机或 Android 电视,或让你信任的人协助你。对方必须接受连接并选择访问级别。$\\r$\\n$\\r$\\n单击“下一步”继续。'},
 'T_FINISH': {'en':'Done','pl':'Gotowe','de':'Fertig','fr':'Terminé','es':'Listo','it':'Fatto','pt':'Pronto','nl':'Klaar','cs':'Hotovo','sk':'Hotovo','uk':'Готово','ru':'Готово','tr':'Tamam','zh':'完成'},
 'T_FINISH_TEXT_X': {
  'en':'is installed.$\\r$\\n$\\r$\\nNobody can connect without your ID, password and your consent. You can end a connection at any time.',
  'pl':'– program jest zainstalowany.$\\r$\\n$\\r$\\nNikt nie połączy się bez Twojego ID, hasła i Twojej zgody. Połączenie możesz zakończyć w każdej chwili.',
  'de':'ist installiert.$\\r$\\n$\\r$\\nOhne Ihre ID, Ihr Passwort und Ihre Zustimmung kann sich niemand verbinden. Sie können jede Verbindung jederzeit beenden.',
  'fr':'est installé.$\\r$\\n$\\r$\\nPersonne ne peut se connecter sans votre ID, votre mot de passe et votre accord. Vous pouvez couper une connexion à tout moment.',
  'es':'está instalado.$\\r$\\n$\\r$\\nNadie puede conectarse sin tu ID, tu contraseña y tu consentimiento. Puedes terminar una conexión en cualquier momento.',
  'it':'è installato.$\\r$\\n$\\r$\\nNessuno può collegarsi senza il tuo ID, la tua password e il tuo consenso. Puoi chiudere una connessione in qualsiasi momento.',
  'pt':'está instalado.$\\r$\\n$\\r$\\nNinguém se conecta sem o seu ID, sua senha e seu consentimento. Você pode encerrar uma conexão a qualquer momento.',
  'nl':'is geïnstalleerd.$\\r$\\n$\\r$\\nNiemand kan verbinden zonder uw ID, wachtwoord en toestemming. U kunt een verbinding altijd beëindigen.',
  'cs':'– program je nainstalován.$\\r$\\n$\\r$\\nBez vašeho ID, hesla a souhlasu se nikdo nepřipojí. Připojení můžete kdykoli ukončit.',
  'sk':'– program je nainštalovaný.$\\r$\\n$\\r$\\nBez vášho ID, hesla a súhlasu sa nikto nepripojí. Pripojenie môžete kedykoľvek ukončiť.',
  'uk':'встановлено.$\\r$\\n$\\r$\\nНіхто не підключиться без вашого ID, пароля та згоди. Підключення можна завершити будь-коли.',
  'ru':'– программа установлена.$\\r$\\n$\\r$\\nНикто не подключится без вашего ID, пароля и согласия. Подключение можно завершить в любой момент.',
  'tr':'yüklendi.$\\r$\\n$\\r$\\nKimliğiniz, parolanız ve onayınız olmadan kimse bağlanamaz. Bağlantıyı istediğiniz an sonlandırabilirsiniz.',
  'zh':'已安装。$\\r$\\n$\\r$\\n没有你的 ID、密码和同意,任何人都无法连接。你可以随时结束连接。'},
 'T_RUN_X': {'en':'Run','pl':'Uruchom','de':'Starten:','fr':'Lancer','es':'Ejecutar','it':'Avvia','pt':'Executar','nl':'Start','cs':'Spustit','sk':'Spustiť','uk':'Запустити','ru':'Запустить','tr':'Çalıştır:','zh':'运行'},
 'M_X64': {'en':'This program requires 64-bit Windows 10 or 11.','pl':'Ten program wymaga 64-bitowego Windows 10 lub 11.','de':'Dieses Programm benötigt Windows 10 oder 11 (64 Bit).','fr':'Ce programme nécessite Windows 10 ou 11 en 64 bits.','es':'Este programa requiere Windows 10 u 11 de 64 bits.','it':'Questo programma richiede Windows 10 o 11 a 64 bit.','pt':'Este programa requer Windows 10 ou 11 de 64 bits.','nl':'Dit programma vereist 64-bits Windows 10 of 11.','cs':'Tento program vyžaduje 64bitový Windows 10 nebo 11.','sk':'Tento program vyžaduje 64-bitový Windows 10 alebo 11.','uk':'Для програми потрібна 64-бітна Windows 10 або 11.','ru':'Для программы нужна 64-разрядная Windows 10 или 11.','tr':'Bu program 64 bit Windows 10 veya 11 gerektirir.','zh':'本程序需要 64 位 Windows 10 或 11。'},
 'M_SHORTCUT': {'en':'Remote help: connect and help','pl':'Pomoc zdalna: połącz się i pomóż','de':'Fernhilfe: verbinden und helfen','fr':'Assistance à distance','es':'Asistencia remota','it':'Assistenza remota','pt':'Ajuda remota','nl':'Hulp op afstand','cs':'Vzdálená pomoc','sk':'Vzdialená pomoc','uk':'Віддалена допомога','ru':'Удалённая помощь','tr':'Uzaktan yardım','zh':'远程协助'},
 'M_FW': {'en':'Remote Help and Access by Paker','pl':'Remote Help and Access by Paker'},
}
lines = []
for k, v in T.items():
    if k == 'M_FW': continue
    for code, L, _ in LANGS:
        name = N[code]
        if k == 'T_FINISH_TEXT_X': lines.append(f'LangString T_FINISH_TEXT ${{LANG_{L}}} "{name} {v[code]}"')
        elif k == 'T_RUN_X': lines.append(f'LangString T_RUN ${{LANG_{L}}} "{v[code]} {name}"')
        else: lines.append(f'LangString {k} ${{LANG_{L}}} "{v[code]}"')
for code, L, _ in LANGS:
    lines.append(f'LangString APPTITLE ${{LANG_{L}}} "{N[code]}"'); lines.append(f'LangString T_WELCOME ${{LANG_{L}}} "{N[code]}"')
# także skróty spod poprzedniej nazwy (do 1.8.0)
OLD = ["Ajuda remota by Paker", "Asistencia remota by Paker", "Assistance à distance by Paker", "Assistenza remota by Paker", "Fernhilfe by Paker", "Hulp op afstand by Paker", "Pomoc Zdalna by Paker", "Remote Help by Paker", "Uzaktan Yardım by Paker", "Vzdialená pomoc by Paker", "Vzdálená pomoc by Paker", "Віддалена допомога by Paker", "Удалённая помощь by Paker", "远程协助 by Paker"]
links_del = '\n'.join(f'  Delete "$SMPROGRAMS\\{n}.lnk"' for n in [N[c] for c, _, _ in LANGS] + OLD)
tpl = open(os.path.join(ROOT, 'tools', 'remote.nsi.in'), encoding='utf-8').read()
out = tpl.replace('@LANGS@', '\n'.join(f'!insertmacro MUI_LANGUAGE "{n}"' for _, _, n in LANGS)).replace('@STRINGS@', '\n'.join(lines)).replace('@DELLINKS@', links_del)
open(os.path.join(ROOT, 'desktop', 'installer', 'remote.nsi'), 'w', encoding='utf-8-sig').write(out)
print('ok')
