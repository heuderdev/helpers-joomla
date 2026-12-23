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
    const labelsAt = async (doc, marker) => {
        const offset = doc.getText().indexOf(marker);
        const list = await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', doc.uri, doc.positionAt(offset));
        return list.items.map((item) => (typeof item.label === 'string' ? item.label : item.label.label));
    };
    const hoverText = async (doc, needle) => {
        const hovers = await vscode.commands.executeCommand('vscode.executeHoverProvider', doc.uri, doc.positionAt(doc.getText().indexOf(needle) + 3));
        return hovers.map((h) => h.contents.map((c) => c.value || c).join('\n')).join('\n');
    };

    check('PHP: linguagem do arquivo é php (' + php.languageId + ')', php.languageId === 'php');
    check('PHP: regras em data-rules', (await labelsAt(php, '/*R*/')).includes('cpf'));
    check('PHP: máscaras em data-mask', (await labelsAt(php, '/*M*/')).includes('cpf_cnpj'));
    check('PHP: atributos data-vigia-*', (await labelsAt(php, '/*A*/')).includes('data-vigia-validate-on'));
    check('PHP: membros de Vigia.http no <script>', (await labelsAt(php, '/*H*/')).includes('post'));
    check('PHP: instância inferida no <script>', (await labelsAt(php, '/*I*/')).includes('showErrors'));
    check('PHP: documentação ao passar o mouse', /Ativa o Vigia/.test(await hoverText(php, 'data-vigia ')));

    // Controller PHP: regras, mensagens e rótulos do ValidationHelper
    const controllerFile = path.join(dir, 'ClienteController.php');
    fs.writeFileSync(controllerFile, [
        '<?php',
        'class LojaControllerCliente extends JControllerLegacy',
        '{',
        '    public function salvar()',
        '    {',
        '        $regras = [',
        "            'cpf'      => 'required|/*V*/',",
        "            'senha'    => 'required|min_length:8',",
        "            'confirma' => 'same:/*S*/',",
        "            'email'    => ['required', 'email', 'unique' => fn ($v) => true],",
        '        ];',
        "        $r = ValidationHelper::validate($_POST, $regras, ['/*K*/' => 'x', 'required' => 'O :/*T*/'], ['/*L*/' => 'CPF']);",
        '    }',
        '}'
    ].join('\n'));
    const controller = await vscode.workspace.openTextDocument(controllerFile);
    await vscode.window.showTextDocument(controller);
    const regras = await labelsAt(controller, '/*V*/');
    check('Controller: regras do ValidationHelper em $regras', regras.includes('cpf_cnpj') && regras.includes('max_length'));
    check('Controller: regra só do navegador fica de fora', !regras.includes('confirmed'));
    check('Controller: same: sugere campos do array', (await labelsAt(controller, '/*S*/')).includes('senha'));
    const chaves = await labelsAt(controller, '/*K*/');
    check('Controller: chaves de mensagens (campo. e regras)', chaves.includes('cpf') && chaves.includes('required'));
    check('Controller: marcadores nas mensagens', (await labelsAt(controller, '/*T*/')).includes(':field'));
    check('Controller: chaves de rótulos', (await labelsAt(controller, '/*L*/')).includes('confirma'));
    check('Controller: hover na regra', /Recebe uma função/.test(await hoverText(controller, "'unique'")));

    // HTML puro: lista da Vitrine, Alpine e <script>
    const htmlFile = path.join(dir, 'lista.html');
    fs.writeFileSync(htmlFile, [
        '<!DOCTYPE html>',
        '<div id="pedidos" data-vitrine="/api/pedidos" data-vitrine-pagination="/*P*/">',
        '  <tbody data-vitrine-items></tbody>',
        '  <template data-vitrine-template><td data-field="total" data-format="/*F*/"></td></template>',
        '</div>',
        '<form x-data="vigia({ /*X*/ })" data-vi/*A*/>',
        '  <input name="cpf" data-rules="required|/*R*/">',
        '</form>',
        '<script>',
        'const lista = Vitrine.create(\'#pedidos\');',
        'lista./*L*/;',
        '</script>'
    ].join('\n'));
    const html = await vscode.workspace.openTextDocument(htmlFile);
    await vscode.window.showTextDocument(html);
    check('HTML: linguagem do arquivo é html (' + html.languageId + ')', html.languageId === 'html');
    check('HTML: estilos de data-vitrine-pagination', (await labelsAt(html, '/*P*/')).includes('jpaginate'));
    check('HTML: formatos em data-format', (await labelsAt(html, '/*F*/')).includes('money'));
    check('HTML: opções em x-data="vigia({})"', (await labelsAt(html, '/*X*/')).includes('validateOn'));
    check('HTML: atributos data-vigia-*', (await labelsAt(html, '/*A*/')).includes('data-vigia-validate-on'));
    check('HTML: regras em data-rules', (await labelsAt(html, '/*R*/')).includes('cpf'));
    check('HTML: instância da Vitrine no <script>', (await labelsAt(html, '/*L*/')).includes('selectedIds'));
    check('HTML: documentação ao passar o mouse', /Ativa a Vitrine/.test(await hoverText(html, 'data-vitrine=')));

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
