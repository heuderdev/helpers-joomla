'use strict';

/**
 * Roda test/integration num VS Code de verdade, com perfil e pasta de extensões
 * temporários (não mexe no seu VS Code). Abre uma janela por alguns segundos.
 *
 * Uso: npm run test:vscode   (precisa do comando `code` no PATH)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vigia-it-'));
const out = path.join(tmp, 'result.txt');

spawnSync('code', [
    '--wait',
    '--user-data-dir=' + path.join(tmp, 'user'),
    '--extensions-dir=' + path.join(tmp, 'ext'),
    '--extensionDevelopmentPath=' + ROOT,
    '--extensionTestsPath=' + path.join(ROOT, 'test', 'integration', 'index.js'),
    '--skip-welcome',
    '--skip-release-notes',
    '--disable-workspace-trust',
    '--new-window'
], { env: Object.assign({}, process.env, { VIGIA_IT_OUT: out }), stdio: 'ignore' });

// O `code` pode voltar antes do teste acabar: espera o resultado por até 2 minutos.
const end = Date.now() + 120000;
let result = '';
while (Date.now() < end) {
    result = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
    if (/PASSOU|FALHOU/.test(result)) {
        break;
    }
    spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 1000)']);
}

process.stdout.write(result || 'Sem resultado: o VS Code não rodou o teste.\n');
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(/PASSOU/.test(result) ? 0 : 1);
