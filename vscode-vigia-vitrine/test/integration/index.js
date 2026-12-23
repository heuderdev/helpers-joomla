'use strict';

/**
 * Teste dentro de um VS Code de verdade (Extension Development Host).
 * Rode com: npm run test:vscode
 */

const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');

async function waitFor(fn, timeoutMs) {
    const end = Date.now() + timeoutMs;
    let last;
    while (Date.now() < end) {
        last = await fn();
        if (last) {
            return last;
        }
        await new Promise((r) => setTimeout(r, 500));
    }
    return last;
}

async function run() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vigia-vscode-'));
    const failures = [];
    const out = process.env.VIGIA_IT_OUT;
    if (out) {
        fs.writeFileSync(out, '');
    }
    const check = (name, ok) => {
        const line = (ok ? 'ok   ' : 'FAIL ') + name;
        console.log(line);
        if (out) {
            fs.appendFileSync(out, line + '\n');
        }
        if (!ok) {
            failures.push(name);
        }
    };

    const extension = vscode.extensions.getExtension('helpers-joomla.vigia-vitrine-intellisense');
    check('extensão encontrada', !!extension);

    // PHP com HTML e <script>
    const phpFile = path.join(dir, 'default.php');
    fs.writeFileSync(phpFile, [
        '<?php defined(\'_JEXEC\') or die; ?>',
        '<form id="form-cliente" data-vigia action="<?php echo JRoute::_(\'x\'); ?>" method="post">',
        '  <input name="email" data-rules="required|/*R*/">',
        '  <input name="cpf" data-mask="/*M*/">',
        '  <input name="nome" data-vigia-/*A*/>',
        '</form>',
        '<script>',
        'const vigia = Vigia.form(\'#form-cliente\', { rules: { email: \'required|\' } });',
        'Vigia.http./*H*/;',
        'vigia./*I*/;',
        '</script>'
    ].join('\n'));
    const php = await vscode.workspace.openTextDocument(phpFile);
    await vscode.window.showTextDocument(php);
    await waitFor(() => extension && extension.isActive, 10000);
    check('extensão ativa', extension && extension.isActive);

    // Completa na posição de cada marcador /*X*/.
    const at = async (marker) => {
        const offset = php.getText().indexOf(marker);
        const list = await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', php.uri, php.positionAt(offset));
        return list.items.map((item) => (typeof item.label === 'string' ? item.label : item.label.label));
    };

    check('PHP: regras em data-rules', (await at('/*R*/')).includes('cpf'));
    check('PHP: máscaras em data-mask', (await at('/*M*/')).includes('cpf_cnpj'));
    check('PHP: atributos data-vigia-*', (await at('/*A*/')).includes('data-vigia-validate-on'));
    check('PHP: membros de Vigia.http no <script>', (await at('/*H*/')).includes('post'));
    check('PHP: instância inferida no <script>', (await at('/*I*/')).includes('showErrors'));

    const hovers = await vscode.commands.executeCommand('vscode.executeHoverProvider', php.uri, php.positionAt(php.getText().indexOf('data-vigia ') + 3));
    check('PHP: documentação ao passar o mouse', hovers.some((h) => h.contents.some((c) => /Ativa o Vigia/.test(c.value || c))));

    // JS: tipos pelo plugin do TS server
    const jsFile = path.join(dir, 'app.js');
    fs.writeFileSync(jsFile, "Vigia.http.\nVigia.form('#x', { validateOn: '' });\n");
    const js = await vscode.workspace.openTextDocument(jsFile);
    await vscode.window.showTextDocument(js);
    const jsLabels = await waitFor(async () => {
        const list = await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', js.uri, new vscode.Position(0, 11));
        const labels = list.items.map((item) => (typeof item.label === 'string' ? item.label : item.label.label));
        return labels.includes('post') ? labels : null;
    }, 60000);
    check('JS: Vigia.http.post pelo plugin do TS server', !!jsLabels);

    const values = await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', js.uri, new vscode.Position(1, 32));
    const valueLabels = values.items.map((item) => (typeof item.label === 'string' ? item.label : item.label.label));
    check('JS: valores de validateOn', ['blur', 'input', 'submit'].every((v) => valueLabels.includes(v)));

    fs.rmSync(dir, { recursive: true, force: true });
    if (out) {
        fs.appendFileSync(out, failures.length ? 'FALHOU\n' : 'PASSOU\n');
    }
    if (failures.length) {
        throw new Error(failures.length + ' falha(s): ' + failures.join(', '));
    }
}

module.exports = { run };
