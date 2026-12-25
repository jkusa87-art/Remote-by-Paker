/* Program uruchamiany w próbach: na Linuksie bez pęku kluczy udajemy, że system szyfruje hasła. */
const { safeStorage, app } = require('electron'), path = require('path');
safeStorage.isEncryptionAvailable = () => true; safeStorage.getSelectedStorageBackend = () => 'proba';
safeStorage.encryptString = (s) => Buffer.from(s, 'utf8'); safeStorage.decryptString = (b) => b.toString('utf8');
app.setPath('desktop', process.env.PROBA_PULPIT);
require(path.join(__dirname, '..', '..', 'desktop', 'main.js'));
