'use strict';

const vscode = require('vscode');

const KINDS = {
    attribute: vscode.CompletionItemKind.Property,
    value: vscode.CompletionItemKind.Value,
    rule: vscode.CompletionItemKind.Keyword,
    mask: vscode.CompletionItemKind.EnumMember,
    format: vscode.CompletionItemKind.EnumMember,
    method: vscode.CompletionItemKind.Method,
    property: vscode.CompletionItemKind.Field,
    event: vscode.CompletionItemKind.Event,
    field: vscode.CompletionItemKind.Variable
};

const DOC_PAGES = { vigia: 'vigia-js.html', vitrine: 'vitrine-js.html', validation: 'validation-helper.html' };

/** Aspas, barra das regras, dois-pontos, vírgula, ponto, hífen, @ e ( abrem a lista sozinhos. */
const TRIGGERS = ['"', "'", '|', ':', ',', '.', '-', '@', '(', '{'];

function docsLink(item) {
    const base = vscode.workspace.getConfiguration('vigiaVitrine').get('docsBaseUrl', '');
    if (!base || !item.lib || !item.anchor) {
        return '';
    }
    const url = base.replace(/\/?$/, '/') + DOC_PAGES[item.lib] + '#' + item.anchor;
    return '\n\n[Documentação](' + url + ')';
}

function markdown(text) {
    const md = new vscode.MarkdownString(text);
    md.isTrusted = false;
    return md;
}

function toCompletionItem(document, result, item) {
    const completion = new vscode.CompletionItem(item.label, KINDS[item.kind] || vscode.CompletionItemKind.Text);
    completion.detail = item.detail;
    if (item.doc) {
        completion.documentation = markdown(item.doc + docsLink(item));
    }
    if (item.insertText) {
        completion.insertText = item.snippet ? new vscode.SnippetString(item.insertText) : item.insertText;
    }
    if (item.sortText) {
        completion.sortText = item.sortText;
    }
    if (item.filterText) {
        completion.filterText = item.filterText;
    }
    completion.range = new vscode.Range(document.positionAt(result.from), document.positionAt(result.to));
    if (item.retrigger) {
        completion.command = { command: 'editor.action.triggerSuggest', title: 'Sugerir' };
    }
    return completion;
}

function register(context, engine) {
    const config = vscode.workspace.getConfiguration('vigiaVitrine');
    const markup = config.get('languages', ['html', 'php', 'blade']);
    const scripts = config.get('ruleStringsInJs', true)
        ? ['javascript', 'typescript', 'javascriptreact', 'typescriptreact']
        : [];
    const selector = markup.concat(scripts).flatMap((language) => [
        { language, scheme: 'file' },
        { language, scheme: 'untitled' }
    ]);

    context.subscriptions.push(
        vscode.languages.registerCompletionItemProvider(selector, {
            provideCompletionItems(document, position) {
                const result = engine.complete(document.getText(), document.offsetAt(position), document.languageId);
                if (!result || !result.items.length) {
                    return undefined;
                }
                return new vscode.CompletionList(result.items.map((item) => toCompletionItem(document, result, item)), false);
            }
        }, ...TRIGGERS),

        vscode.languages.registerHoverProvider(selector, {
            provideHover(document, position) {
                const result = engine.hover(document.getText(), document.offsetAt(position), document.languageId);
                if (!result) {
                    return undefined;
                }
                return new vscode.Hover(
                    markdown(result.doc),
                    new vscode.Range(document.positionAt(result.from), document.positionAt(result.to))
                );
            }
        })
    );
}

module.exports = { register };
