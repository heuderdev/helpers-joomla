'use strict';

/**
 * Motor de autocompletar e documentação do Vigia.js e do Vitrine.js.
 *
 * Não depende do VS Code (testado com node:test em test/engine.test.js):
 * recebe o texto do documento e a posição, devolve itens simples que
 * src/providers.js converte em CompletionItem / Hover.
 *
 * Entende:
 *  - atributos do HTML (data-vigia-*, data-rules, data-mask, data-vitrine-*…) e os valores deles;
 *  - regras dentro de data-rules e de textos JS em `rules: {…}` ('required|cpf|…');
 *  - JS dentro de <script> e de atributos do Alpine (x-data, x-text, @click…) em HTML/PHP:
 *    membros de Vigia/Vitrine e das instâncias, chaves das opções, nomes de máscaras,
 *    formatos, eventos e as chaves dos campos do formulário da própria página.
 *
 * Em arquivos .js/.ts o TS server (com o plugin da extensão) já cobre membros e opções;
 * aqui só entram as regras dentro de textos.
 */

const MARKUP_JS_ATTR = /^(x-[\w:.-]+|@[\w:.-]+|:[\w.-]+|v-[\w:.-]+)$/;
const JS_LANGUAGES = new Set(['javascript', 'typescript', 'javascriptreact', 'typescriptreact']);

/** Opções (objeto literal) aceitas por cada chamada: chamada -> { índice do argumento: tipo }. */
const CALL_OBJECTS = [
    { callee: /(^|\.)Vigia\.form$/, args: { 1: 'VigiaFormOptions' } },
    { callee: /(^|\.)Vigia\.config$/, args: { 0: 'VigiaConfig' } },
    { callee: /(^|\.)Vitrine\.(create|of)$/, args: { 1: 'VitrineOptions' } },
    { callee: /(^|\.)Vitrine\.config$/, args: { 0: 'VitrineConfig' } },
    { callee: /^vigia$/, args: { 0: 'VigiaFormOptions' } },
    { callee: /\.configure$/, args: { 0: 'VigiaFormOptions' } },
    { callee: /\.action$/, args: { 0: 'VitrineActionOptions' } },
    { callee: /(^|\.)http\.(get|post|put|patch|delete)$/, args: { 2: 'VigiaRequestOptions' } },
    { callee: /(^|\.)http\.request$/, args: { 0: 'VigiaRequestOptions' } },
    { callee: /(^|\.)Vigia\.validate$/, args: { 1: '#rules', 2: '#fields', 3: '#fields' } },
    { callee: /\.(showErrors|setErrors)$/, args: { 0: '#fields' } }
];

/** Chamadas do ValidationHelper: qual argumento é regras, mensagens ou rótulos. */
const PHP_CALLS = (() => {
    const full = { args: { 1: 'rules', 2: 'messages', 3: 'labels' }, rulesArg: 1 };
    return {
        'ValidationHelper::validate': full,
        'ValidationHelper::passes': full,
        'ValidationHelper::fails': full,
        'ValidationHelper::clientConfig': { args: { 0: 'rules', 1: 'messages', 2: 'labels' }, rulesArg: 0 },
        'ValidationHelper::setMessages': { args: { 0: 'messages' } },
        'ValidationHelper::setCustomMessages': { args: { 0: 'messages' } },
        'ValidationHelper::setLabels': { args: { 0: 'labels' } }
    };
})();

/** Chaves de opções que guardam regras, mensagens ou rótulos (SheetToTableHelper, CsvHelper...). */
const PHP_KEYS = { rules: 'rules', regras: 'rules', messages: 'messages', mensagens: 'messages', labels: 'labels', rotulos: 'labels' };

/** Marcadores aceitos nas mensagens do ValidationHelper. */
const PHP_MARKERS = [
    { name: 'field', doc: 'Rótulo do campo.', rules: 'todas' },
    { name: 'value', doc: 'O parâmetro da regra.', rules: 'min, max, min_length, max_length, length, file_size' },
    { name: 'min', doc: 'Limite mínimo.', rules: 'between' },
    { name: 'max', doc: 'Limite máximo.', rules: 'between' },
    { name: 'other', doc: 'Rótulo do outro campo.', rules: 'same, different, required_with' },
    { name: 'date', doc: 'Rótulo do campo de referência, ou a data ("hoje", "amanhã"...).', rules: 'after, before, after_or_equal, before_or_equal' }
];

function createEngine(catalog, api) {
    const rulesByName = new Map(catalog.rules.map((r) => [r.name, r]));
    const masksByName = new Map(catalog.masks.map((m) => [m.name, m]));
    const formatsByName = new Map(catalog.formats.map((f) => [f.name, f]));
    const attributeItems = buildAttributeItems(catalog);
    const attributesByName = new Map(catalog.attributes.map((a) => [a.name, a]));

    // -------------------------------------------------------------------
    // Itens
    // -------------------------------------------------------------------

    function ruleItems(token, used, options) {
        const php = !!(options && options.php);
        return catalog.rules
            .filter((rule) => !used.has(rule.name) && (!php || rule.server))
            .map((rule) => ({
                label: rule.name,
                kind: 'rule',
                detail: (rule.params ? rule.name + ':' + rule.params : rule.name) + (rule.server || php ? '' : '  (só no navegador)'),
                doc: php ? phpRuleDoc(rule) : ruleDoc(rule),
                lib: php ? 'validation' : undefined,
                anchor: php ? rule.phpAnchor || 'catalogo' : undefined,
                insertText: rule.snippet ? rule.name + ':' + rule.snippet : (rule.params && rule.values ? rule.name + ':' : rule.name),
                snippet: !!rule.snippet,
                retrigger: !rule.snippet && !!rule.values && !!rule.params,
                sortText: (rule.server ? '0' : '1') + rule.name
            }));
    }

    function ruleDoc(rule) {
        const lines = ['**' + rule.name + '**' + (rule.params ? ' `:' + rule.params + '`' : ''), '', rule.doc];
        lines.push('', rule.server ? '_Também validada no PHP (ValidationHelper)._' : '_Só no navegador: valide também no PHP._');
        return lines.join('\n');
    }

    /** Documentação da regra vista do PHP (ValidationHelper). */
    function phpRuleDoc(rule) {
        const lines = ['**' + rule.name + '**' + (rule.params ? ' `:' + rule.params + '`' : ''), '', rule.phpDoc || rule.doc];
        if (rule.browser === false) {
            lines.push('', '_Só o PHP confere: o Vigia.js deixa passar no navegador._');
        }
        return lines.join('\n');
    }

    function ruleParamItems(ruleName, ctx) {
        const rule = rulesByName.get(ruleName);
        if (!rule) {
            return [];
        }
        const items = (rule.values || []).map((value) => ({ label: value, kind: 'value', detail: rule.name, doc: rule.doc }));
        if (rule.fieldParam) {
            for (const field of ctx.fields()) {
                items.push({ label: field, kind: 'field', detail: 'campo do formulário', sortText: '1' + field });
            }
        }
        return items;
    }

    function maskItems() {
        return catalog.masks.map((mask) => ({
            label: mask.name,
            kind: 'mask',
            detail: mask.example,
            doc: maskDoc(mask)
        }));
    }

    function maskDoc(mask) {
        return '**Máscara `' + mask.name + '`**\n\n' + mask.example + '\n\nCom `data-unmask`: `' + mask.unmasked + '`';
    }

    function formatItems() {
        return catalog.formats.map((format) => ({ label: format.name, kind: 'format', detail: format.doc, doc: '**Formato `' + format.name + '`**\n\n' + format.doc }));
    }

    function eventItems(libs, prefixed) {
        const items = [];
        for (const lib of libs) {
            for (const event of catalog.events[lib]) {
                const label = prefixed ? lib + ':' + event.name : event.name;
                items.push({ label, kind: 'event', detail: lib === 'vigia' ? 'Vigia.js' : 'Vitrine.js', doc: '**' + lib + ':' + event.name + '**\n\n' + event.doc });
            }
        }
        return items;
    }

    function fieldItems(ctx, quoteKeys) {
        return ctx.fields().map((field) => ({
            label: field,
            kind: 'field',
            detail: 'campo do formulário',
            insertText: quoteKeys ? keyLiteral(field) + ': \'$1\'' : field,
            snippet: !!quoteKeys
        }));
    }

    function memberItems(typeId) {
        const type = api.types[typeId];
        if (!type) {
            return [];
        }
        return type.members.map((member) => ({
            label: member.name,
            kind: member.kind,
            detail: member.signatures ? member.signatures[0] : member.name + ': ' + (member.typeText || 'any'),
            doc: memberDoc(member)
        }));
    }

    function memberDoc(member) {
        const code = member.signatures ? member.signatures.join('\n') : member.name + ': ' + (member.typeText || 'any');
        return '```ts\n' + code + '\n```' + (member.doc ? '\n\n' + member.doc : '');
    }

    function optionKeyItems(typeId) {
        const type = api.types[typeId];
        if (!type) {
            return [];
        }
        return type.members.map((member) => {
            let insertText = member.name + ': $1';
            if (member.values && member.values.length) {
                insertText = member.name + ": '${1|" + member.values.join(',') + "|}'";
            } else if (member.kind === 'method') {
                insertText = member.name + '(' + paramNames(member.signatures[0]).join(', ') + ') {\n\t$0\n}';
            } else if (/^boolean( \| undefined)?$/.test(member.typeText || '')) {
                insertText = member.name + ': ${1|true,false|}';
            } else if (member.type || /^Record</.test(member.typeText || '')) {
                insertText = member.name + ': {\n\t$0\n}';
            } else if (/^string( \| undefined)?$/.test(member.typeText || '')) {
                insertText = member.name + ": '$1'";
            }
            return {
                label: member.name,
                kind: 'property',
                detail: member.signatures ? member.signatures[0] : member.name + ': ' + (member.typeText || 'any'),
                doc: memberDoc(member),
                insertText,
                snippet: true,
                sortText: (member.kind === 'method' ? '1' : '0') + member.name
            };
        });
    }

    function optionMember(typeId, key) {
        const type = api.types[typeId];
        return type ? type.members.find((m) => m.name === key) : null;
    }

    // -------------------------------------------------------------------
    // Contexto da página (campos, ids, variáveis)
    // -------------------------------------------------------------------

    function pageContext(fullText) {
        let fields = null;
        let variables = null;
        return {
            fields() {
                if (!fields) {
                    fields = harvestFields(fullText);
                }
                return fields;
            },
            variables() {
                if (!variables) {
                    variables = inferVariables(fullText, resolveChain);
                }
                return variables;
            },
            ids() {
                return harvestIds(fullText);
            },
            alpine: /x-data\s*=\s*["']\s*vigia\s*\(/.test(fullText)
        };
    }

    // -------------------------------------------------------------------
    // Resolução de expressões (Vigia.http.post…)
    // -------------------------------------------------------------------

    /** Resolve "Vigia.form('#x')" ou "vigia" até o id de um tipo do api.json. */
    function resolveChain(expression, variables, awaited) {
        const parts = splitChain(expression);
        if (!parts.length) {
            return null;
        }
        let typeId = null;
        const first = parts[0];
        if (api.roots[first.name]) {
            typeId = api.roots[first.name];
        } else if (variables && variables[first.name]) {
            typeId = variables[first.name];
        } else if (first.name === 'form' && first.call) {
            typeId = 'VigiaForm'; // Alpine: form() devolve a instância
            return parts.length === 1 ? typeId : resolveRest(typeId, parts.slice(1), awaited);
        } else {
            return null;
        }
        if (first.call) {
            return null;
        }
        return resolveRest(typeId, parts.slice(1), awaited);
    }

    function resolveRest(typeId, parts, awaited) {
        for (let i = 0; i < parts.length; i++) {
            const part = parts[i];
            const type = api.types[typeId];
            const member = type && type.members.find((m) => m.name === part.name);
            if (!member) {
                return null;
            }
            if (part.call) {
                if (!member.returns || (member.async && !(awaited && i === parts.length - 1))) {
                    return null;
                }
                typeId = member.returns;
            } else {
                if (!member.type) {
                    return null;
                }
                typeId = member.type;
            }
        }
        return typeId;
    }

    // -------------------------------------------------------------------
    // Completar
    // -------------------------------------------------------------------

    function complete(text, offset, languageId) {
        if (JS_LANGUAGES.has(languageId)) {
            const js = analyzeJs(text.slice(0, offset));
            if (!js || !js.string) {
                return null;
            }
            return stringCompletion(js, offset, pageContext(''), { jsFile: true });
        }

        const masked = maskServerCode(text);
        if (masked.isServerCode(offset)) {
            return phpCompletion(text, offset, masked.rangeAt(offset));
        }
        const code = masked.text;
        const ctx = pageContext(code);

        const script = scriptAt(code, offset);
        if (script !== null) {
            return jsCompletion(code.slice(script, offset), offset, ctx, {});
        }

        const tag = tagAt(code, offset);
        if (!tag) {
            return null;
        }
        if (tag.type === 'name') {
            return attributeNameCompletion(code, tag, offset, ctx);
        }
        return attributeValueCompletion(code, tag, offset, ctx);
    }

    function attributeNameCompletion(code, tag, offset, ctx) {
        let end = offset;
        while (end < code.length && /[^\s"'>\/=]/.test(code[end])) {
            end++;
        }
        const hasValue = code[end] === '=';
        const items = attributeItems.map((item) => {
            if (!hasValue || item.bare) {
                return item;
            }
            return Object.assign({}, item, { insertText: item.label, snippet: false, retrigger: false });
        });
        const alpine = ctx.alpine || /x-data/.test(tag.text);
        return {
            from: tag.nameStart,
            to: end,
            items: alpine ? items : items.filter((item) => !item.alpineOnly)
        };
    }

    function attributeValueCompletion(code, tag, offset, ctx) {
        const name = tag.name.toLowerCase();
        const value = code.slice(tag.valueStart, offset);

        if (MARKUP_JS_ATTR.test(name)) {
            if (/^x-mask$/.test(name)) {
                const js = analyzeJs(value);
                if (js && js.string) {
                    return { from: js.string.start + tag.valueStart, to: offset, items: maskItems() };
                }
            }
            return jsCompletion(value, offset, ctx, { inAttribute: true });
        }

        if (name === 'data-vigia-rules') {
            return jsCompletion(value, offset, ctx, { prefix: 'rules:' });
        }
        if (name === 'data-vigia-messages' || name === 'data-vigia-labels' || name === 'data-vigia-errors') {
            return jsCompletion(value, offset, ctx, { prefix: 'Vigia.validate(a, b, ' });
        }
        if (name === 'data-vigia') {
            return jsCompletion(value, offset, ctx, { prefix: 'Vigia.form(el, ' });
        }

        if (name === 'data-rules') {
            return ruleStringCompletion(value, offset, ctx);
        }

        const attribute = attributesByName.get(name);
        if (!attribute || !attribute.values) {
            return null;
        }
        let items;
        if (attribute.values === 'masks') {
            items = maskItems();
        } else if (attribute.values === 'formats') {
            items = formatItems();
        } else if (attribute.values === 'fields') {
            items = fieldItems(ctx, false);
        } else if (attribute.values === 'rules') {
            return ruleStringCompletion(value, offset, ctx);
        } else {
            items = attribute.values.map((v) => ({ label: v.name, kind: 'value', detail: attribute.name, doc: v.doc || attribute.doc }));
        }
        return { from: tag.valueStart, to: offset, items };
    }

    /** Regras num texto 'required|min:3|…' (data-rules ou string JS). */
    function ruleStringCompletion(value, offset, ctx, options) {
        const pipe = value.lastIndexOf('|');
        const token = value.slice(pipe + 1);
        const tokenStart = offset - token.length;
        const used = new Set(value.split('|').map((t) => t.split(':')[0].trim()).filter(Boolean));
        const colon = token.indexOf(':');
        if (colon >= 0) {
            const ruleName = token.slice(0, colon).trim();
            const params = token.slice(colon + 1);
            const comma = params.lastIndexOf(',');
            const from = tokenStart + colon + 1 + comma + 1;
            return { from, to: offset, items: ruleParamItems(ruleName, ctx) };
        }
        used.delete(token.trim());
        return { from: tokenStart, to: offset, items: ruleItems(token, used, options) };
    }

    /**
     * JS antes do cursor (de <script>, de um atributo do Alpine ou de JSON num atributo).
     * options.prefix: texto virtual posto antes (ex.: 'rules:' para data-vigia-rules).
     */
    function jsCompletion(source, offset, ctx, options) {
        const prefix = options.prefix || '';
        const js = analyzeJs(prefix + source);
        if (!js) {
            return null;
        }
        if (js.string) {
            return stringCompletion(js, offset, ctx, options);
        }

        const code = prefix + source;

        // Membro: Vigia.http.|  vigia.|  form().|
        const member = /([A-Za-z_$][\w$]*(?:\s*\([^()]*\))?(?:\s*\.\s*[A-Za-z_$][\w$]*(?:\s*\([^()]*\))?)*)\s*\.\s*([\w$]*)$/.exec(code);
        if (member) {
            const before = code.slice(0, member.index);
            const awaited = /\bawait\s*\(?\s*$/.test(before);
            const typeId = resolveChain(member[1], ctx.variables(), awaited);
            if (!typeId) {
                return null;
            }
            return { from: offset - member[2].length, to: offset, items: memberItems(typeId) };
        }

        // Chave de objeto: Vigia.form('#x', { valid|
        const top = js.stack[js.stack.length - 1];
        const keyMatch = top ? /^\s*([\w$]*)$/.exec(code.slice(top.lastSep + 1)) : null;
        if (top && top.char === '{' && keyMatch) {
            const objectType = resolveObject(js, js.stack.length - 1, ctx);
            const partial = keyMatch[1];
            if (objectType && objectType.kind === 'options') {
                return { from: offset - partial.length, to: offset, items: optionKeyItems(objectType.type) };
            }
            if (objectType && (objectType.kind === 'rules' || objectType.kind === 'fields')) {
                return { from: offset - partial.length, to: offset, items: fieldItems(ctx, true).map((item) => Object.assign(item, { retrigger: objectType.kind === 'rules' })) };
            }
        }

        // Identificador solto dentro de um componente Alpine vigia(): error, hasError, loading…
        if (options.inAttribute && ctx.alpine) {
            const word = /(^|[^\w$.])([A-Za-z_$][\w$]*)$/.exec(code);
            if (word) {
                return {
                    from: offset - word[2].length,
                    to: offset,
                    items: catalog.alpine.members.map((m) => ({
                        label: m.name,
                        kind: m.kind,
                        detail: m.signature || m.name,
                        doc: '**Alpine: vigia()**\n\n' + m.doc,
                        sortText: '0' + m.name
                    }))
                };
            }
        }
        return null;
    }

    /** Cursor dentro de um texto JS: decide pelo que vem antes das aspas. */
    function stringCompletion(js, offset, ctx, options) {
        const code = js.code;
        const value = code.slice(js.string.start);
        const from = offset - value.length;
        const top = js.stack[js.stack.length - 1];
        const index = js.stack.length - 1;

        if (top && top.char === '(') {
            const callee = calleeBefore(code, top.pos);
            const arg = top.commas;
            if (/(^|\.)mask(\.format|\.unmask)?$/.test(callee) && arg === 1) {
                return { from, to: offset, items: maskItems() };
            }
            if (/(^|\.)formats\.format$/.test(callee) && arg === 1) {
                return { from, to: offset, items: formatItems() };
            }
            if (/(^|\.)(add|remove)EventListener$/.test(callee) && arg === 0) {
                return { from, to: offset, items: eventItems(['vigia', 'vitrine'], true) };
            }
            if (/\.on$/.test(callee) && arg === 0) {
                const receiver = callee.replace(/\.on$/, '');
                const typeId = resolveChain(receiver, ctx.variables(), false);
                const libs = typeId === 'VigiaForm' ? ['vigia'] : typeId === 'VitrineInstance' ? ['vitrine'] : ['vigia', 'vitrine'];
                return { from, to: offset, items: eventItems(libs, false) };
            }
            if (/(^|\.)rules\.(test|has)$/.test(callee) && arg === 0) {
                return { from, to: offset, items: ruleItems('', new Set()) };
            }
            if (/(^|[.\s])(error|hasError|validateField)$/.test(callee) && arg === 0 && !options.jsFile) {
                return { from, to: offset, items: fieldItems(ctx, false) };
            }
            if (/(^|\.)(Vigia\.form|Vitrine\.(create|of))$/.test(callee) && arg === 0 && !options.jsFile) {
                const lib = /Vigia/.test(callee) ? 'vigia' : 'vitrine';
                return { from, to: offset, items: ctx.ids().filter((id) => id.lib === lib).map((id) => ({ label: '#' + id.id, kind: 'value', detail: id.tag })) };
            }
        }

        if (top && (top.char === '{' || top.char === '[')) {
            const objectIndex = top.char === '[' ? index - 1 : index;
            const object = js.stack[objectIndex];
            if (object && object.char === '{') {
                const objectType = resolveObject(js, objectIndex, ctx);
                const keyText = code.slice(object.lastSep + 1, top.char === '[' ? top.pos : js.string.start - 1);
                const key = /^\s*(?:(['"])([^'"]*)\1|([\w$]+))\s*:\s*$/.exec(keyText);
                const atKey = top.char === '{' && /^\s*$/.test(keyText);

                if (atKey && objectType) {
                    if (objectType.kind === 'options') {
                        return {
                            from,
                            to: offset,
                            items: optionKeyItems(objectType.type).map((item) => Object.assign({}, item, { insertText: item.label, snippet: false }))
                        };
                    }
                    return { from, to: offset, items: fieldItems(ctx, false) };
                }
                if (key && objectType) {
                    if (objectType.kind === 'rules') {
                        return ruleStringCompletion(value, offset, ctx);
                    }
                    if (objectType.kind === 'options') {
                        const member = optionMember(objectType.type, key[2] || key[3]);
                        if (member && member.values) {
                            return { from, to: offset, items: member.values.map((v) => ({ label: v, kind: 'value', detail: member.name, doc: member.doc })) };
                        }
                    }
                }
            }
        }

        // 'required|cpf' fora de um `rules:` conhecido: só se já parece uma lista de regras.
        if (/\|/.test(value)) {
            const first = value.split('|')[0].split(':')[0];
            if (rulesByName.has(first)) {
                return ruleStringCompletion(value, offset, ctx);
            }
        }
        return null;
    }

    /** Tipo do objeto literal aberto em js.stack[index]. */
    function resolveObject(js, index, ctx) {
        const entry = js.stack[index];
        const parent = js.stack[index - 1];
        const code = js.code;
        const before = code.slice(parent ? parent.lastSep + 1 : 0, entry.pos);

        // Valor de uma propriedade: { rules: {  /  { request: {
        const property = /(?:(['"])([^'"]+)\1|([\w$]+))\s*:\s*$/.exec(before);
        if (property && parent && parent.char === '{') {
            const key = property[2] || property[3];
            if (key === 'rules') {
                return { kind: 'rules' };
            }
            if (key === 'messages' || key === 'labels') {
                return { kind: 'fields' };
            }
            const parentType = resolveObject(js, index - 1, ctx);
            if (parentType && parentType.kind === 'options') {
                const member = optionMember(parentType.type, key);
                if (member && member.type) {
                    return { kind: 'options', type: member.type };
                }
            }
            return null;
        }
        if (property && !parent && key0(property) === 'rules') {
            return { kind: 'rules' }; // data-vigia-rules: prefixo virtual "rules:"
        }

        // Argumento de uma chamada: Vigia.form('#x', {
        if (parent && parent.char === '(') {
            const callee = calleeBefore(code, parent.pos);
            const arg = entry.argIndex;
            for (const rule of CALL_OBJECTS) {
                if (rule.callee.test(callee) && rule.args[arg]) {
                    const target = rule.args[arg];
                    if (target === '#rules') {
                        return { kind: 'rules' };
                    }
                    if (target === '#fields') {
                        return { kind: 'fields' };
                    }
                    return { kind: 'options', type: target };
                }
            }
        }
        return null;
    }

    function key0(match) {
        return match[2] || match[3];
    }

    // -------------------------------------------------------------------
    // PHP: regras, mensagens e rótulos do ValidationHelper
    // -------------------------------------------------------------------

    /**
     * Cursor dentro de um texto PHP: regras ('required|cpf'), chaves de mensagens e rótulos.
     * A ordenação começa com espaço para ficar acima do que outras extensões de PHP (Intelephense,
     * cujo sortText começa com "$") sugerem no mesmo texto.
     */
    function phpCompletion(text, offset, range) {
        const result = phpCompletionItems(text, offset, range);
        if (result) {
            result.items = result.items.map((item) => Object.assign({}, item, { sortText: ' ' + (item.sortText || item.label) }));
        }
        return result;
    }

    function phpCompletionItems(text, offset, range) {
        if (!range) {
            return null;
        }
        const open = /^<\?(?:php\b|=)?/i.exec(text.slice(range[0], range[0] + 6));
        const base = range[0] + (open ? open[0].length : 0);
        if (offset < base) {
            return null;
        }
        const php = analyzePhp(text.slice(base, offset));
        if (!php || !php.string) {
            return null;
        }
        const code = php.code;
        const value = code.slice(php.string.start);
        const from = offset - value.length;
        const stack = php.stack;
        const index = stack.length - 1;
        const top = stack[index];
        const options = { php: true };

        if (top && top.char === '[') {
            const keyText = code.slice(top.lastSep + 1, php.string.start - 1);
            const atKey = /^\s*$/.test(keyText);
            const keyed = /^\s*(['"])([^'"]*)\1\s*=>\s*$/.exec(keyText);
            const role = phpArrayRole(php, index, text, base);

            if (role && role.kind === 'rules' && keyed) {
                return ruleStringCompletion(value, offset, phpFieldContext(text, role), options);
            }
            const parentRole = index > 0 && stack[index - 1].char === '[' ? phpArrayRole(php, index - 1, text, base) : null;
            if (parentRole && parentRole.kind === 'rules' && isArrayValue(code, stack[index - 1], top)) {
                // 'campo' => ['required', 'max_length:150', 'in' => '…']
                if (atKey) {
                    return ruleStringCompletion(value, offset, phpFieldContext(text, parentRole), options);
                }
                if (keyed) {
                    return { from, to: offset, items: ruleParamItems(keyed[2], phpFieldContext(text, parentRole)) };
                }
            }
            if (role && role.kind === 'messages') {
                if (atKey) {
                    return messageKeyCompletion(value, offset, phpFieldContext(text, role));
                }
                const marker = /:(\w*)$/.exec(value);
                if (keyed && marker) {
                    return { from: offset - marker[0].length, to: offset, items: messageMarkerItems() };
                }
            }
            if (role && role.kind === 'labels' && atKey) {
                return { from, to: offset, items: fieldItems(phpFieldContext(text, role), false) };
            }
        }

        // 'required|cpf' fora de um contexto conhecido: só se já parece uma lista de regras.
        if (/\|/.test(value)) {
            const first = value.split('|')[0].split(':')[0];
            const rule = rulesByName.get(first);
            if (rule && rule.server) {
                return ruleStringCompletion(value, offset, phpFieldContext(text, null), options);
            }
        }
        return null;
    }

    /**
     * Papel do array aberto em php.stack[index]: { kind: 'rules'|'messages'|'labels', ... } ou null.
     * Pela chamada (ValidationHelper::validate($d, [...])), pela chave ('rules' => [...]) ou pela
     * variável ($regras = [...], ou uma variável passada a validate()).
     */
    function phpArrayRole(php, index, text, base) {
        const entry = php.stack[index];
        const parent = php.stack[index - 1];
        const code = php.code;

        if (parent && parent.char === '(') {
            const call = phpCalleeBefore(code, parent.pos);
            const roles = call && PHP_CALLS[call];
            if (roles && roles.args[entry.argIndex]) {
                return { kind: roles.args[entry.argIndex], callOpen: base + parent.pos, rulesArg: roles.rulesArg };
            }
            return null;
        }
        if (parent && parent.char === '[') {
            const keyText = code.slice(parent.lastSep + 1, arrayKeywordStart(code, entry.pos));
            const key = /(['"])([^'"]+)\1\s*=>\s*$/.exec(keyText);
            const kind = key && PHP_KEYS[key[2].toLowerCase()];
            return kind ? { kind, open: base + entry.pos, parentOpen: base + parent.pos } : null;
        }
        // Começo de instrução: $regras = [ … ]  /  $this->rules = [ … ]  /  protected $rules = [ … ]
        const before = code.slice(0, arrayKeywordStart(code, entry.pos));
        const statement = before.slice(Math.max(before.lastIndexOf(';'), before.lastIndexOf('{'), before.lastIndexOf('}')) + 1);
        const variable = /(?:\$this->|\$|::\$)(\w+)\s*=\s*$/.exec(statement);
        if (variable) {
            const kind = phpVariableRole(variable[1], text);
            return kind ? { kind, open: base + entry.pos } : null;
        }
        return null;
    }

    /** Campos conhecidos para parâmetros (same:, required_if:) e chaves de mensagens/rótulos. */
    function phpFieldContext(text, role) {
        let fields = null;
        return {
            fields() {
                if (fields) {
                    return fields;
                }
                let open = null;
                if (role && role.kind === 'rules') {
                    open = role.open !== undefined ? role.open : null;
                    if (open === null && role.callOpen !== undefined) {
                        const args = phpScan(text, role.callOpen).args;
                        open = resolvePhpArray(text, args[role.rulesArg]);
                    }
                } else if (role && role.callOpen !== undefined && role.rulesArg !== undefined) {
                    const args = phpScan(text, role.callOpen).args;
                    open = resolvePhpArray(text, args[role.rulesArg]);
                } else if (role && role.parentOpen !== undefined) {
                    const sibling = phpScan(text, role.parentOpen).entries.find((e) => PHP_KEYS[e.key.toLowerCase()] === 'rules');
                    open = sibling ? resolvePhpArray(text, sibling.valueStart) : null;
                }
                if (open === null) {
                    open = firstRulesVariableArray(text);
                }
                const keys = open === null ? [] : phpScan(text, open).entries.map((e) => e.key);
                const html = harvestFields(maskServerCode(text).text);
                fields = Array.from(new Set(keys.concat(html)));
                return fields;
            }
        };
    }

    function messageKeyCompletion(value, offset, ctx) {
        const dot = value.lastIndexOf('.');
        const fields = ctx.fields();
        if (dot > 0 && fields.includes(value.slice(0, dot))) {
            return {
                from: offset - (value.length - dot - 1),
                to: offset,
                items: ruleItems('', new Set(), { php: true }).map((item) => Object.assign(item, { detail: 'mensagem de ' + value.slice(0, dot) + ' nesta regra' }))
            };
        }
        const items = fields.map((field) => ({
            label: field,
            kind: 'field',
            detail: 'campo.regra: mensagem só deste campo',
            insertText: field + '.',
            retrigger: true,
            sortText: '0' + field
        }));
        for (const item of ruleItems('', new Set(), { php: true })) {
            items.push(Object.assign(item, { detail: 'mensagem desta regra em todos os campos', sortText: '1' + item.label }));
        }
        return { from: offset - value.length, to: offset, items };
    }

    function messageMarkerItems() {
        return PHP_MARKERS.map((m) => ({
            label: ':' + m.name,
            kind: 'value',
            detail: m.doc,
            doc: '**:' + m.name + '**\n\n' + m.doc + (m.rules ? '\n\nRegras: ' + m.rules : ''),
            lib: 'validation',
            anchor: 'mensagens'
        }));
    }

    /** O array em `inner` é o valor de uma chave de `outer` ('campo' => [ … ]). */
    function isArrayValue(code, outer, inner) {
        return /(['"])[^'"]*\1\s*=>\s*$/.test(code.slice(outer.lastSep + 1, arrayKeywordStart(code, inner.pos)));
    }

    /** Nome de variável que guarda regras, mensagens ou rótulos. */
    function phpVariableRole(name, text) {
        for (const [kind, names] of Object.entries(phpCallVariables(text))) {
            if (names.has(name)) {
                return kind;
            }
        }
        if (/^(\w*_)?(rules?|regras?|validacao|validation)(_\w*)?$/i.test(name)) {
            return 'rules';
        }
        if (/^(\w*_)?(messages?|mensagens?)(_\w*)?$/i.test(name)) {
            return 'messages';
        }
        if (/^(\w*_)?(labels?|rotulos?)(_\w*)?$/i.test(name)) {
            return 'labels';
        }
        return null;
    }

    /** Primeiro "$regras = [" (ou $rules) do arquivo, para achar os campos quando não há outro jeito. */
    function firstRulesVariableArray(text) {
        const re = /\$(?:this->)?(\w+)\s*=\s*(\[|array\s*\()/g;
        let match;
        while ((match = re.exec(text))) {
            if (phpVariableRole(match[1], text) === 'rules') {
                return match.index + match[0].length - 1;
            }
        }
        return null;
    }

    // -------------------------------------------------------------------
    // Documentação ao passar o mouse
    // -------------------------------------------------------------------

    function hover(text, offset, languageId) {
        const candidates = [/[\w$-]/, /[\w$@:.-]/];
        for (const pattern of candidates) {
            let start = offset;
            let end = offset;
            while (start > 0 && pattern.test(text[start - 1])) {
                start--;
            }
            while (end < text.length && pattern.test(text[end])) {
                end++;
            }
            const word = text.slice(start, end);
            if (!word) {
                continue;
            }
            const result = complete(text, end, languageId);
            if (!result) {
                continue;
            }
            const item = result.items.find((i) => i.label === word || i.label === '#' + word);
            if (item && (item.doc || item.detail)) {
                return { from: start, to: end, doc: item.doc || item.detail };
            }
        }
        return null;
    }

    return { complete, hover, _internals: { analyzeJs, tagAt, scriptAt, maskServerCode, harvestFields, resolveChain } };
}

// ---------------------------------------------------------------------------
// Atributos
// ---------------------------------------------------------------------------

function buildAttributeItems(catalog) {
    const items = [];
    const libName = (lib) => (lib === 'vigia' ? 'Vigia.js' : 'Vitrine.js');

    for (const attribute of catalog.attributes) {
        let insertText = attribute.name;
        let snippet = false;
        let retrigger = false;
        if (!attribute.bare) {
            snippet = true;
            if (Array.isArray(attribute.values) && attribute.values.length) {
                insertText = attribute.name + '="${1|' + attribute.values.map((v) => v.name).join(',') + '|}"';
            } else {
                insertText = attribute.name + '="$1"';
                retrigger = typeof attribute.values === 'string';
            }
        }
        items.push({
            label: attribute.name,
            kind: 'attribute',
            detail: libName(attribute.lib) + ' · ' + attribute.where,
            doc: attributeDoc(attribute, libName),
            insertText,
            snippet,
            retrigger,
            bare: !!attribute.bare,
            sortText: '0' + attribute.name,
            anchor: attribute.anchor,
            lib: attribute.lib
        });
    }

    for (const group of catalog.prefixAttributes) {
        const names = group.from === 'rules'
            ? catalog.rules.map((r) => r.name.replace(/_/g, '-'))
            : group.examples;
        for (const suffix of names) {
            items.push({
                label: group.prefix + suffix,
                kind: 'attribute',
                detail: libName(group.lib) + ' · ' + group.prefix + '*',
                doc: '**' + group.prefix + '*** — ' + libName(group.lib) + '\n\n' + group.doc,
                insertText: group.prefix + suffix + '="$1"',
                snippet: true,
                sortText: '1' + group.prefix + suffix,
                anchor: group.anchor,
                lib: group.lib
            });
        }
    }

    // Alpine
    items.push({
        label: 'x-data="vigia()"',
        filterText: 'x-data',
        kind: 'attribute',
        detail: 'Vigia.js · componente Alpine',
        doc: '**x-data="vigia(opções, estado)"**\n\nErros, carregamento e mensagem viram estado reativo: `errors`, `error(campo)`, `hasError(campo)`, `loading`, `progress`, `message`, `messageType`, `submit()`, `form()`.\n\nNão use `@submit.prevent`: o Vigia já cuida do envio.',
        insertText: 'x-data="vigia({ ${1:render: false} })"',
        snippet: true,
        sortText: '0x-data',
        lib: 'vigia',
        anchor: 'alpine'
    });
    for (const mask of catalog.masks) {
        items.push({
            label: 'x-mask:' + mask.name,
            kind: 'attribute',
            detail: 'Vigia.js · máscara no Alpine',
            doc: '**x-mask:' + mask.name + '**\n\n' + mask.example + '\n\nFunciona com `x-model`: o modelo recebe o valor já mascarado.',
            insertText: 'x-mask:' + mask.name,
            sortText: '1x-mask:' + mask.name,
            lib: 'vigia',
            anchor: 'alpine'
        });
    }
    for (const lib of ['vigia', 'vitrine']) {
        for (const event of catalog.events[lib]) {
            for (const prefix of ['@', 'x-on:']) {
                items.push({
                    label: prefix + lib + ':' + event.name,
                    kind: 'event',
                    detail: libName(lib) + ' · evento',
                    doc: '**' + lib + ':' + event.name + '**\n\n' + event.doc + '\n\nNo Alpine, o detalhe está em `$event.detail`.',
                    insertText: prefix + lib + ':' + event.name + '="$1"',
                    snippet: true,
                    sortText: '2' + prefix + lib + event.name,
                    lib,
                    alpineOnly: true
                });
            }
        }
    }
    return items;
}

function attributeDoc(attribute, libName) {
    const lines = ['**' + attribute.name + '** — ' + libName(attribute.lib) + ' · ' + attribute.where, '', attribute.doc];
    if (Array.isArray(attribute.values) && attribute.values.length) {
        lines.push('', attribute.values.map((v) => '- `' + v.name + '`' + (v.doc ? ' — ' + v.doc : '')).join('\n'));
    }
    return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Varredura do documento
// ---------------------------------------------------------------------------

/**
 * Troca blocos <?php … ?> / <?= … ?> por espaços (mesmo tamanho), para o HTML
 * em volta ser lido como HTML. isServerCode(offset): o cursor está dentro de PHP.
 */
function maskServerCode(text) {
    const ranges = [];
    const re = /<\?(?:php\b|=)?[\s\S]*?(?:\?>|$)/g;
    let match;
    while ((match = re.exec(text))) {
        if (!match[0].length) {
            re.lastIndex++;
            continue;
        }
        ranges.push([match.index, match.index + match[0].length, match[0].endsWith('?>')]);
    }
    if (!ranges.length) {
        return { text, isServerCode: () => false, rangeAt: () => null };
    }
    let out = '';
    let last = 0;
    for (const [start, end] of ranges) {
        out += text.slice(last, start) + text.slice(start, end).replace(/[^\n]/g, ' ');
        last = end;
    }
    out += text.slice(last);
    return {
        text: out,
        isServerCode: (offset) => ranges.some(([start, end, closed]) => offset > start && (offset < end || (!closed && offset <= end))),
        rangeAt: (offset) => ranges.find(([start, end, closed]) => offset > start && (offset < end || (!closed && offset <= end))) || null
    };
}

/** Início do conteúdo do <script> que contém o cursor, ou null. */
function scriptAt(code, offset) {
    const before = code.slice(0, offset);
    const lower = before.toLowerCase();
    const open = lower.lastIndexOf('<script');
    if (open < 0 || lower.lastIndexOf('</script') > open) {
        return null;
    }
    const tagEnd = before.indexOf('>', open);
    if (tagEnd < 0) {
        return null; // cursor dentro da própria tag <script …>
    }
    const tag = lower.slice(open, tagEnd);
    if (/\btype\s*=\s*["']?(?!text\/javascript|module|application\/javascript)[\w/+-]+/.test(tag)) {
        return null; // text/template, application/json…
    }
    return tagEnd + 1;
}

/**
 * Tag aberta no cursor. Devolve { type: 'name', nameStart, text } (digitando o nome
 * de um atributo) ou { type: 'value', name, valueStart, quote, text } (dentro do valor).
 */
function tagAt(code, offset) {
    let start = -1;
    for (let i = offset - 1; i >= 0 && offset - i < 20000; i--) {
        if (code[i] === '<' && /[A-Za-z]/.test(code[i + 1] || '')) {
            start = i;
            break;
        }
    }
    if (start < 0) {
        return null;
    }
    const nameMatch = /^<[A-Za-z][\w:-]*/.exec(code.slice(start, offset + 1));
    let i = start + (nameMatch ? nameMatch[0].length : 1);
    if (i > offset || (i === offset && !/\s/.test(code[offset - 1]))) {
        return null; // ainda no nome da tag
    }
    const text = code.slice(start, offset);

    while (i < offset) {
        const ch = code[i];
        if (/\s/.test(ch) || ch === '/') {
            i++;
            continue;
        }
        if (ch === '>') {
            return null; // a tag fechou antes do cursor
        }
        // nome do atributo
        const nameStart = i;
        while (i < offset && /[^\s"'>\/=]/.test(code[i])) {
            i++;
        }
        const name = code.slice(nameStart, i);
        if (i === offset) {
            return { type: 'name', nameStart, text };
        }
        let j = i;
        while (j < offset && /\s/.test(code[j])) {
            j++;
        }
        if (code[j] !== '=') {
            i = j;
            continue;
        }
        j++;
        while (j < offset && /\s/.test(code[j])) {
            j++;
        }
        if (j >= offset) {
            return null; // logo depois do "="
        }
        const quote = code[j];
        if (quote === '"' || quote === "'") {
            const close = code.indexOf(quote, j + 1);
            if (close < 0 || close >= offset) {
                return { type: 'value', name, valueStart: j + 1, quote, text };
            }
            i = close + 1;
        } else {
            let k = j;
            while (k < offset && /[^\s>]/.test(code[k])) {
                k++;
            }
            if (k === offset) {
                return { type: 'value', name, valueStart: j, quote: '', text };
            }
            i = k;
        }
    }
    return { type: 'name', nameStart: offset, text };
}

/**
 * Lê o JS até o cursor. Devolve { code, string: { start, quote } | null, stack } ou
 * null (dentro de comentário). Cada entrada da pilha: { char, pos, commas, lastSep, argIndex }.
 */
function analyzeJs(code) {
    const stack = [];
    let i = 0;
    while (i < code.length) {
        const ch = code[i];
        const next = code[i + 1];
        if (ch === '/' && next === '/') {
            const end = code.indexOf('\n', i);
            if (end < 0) {
                return null;
            }
            i = end + 1;
            continue;
        }
        if (ch === '/' && next === '*') {
            const end = code.indexOf('*/', i + 2);
            if (end < 0) {
                return null;
            }
            i = end + 2;
            continue;
        }
        if (ch === '"' || ch === "'" || ch === '`') {
            let j = i + 1;
            while (j < code.length && code[j] !== ch) {
                if (code[j] === '\\') {
                    j++;
                } else if (code[j] === '\n' && ch !== '`') {
                    break;
                }
                j++;
            }
            if (j >= code.length) {
                return { code, string: { start: i + 1, quote: ch }, stack };
            }
            i = j + 1;
            continue;
        }
        if (ch === '{' || ch === '(' || ch === '[') {
            const parent = stack[stack.length - 1];
            stack.push({ char: ch, pos: i, commas: 0, lastSep: i, argIndex: parent ? parent.commas : 0 });
        } else if (ch === '}' || ch === ')' || ch === ']') {
            stack.pop();
        } else if (ch === ',' && stack.length) {
            const top = stack[stack.length - 1];
            top.commas++;
            top.lastSep = i;
        }
        i++;
    }
    return { code, string: null, stack };
}

/**
 * Lê PHP até o cursor. Devolve { code, string, stack } como analyzeJs: string = texto aberto no
 * cursor; stack = parênteses/colchetes/chaves abertos (array(…) conta como '[').
 */
function analyzePhp(code) {
    const stack = [];
    let i = 0;
    while (i < code.length) {
        const ch = code[i];
        const next = code[i + 1];
        if ((ch === '/' && next === '/') || (ch === '#' && next !== '[')) {
            const end = code.indexOf('\n', i);
            if (end < 0) {
                return null;
            }
            i = end + 1;
            continue;
        }
        if (ch === '/' && next === '*') {
            const end = code.indexOf('*/', i + 2);
            if (end < 0) {
                return null;
            }
            i = end + 2;
            continue;
        }
        if (ch === '<' && code.startsWith('<<<', i)) {
            const heredoc = /^<<<[ \t]*(['"]?)([A-Za-z_]\w*)\1\r?\n/.exec(code.slice(i));
            if (heredoc) {
                const rest = code.slice(i + heredoc[0].length);
                const close = new RegExp('^[ \\t]*' + heredoc[2] + '\\b', 'm').exec(rest);
                if (!close) {
                    return null;
                }
                i += heredoc[0].length + close.index + close[0].length;
                continue;
            }
        }
        if (ch === '"' || ch === "'") {
            let j = i + 1;
            while (j < code.length && code[j] !== ch) {
                if (code[j] === '\\') {
                    j++;
                }
                j++;
            }
            if (j >= code.length) {
                return { code, string: { start: i + 1, quote: ch }, stack };
            }
            i = j + 1;
            continue;
        }
        if (ch === '(' || ch === '[' || ch === '{') {
            const parent = stack[stack.length - 1];
            const isArray = ch === '[' || (ch === '(' && /\barray\s*$/i.test(code.slice(Math.max(0, i - 12), i)));
            stack.push({ char: isArray ? '[' : ch, pos: i, commas: 0, lastSep: i, argIndex: parent ? parent.commas : 0 });
        } else if (ch === ')' || ch === ']' || ch === '}') {
            stack.pop();
        } else if (ch === ',' && stack.length) {
            const top = stack[stack.length - 1];
            top.commas++;
            top.lastSep = i;
        }
        i++;
    }
    return { code, string: null, stack };
}

/** "ValidationHelper::validate" antes do "(" em pos (sem namespace), ou null. */
function phpCalleeBefore(code, pos) {
    const match = /(?:\\?[A-Za-z_]\w*\\)*([A-Za-z_]\w*)\s*::\s*([A-Za-z_]\w*)\s*$/.exec(code.slice(Math.max(0, pos - 200), pos));
    return match ? match[1] + '::' + match[2] : null;
}

/** Posição do "array" de "array(" (ou a do próprio "[") para olhar o que vem antes do array. */
function arrayKeywordStart(code, pos) {
    if (code[pos] !== '(') {
        return pos;
    }
    const match = /\barray\s*$/i.exec(code.slice(Math.max(0, pos - 12), pos));
    return match ? pos - match[0].length : pos;
}

/**
 * Percorre o array/chamada aberto em text[open] até o fechamento. Devolve
 * { entries: [{ key, valueStart }], args: [início de cada argumento] } do primeiro nível.
 */
function phpScan(text, open) {
    const entries = [];
    const args = [];
    let depth = 0;
    let argStart = open + 1;
    let lastString = null;
    let i = open + 1;
    const skipSpaces = (k) => {
        while (k < text.length && /\s/.test(text[k])) {
            k++;
        }
        return k;
    };
    args.push(skipSpaces(argStart));
    while (i < text.length) {
        const ch = text[i];
        const next = text[i + 1];
        if ((ch === '/' && next === '/') || (ch === '#' && next !== '[')) {
            const end = text.indexOf('\n', i);
            i = end < 0 ? text.length : end + 1;
            continue;
        }
        if (ch === '/' && next === '*') {
            const end = text.indexOf('*/', i + 2);
            i = end < 0 ? text.length : end + 2;
            continue;
        }
        if (ch === '"' || ch === "'") {
            let j = i + 1;
            while (j < text.length && text[j] !== ch) {
                if (text[j] === '\\') {
                    j++;
                }
                j++;
            }
            if (depth === 0) {
                lastString = { value: text.slice(i + 1, j), end: j + 1 };
            }
            i = j + 1;
            continue;
        }
        if (ch === '(' || ch === '[' || ch === '{') {
            depth++;
        } else if (ch === ')' || ch === ']' || ch === '}') {
            if (depth === 0) {
                break;
            }
            depth--;
        } else if (depth === 0 && ch === ',') {
            args.push(skipSpaces(i + 1));
            lastString = null;
        } else if (depth === 0 && ch === '=' && next === '>') {
            if (lastString && /^\s*$/.test(text.slice(lastString.end, i))) {
                entries.push({ key: lastString.value, valueStart: skipSpaces(i + 2) });
            }
            lastString = null;
            i += 2;
            continue;
        }
        i++;
    }
    return { entries, args };
}

/** Abertura do array em text[pos]: "[", "array(" ou "$variavel" (procura "$variavel = ["). */
function resolvePhpArray(text, pos) {
    if (pos === undefined || pos === null) {
        return null;
    }
    const rest = text.slice(pos, pos + 200);
    if (rest[0] === '[') {
        return pos;
    }
    const keyword = /^array\s*\(/i.exec(rest);
    if (keyword) {
        return pos + keyword[0].length - 1;
    }
    const variable = /^\$(?:this->)?(\w+)/.exec(rest);
    if (!variable) {
        return null;
    }
    const re = new RegExp('\\$(?:this->)?' + variable[1] + '\\s*=\\s*(\\[|array\\s*\\()', 'g');
    let found = null;
    let match;
    while ((match = re.exec(text))) {
        if (found === null || match.index < pos) {
            found = match.index + match[0].length - 1;
        }
    }
    return found;
}

/** Variáveis passadas a validate()/passes()/fails()/clientConfig(): { rules: Set, messages: Set, labels: Set }. */
function phpCallVariables(text) {
    const out = { rules: new Set(), messages: new Set(), labels: new Set() };
    const re = /ValidationHelper\s*::\s*(validate|passes|fails|clientConfig)\s*\(/g;
    let match;
    while ((match = re.exec(text))) {
        const args = phpScan(text, match.index + match[0].length - 1).args;
        const shift = match[1] === 'clientConfig' ? 0 : 1;
        ['rules', 'messages', 'labels'].forEach((kind, k) => {
            const variable = /^\$(?:this->)?(\w+)\s*[,)]/.exec(text.slice(args[k + shift] || 0, (args[k + shift] || 0) + 80));
            if (args[k + shift] !== undefined && variable) {
                out[kind].add(variable[1]);
            }
        });
    }
    return out;
}

/** Expressão chamada antes do "(" em pos: "Vigia.http.post", "vigia.on". */
function calleeBefore(code, pos) {
    const match = /([A-Za-z_$][\w$]*(?:\s*\([^()]*\))?(?:\s*\.\s*[A-Za-z_$][\w$]*(?:\s*\([^()]*\))?)*)\s*$/.exec(code.slice(Math.max(0, pos - 300), pos));
    return match ? match[1].replace(/\s+/g, '').replace(/\([^()]*\)/g, '()') : '';
}

/** "Vigia.form('#x').submit" -> [{ name: 'Vigia' }, { name: 'form', call: true }, { name: 'submit' }]. */
function splitChain(expression) {
    const parts = [];
    const re = /([A-Za-z_$][\w$]*)\s*(\([^()]*\))?/g;
    let match;
    const clean = expression.replace(/\s+/g, ' ');
    while ((match = re.exec(clean))) {
        parts.push({ name: match[1], call: !!match[2] });
        const rest = clean.slice(re.lastIndex).trimStart();
        if (!rest.startsWith('.')) {
            break;
        }
        re.lastIndex = clean.length - rest.length + 1;
    }
    return parts;
}

/** Variáveis com tipo conhecido: const vigia = Vigia.form(…); const r = await Vigia.http.get(…). */
function inferVariables(code, resolveChain) {
    const variables = {};
    const re = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(await\s+)?((?:Vigia|Vitrine)(?:\s*\.\s*[A-Za-z_$][\w$]*)+)\s*\(/g;
    let match;
    while ((match = re.exec(code))) {
        const typeId = resolveChain(match[3] + '()', null, !!match[2]);
        if (typeId) {
            variables[match[1]] = typeId;
        }
    }
    // this.vigia = Vigia.form(…) / window.lista = Vitrine.create(…)
    const assign = /(?:^|[^\w$.])((?:this|window)\.[A-Za-z_$][\w$]*)\s*=\s*(await\s+)?((?:Vigia|Vitrine)(?:\s*\.\s*[A-Za-z_$][\w$]*)+)\s*\(/g;
    while ((match = assign.exec(code))) {
        const typeId = resolveChain(match[3] + '()', null, !!match[2]);
        if (typeId) {
            variables[match[1].split('.')[1]] = typeId;
        }
    }
    return variables;
}

/** Chaves dos campos da página: name="itens[0][qtd]" -> itens.0.qtd e itens.*.qtd. */
function harvestFields(code) {
    const keys = new Set();
    const re = /<(?:input|select|textarea)\b[^>]*?\sname\s*=\s*(["'])([^"']+)\1/gi;
    let match;
    while ((match = re.exec(code))) {
        const name = match[2].trim();
        if (!name || /^[a-f0-9]{32}$/i.test(name) || /^(option|task|view|layout|Itemid|return|boxchecked)$/.test(name) || /[{}$]/.test(name)) {
            continue;
        }
        const key = name.replace(/\[\]$/, '').replace(/\[([^\]]*)\]/g, '.$1').replace(/\.$/, '');
        keys.add(key);
        if (/\.\d+(\.|$)/.test(key)) {
            keys.add(key.replace(/\.\d+(?=\.|$)/g, '.*'));
        }
    }
    return Array.from(keys).sort();
}

/** ids de formulários (Vigia) e contêineres [data-vitrine] (Vitrine). */
function harvestIds(code) {
    const ids = [];
    const re = /<([A-Za-z][\w-]*)\b([^>]*)>/g;
    let match;
    while ((match = re.exec(code))) {
        const attrs = match[2];
        const id = /\sid\s*=\s*(["'])([^"']+)\1/.exec(attrs);
        if (!id) {
            continue;
        }
        if (/\sdata-vitrine(\s|=|$)/.test(attrs)) {
            ids.push({ id: id[2], lib: 'vitrine', tag: '<' + match[1] + ' data-vitrine>' });
        } else if (/\sdata-vigia(-form)?(\s|=|$)/.test(attrs) || /^form$/i.test(match[1])) {
            ids.push({ id: id[2], lib: 'vigia', tag: '<' + match[1] + '>' });
        }
    }
    return ids;
}

/** Nomes dos parâmetros de "onSuccess(this: VigiaForm, detalhe: X, vigia: Y): void". */
function paramNames(signature) {
    const open = signature.indexOf('(');
    let depth = 0;
    let close = -1;
    for (let i = open; i < signature.length; i++) {
        if ('([{<'.includes(signature[i])) {
            depth++;
        } else if (')]}>'.includes(signature[i]) && signature[i - 1] !== '=') {
            depth--;
            if (depth === 0) {
                close = i;
                break;
            }
        }
    }
    const inner = signature.slice(open + 1, close);
    const names = [];
    depth = 0;
    let current = '';
    for (const ch of inner) {
        if ('([{<'.includes(ch)) {
            depth++;
        } else if (')]}>'.includes(ch)) {
            depth--;
        }
        if (ch === ',' && depth === 0) {
            names.push(current);
            current = '';
        } else {
            current += ch;
        }
    }
    if (current.trim()) {
        names.push(current);
    }
    return names
        .map((p) => p.trim().split(/[?:]/)[0].trim())
        .filter((name) => name && name !== 'this');
}

function keyLiteral(key) {
    return /^[A-Za-z_$][\w$]*$/.test(key) ? key : "'" + key + "'";
}

module.exports = { createEngine, paramNames, analyzePhp, phpScan };
