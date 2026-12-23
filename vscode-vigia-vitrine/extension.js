'use strict';

const vscode = require('vscode');
const catalog = require('./src/catalog');
const api = require('./data/api.json');
const { createEngine } = require('./src/engine');
const providers = require('./src/providers');

const PLUGIN = 'vigia-vitrine-ts-plugin';

/** Liga/desliga o plugin do TS server (tipos de Vigia e Vitrine em arquivos .js/.ts). */
async function configureTsPlugin() {
    const extension = vscode.extensions.getExtension('vscode.typescript-language-features');
    if (!extension) {
        return;
    }
    try {
        const exports = extension.isActive ? extension.exports : await extension.activate();
        const tsApi = exports && exports.getAPI && exports.getAPI(0);
        if (tsApi) {
            const enabled = vscode.workspace.getConfiguration('vigiaVitrine').get('typescriptPlugin.enable', true);
            tsApi.configurePlugin(PLUGIN, { enabled });
        }
    } catch (e) {
        console.warn('[vigia-vitrine] não foi possível configurar o plugin do TypeScript:', e);
    }
}

function activate(context) {
    const engine = createEngine(catalog, api);
    providers.register(context, engine);
    configureTsPlugin();

    context.subscriptions.push(
        vscode.workspace.onDidChangeConfiguration((event) => {
            if (event.affectsConfiguration('vigiaVitrine.typescriptPlugin.enable')) {
                configureTsPlugin();
            }
            if (event.affectsConfiguration('vigiaVitrine.languages') || event.affectsConfiguration('vigiaVitrine.ruleStringsInJs')) {
                vscode.window.showInformationMessage(
                    'Vigia/Vitrine: recarregue a janela para aplicar a mudança de linguagens.',
                    'Recarregar'
                ).then((choice) => {
                    if (choice) {
                        vscode.commands.executeCommand('workbench.action.reloadWindow');
                    }
                });
            }
        })
    );
}

function deactivate() {}

module.exports = { activate, deactivate };
