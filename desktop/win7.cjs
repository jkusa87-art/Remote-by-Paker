/* Osobne wydanie 32-bitowe dla starszych Windows: Electron 22 to ostatni, który działa na Windows 7 i 8.1.
   Użycie: electron-builder --win dir --ia32 -c win7.cjs. PakerInput.exe.config: pomocnik rusza na .NET 4 albo 3.5 (jest w Windows 7). */
const b = require('./package.json').build;
module.exports = Object.assign({}, b, { electronVersion: '22.3.27', directories: { output: 'dist-win7' },
  win: Object.assign({}, b.win, { extraResources: b.win.extraResources.concat({ from: 'helper/PakerInput.exe.config', to: 'PakerInput.exe.config' }) }) });
