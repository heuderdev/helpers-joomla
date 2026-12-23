'use strict';

/**
 * Sobe um tsserver de verdade com o plugin (como o VS Code faz) e confere o
 * autocompletar em arquivos .js. Rode `npm run build` antes.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

function tsserverPath() {
    const candidates = [
        () => require.resolve('typescript/lib/tsserver.js'),
        () => '/usr/share/code/resources/app/extensions/node_modules/typescript/lib/tsserver.js',
        () => '/Applications/Visual Studio Code.app/Contents/Resources/app/extensions/node_modules/typescript/lib/tsserver.js'
    ];
    for (const candidate of candidates) {
        try {
            const file = candidate();
            if (fs.existsSync(file)) {
                return file;
            }
        } catch (e) {
            // próximo
        }
    }
    return null;
}

class Client {
    constructor(serverPath) {
        this.seq = 0;
        this.pending = new Map();
        this.buffer = '';
        this.proc = spawn(process.execPath, [
            serverPath,
            '--globalPlugins', 'vigia-vitrine-ts-plugin',
            '--pluginProbeLocations', ROOT,
            '--disableAutomaticTypingAcquisition'
        ], { stdio: ['pipe', 'pipe', 'inherit'] });
        this.proc.stdout.setEncoding('utf8');
        this.proc.stdout.on('data', (chunk) => this.onData(chunk));
    }

    onData(chunk) {
        this.buffer += chunk;
        for (;;) {
            const header = /Content-Length: (\d+)\r\n\r\n/.exec(this.buffer);
            if (!header) {
                return;
            }
            const start = header.index + header[0].length;
            const length = Number(header[1]);
            const body = Buffer.from(this.buffer.slice(start), 'utf8');
            if (body.length < length) {
                return;
            }
            const message = JSON.parse(body.slice(0, length).toString('utf8'));
            this.buffer = body.slice(length).toString('utf8');
            if (message.type === 'response' && this.pending.has(message.request_seq)) {
                this.pending.get(message.request_seq)(message);
                this.pending.delete(message.request_seq);
            }
        }
    }

    request(command, args) {
        const seq = ++this.seq;
        this.proc.stdin.write(JSON.stringify({ seq, type: 'request', command, arguments: args }) + '\n');
        return new Promise((resolve) => this.pending.set(seq, resolve));
    }

    notify(command, args) {
        this.proc.stdin.write(JSON.stringify({ seq: ++this.seq, type: 'request', command, arguments: args }) + '\n');
    }

    close() {
        this.proc.kill();
    }
}

/** Abre um arquivo com o cursor em ¦ e devolve os nomes sugeridos. */
async function completionsAt(client, file, source) {
    const offset = source.indexOf('¦');
    const text = source.slice(0, offset) + source.slice(offset + 1);
    fs.writeFileSync(file, text);
    const before = text.slice(0, offset).split('\n');
    client.notify('open', { file, fileContent: text });
    const response = await client.request('completionInfo', {
        file,
        line: before.length,
        offset: before[before.length - 1].length + 1,
        includeExternalModuleExports: false
    });
    client.notify('close', { file });
    return response.body ? response.body.entries.map((e) => e.name) : [];
}

const server = tsserverPath();

test('tsserver com o plugin: tipos de Vigia e Vitrine em .js soltos', { skip: !server && 'tsserver não encontrado' }, async () => {
    assert.ok(fs.existsSync(path.join(ROOT, 'node_modules/vigia-vitrine-ts-plugin/types/vigia.d.ts')), 'rode npm run build');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vigia-ts-'));
    const client = new Client(server);
    try {
        const file = path.join(dir, 'app.js');

        let names = await completionsAt(client, file, 'Vigia.http.¦');
        assert.ok(names.includes('post'), 'Vigia.http.post');

        names = await completionsAt(client, file, "Vigia.form('#x', { ¦ });");
        assert.ok(names.includes('validateOn') && names.includes('onSuccess'), 'opções do formulário');

        names = await completionsAt(client, file, "Vigia.form('#x', { validateOn: '¦' });");
        assert.deepEqual(names.sort(), ['blur', 'input', 'submit']);

        names = await completionsAt(client, file, "Vigia.mask(document.body, '¦');");
        assert.ok(names.includes('cpf_cnpj'), 'nomes de máscara');

        names = await completionsAt(client, file, "Vitrine.create('#p').¦");
        assert.ok(names.includes('selectedIds'), 'instância da Vitrine');

        names = await completionsAt(client, file, "document.addEventListener('vigia:¦');");
        assert.ok(names.includes('vigia:success'), 'eventos do DOM');
    } finally {
        client.close();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('tsserver com o plugin: projeto que já tem vigia.d.ts não recebe duas cópias', { skip: !server && 'tsserver não encontrado' }, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vigia-ts-'));
    const client = new Client(server);
    try {
        fs.mkdirSync(path.join(dir, 'types'));
        fs.copyFileSync(path.join(ROOT, 'ts-plugin/types/vigia.d.ts'), path.join(dir, 'types/vigia.d.ts'));
        fs.copyFileSync(path.join(ROOT, 'ts-plugin/types/vitrine.d.ts'), path.join(dir, 'types/vitrine.d.ts'));
        fs.writeFileSync(path.join(dir, 'jsconfig.json'), JSON.stringify({ compilerOptions: { checkJs: true }, include: ['**/*.js', 'types/*.d.ts'] }));
        const file = path.join(dir, 'app.js');
        const text = "Vigia.http.post('x');\n";
        fs.writeFileSync(file, text);
        client.notify('open', { file, fileContent: text });
        const semantic = await client.request('semanticDiagnosticsSync', { file });
        const messages = (semantic.body || []).map((d) => d.text);
        assert.ok(!messages.some((m) => /redeclare|Duplicate/i.test(m)), messages.join('\n'));
        const names = await completionsAt(client, file, 'Vigia.¦');
        assert.ok(names.includes('http'));
    } finally {
        client.close();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
