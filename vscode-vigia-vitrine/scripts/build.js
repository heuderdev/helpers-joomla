'use strict';

/**
 * Prepara a extensão a partir dos tipos do repositório (../types/*.d.ts):
 *
 *  1. copia os .d.ts para ts-plugin/types (o plugin do TS server os injeta nos projetos JS/TS);
 *  2. instala o plugin em node_modules/vigia-vitrine-ts-plugin (onde o VS Code o procura);
 *  3. gera data/api.json: membros de Vigia, Vitrine e das interfaces, lidos com o
 *     compilador do TypeScript. É o que alimenta o autocompletar dentro de <script>
 *     em arquivos HTML e PHP, onde o TS server não chega.
 *
 * Uso: npm run build
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const REPO_TYPES = path.resolve(ROOT, '..', 'types');
const TYPE_FILES = ['vigia.d.ts', 'vitrine.d.ts'];

function loadTypeScript() {
    try {
        return require('typescript');
    } catch (e) {
        // Sem `npm install`: usa o TypeScript que vem com o VS Code.
        const candidates = [
            '/usr/share/code/resources/app/extensions/node_modules/typescript',
            '/Applications/Visual Studio Code.app/Contents/Resources/app/extensions/node_modules/typescript',
            path.join(process.env.LOCALAPPDATA || '', 'Programs/Microsoft VS Code/resources/app/extensions/node_modules/typescript')
        ];
        for (const candidate of candidates) {
            if (fs.existsSync(candidate)) {
                return require(candidate);
            }
        }
        throw new Error('TypeScript não encontrado: rode `npm install` na pasta da extensão.');
    }
}

function copyDir(from, to) {
    fs.rmSync(to, { recursive: true, force: true });
    fs.mkdirSync(to, { recursive: true });
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
        const source = path.join(from, entry.name);
        const target = path.join(to, entry.name);
        if (entry.isDirectory()) {
            copyDir(source, target);
        } else {
            fs.copyFileSync(source, target);
        }
    }
}

// ---------------------------------------------------------------------------
// 1 e 2: tipos e plugin
// ---------------------------------------------------------------------------

const pluginTypes = path.join(ROOT, 'ts-plugin', 'types');
fs.rmSync(pluginTypes, { recursive: true, force: true });
fs.mkdirSync(pluginTypes, { recursive: true });
for (const file of TYPE_FILES) {
    fs.copyFileSync(path.join(REPO_TYPES, file), path.join(pluginTypes, file));
}
copyDir(path.join(ROOT, 'ts-plugin'), path.join(ROOT, 'node_modules', 'vigia-vitrine-ts-plugin'));

// ---------------------------------------------------------------------------
// 3: data/api.json
// ---------------------------------------------------------------------------

const ts = loadTypeScript();
const files = TYPE_FILES.map((file) => path.join(pluginTypes, file));
const program = ts.createProgram(files, { lib: ['lib.es2020.d.ts', 'lib.dom.d.ts'], noEmit: true, strict: false });
const checker = program.getTypeChecker();
const ownFiles = new Set(files.map((file) => path.normalize(file)));

const diagnostics = ts.getPreEmitDiagnostics(program);
if (diagnostics.length) {
    const host = { getCanonicalFileName: (f) => f, getCurrentDirectory: () => ROOT, getNewLine: () => '\n' };
    console.error(ts.formatDiagnostics(diagnostics, host));
    process.exit(1);
}

/** O tipo foi declarado nos nossos .d.ts (não em lib.dom etc.)? */
function isOwn(type) {
    const symbol = type.aliasSymbol || type.getSymbol();
    const declarations = (symbol && symbol.declarations) || [];
    return declarations.length > 0 && declarations.every((d) => ownFiles.has(path.normalize(d.getSourceFile().fileName)));
}

function docOf(symbol) {
    const text = ts.displayPartsToString(symbol.getDocumentationComment(checker));
    const tags = symbol.getJsDocTags(checker)
        .filter((tag) => tag.name === 'example')
        .map((tag) => '```js\n' + ts.displayPartsToString(tag.text) + '\n```');
    return [text].concat(tags).filter(Boolean).join('\n\n');
}

/** Literais de texto de uma união ('blur' | 'input' | 'submit'). */
function literalsOf(type) {
    const parts = type.isUnion() ? type.types : [type];
    const values = parts.filter((t) => t.isStringLiteral()).map((t) => t.value);
    return values.length ? values : undefined;
}

const types = {};

/**
 * Registra um tipo objeto e devolve o id dele (ou null se não for nosso).
 * Interfaces e aliases usam o próprio nome; tipos literais, "Pai.prop".
 */
function register(type, fallbackName) {
    type = checker.getNonNullableType(type);
    if (type.isUnion()) {
        // VigiaRequestOptions | undefined, ou união de objetos: usa o primeiro objeto nosso.
        const own = type.types.find((t) => (t.flags & ts.TypeFlags.Object) && isOwn(t));
        if (!own) {
            return null;
        }
        type = own;
    }
    if (!(type.flags & ts.TypeFlags.Object) || !isOwn(type)) {
        return null;
    }
    const symbol = type.aliasSymbol || type.getSymbol();
    const named = symbol && !['__type', '__object'].includes(symbol.getName());
    const id = named ? symbol.getName() : fallbackName;
    if (types[id]) {
        return id;
    }
    types[id] = { members: [] };
    const declaration = symbol && symbol.declarations && symbol.declarations[0];

    for (const property of checker.getPropertiesOfType(type)) {
        const propertyType = checker.getTypeOfSymbolAtLocation(property, declaration || property.declarations[0]);
        const nonNull = checker.getNonNullableType(propertyType);
        const signatures = nonNull.getCallSignatures();
        const member = {
            name: property.getName(),
            kind: signatures.length ? 'method' : 'property',
            optional: (property.flags & ts.SymbolFlags.Optional) !== 0,
            doc: docOf(property)
        };
        if (signatures.length) {
            member.signatures = signatures.map((s) => member.name + checker.signatureToString(s));
            let returnType = checker.getNonNullableType(signatures[0].getReturnType());
            const returnSymbol = returnType.getSymbol();
            if (returnSymbol && returnSymbol.getName() === 'Promise' && checker.getTypeArguments) {
                // Promise<VigiaResponse>: guarda VigiaResponse, que é o que se tem depois do await.
                const args = checker.getTypeArguments(returnType);
                if (args && args.length) {
                    member.async = true;
                    returnType = args[0];
                }
            }
            const ret = register(returnType, id + '.' + member.name + '()');
            if (ret) {
                member.returns = ret;
            }
            // Função que também tem membros (Vigia.mask, Vigia.mask.format…).
            if (checker.getPropertiesOfType(nonNull).length) {
                const own = register(nonNull, id + '.' + member.name);
                if (own) {
                    member.type = own;
                }
            }
        } else {
            member.typeText = checker.typeToString(propertyType, undefined, ts.TypeFormatFlags.NoTruncation);
            const literals = literalsOf(nonNull);
            if (literals) {
                member.values = literals;
            }
            const own = register(nonNull, id + '.' + member.name);
            if (own) {
                member.type = own;
            }
        }
        types[id].members.push(member);
    }
    return id;
}

const roots = {};
for (const file of files) {
    const source = program.getSourceFile(file);
    for (const statement of source.statements) {
        if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) {
            const symbol = checker.getSymbolAtLocation(statement.name);
            // Os mapas de eventos do DOM (HTMLElementEventMap) não interessam aqui.
            if (/EventMap$/.test(symbol.getName())) {
                continue;
            }
            register(checker.getDeclaredTypeOfSymbol(symbol), symbol.getName());
        }
        if (ts.isVariableStatement(statement)) {
            for (const declaration of statement.declarationList.declarations) {
                const name = declaration.name.getText(source);
                roots[name] = register(checker.getTypeAtLocation(declaration), name);
            }
        }
    }
}

const api = { generatedFrom: TYPE_FILES.map((f) => 'types/' + f), roots, types };
fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'data', 'api.json'), JSON.stringify(api, null, 2) + '\n');

const count = Object.values(types).reduce((total, t) => total + t.members.length, 0);
console.log('data/api.json: %d tipos, %d membros (TypeScript %s)', Object.keys(types).length, count, ts.version);
console.log('plugin instalado em node_modules/vigia-vitrine-ts-plugin');
