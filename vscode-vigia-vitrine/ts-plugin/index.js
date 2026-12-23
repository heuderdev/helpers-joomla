'use strict';

/**
 * Plugin do TS server: acrescenta types/vigia.d.ts e types/vitrine.d.ts a todo
 * projeto JS/TS aberto no VS Code, então `Vigia.` e `Vitrine.` ganham
 * autocompletar, assinaturas e documentação sem jsconfig nem /// <reference>.
 *
 * Não injeta um arquivo que o projeto já tem (ex.: o próprio repositório dos
 * helpers, ou um projeto que copiou vigia.d.ts), para não declarar Vigia duas vezes.
 *
 * Configuração (enviada pela extensão): { enabled: boolean }
 */

const path = require('path');

const TYPES = {
    vigia: path.join(__dirname, 'types', 'vigia.d.ts'),
    vitrine: path.join(__dirname, 'types', 'vitrine.d.ts')
};

/** Nomes de arquivo que já declaram cada biblioteca. */
const ALREADY = {
    vigia: /(^|[\\/])vigia(-laravel)?\.d\.ts$/i,
    vitrine: /(^|[\\/])vitrine\.d\.ts$/i
};

function init() {
    let enabled = true;
    const projects = new Set();

    function extraFiles(existing) {
        if (!enabled) {
            return [];
        }
        const own = new Set(Object.values(TYPES));
        const others = existing.filter((file) => !own.has(file));
        const extra = [];
        for (const lib of Object.keys(TYPES)) {
            if (!others.some((file) => ALREADY[lib].test(file))) {
                extra.push(TYPES[lib]);
            }
        }
        return extra;
    }

    return {
        create(info) {
            const host = info.languageServiceHost;
            const original = host.getScriptFileNames.bind(host);

            host.getScriptFileNames = () => {
                const names = original();
                return names.concat(extraFiles(names).filter((file) => !names.includes(file)));
            };

            projects.add(info.project);
            info.project.projectService.logger.info('[vigia-vitrine] tipos do Vigia.js/Vitrine.js ativos em ' + info.project.getProjectName());

            return info.languageService;
        },

        getExternalFiles(project) {
            if (!enabled || typeof project.getRootFiles !== 'function') {
                return [];
            }
            return extraFiles(project.getRootFiles());
        },

        onConfigurationChanged(config) {
            const next = !config || config.enabled !== false;
            if (next === enabled) {
                return;
            }
            enabled = next;
            for (const project of projects) {
                try {
                    project.markAsDirty();
                    project.refreshDiagnostics && project.refreshDiagnostics();
                } catch (e) {
                    // projeto já fechado
                }
            }
        }
    };
}

module.exports = init;
