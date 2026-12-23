# Vigia.js & Vitrine.js IntelliSense

Extensão do VS Code (e do Cursor) para os dois scripts de front dos helpers, **Vigia.js** (formulários) e **Vitrine.js** (listagens), e para as regras do **ValidationHelper** no PHP.

## O que ela entende

| Onde | O que aparece |
|---|---|
| Atributos do HTML (`.html`, `.php`, `.blade.php`) | Todos os `data-vigia-*`, `data-rules`, `data-mask`, `data-msg-<regra>`, `data-vitrine-*`, `data-field`, `data-format`, `data-action`… com documentação e os valores possíveis (`validateOn`, estilos de paginação, `ASC/DESC`…). |
| `data-rules="…"` | As 66 regras, depois de cada `\|`. Parâmetros com snippet (`min_length:3`), datas em `after:` (`today`, `now`…) e os **campos do próprio formulário** em `same:`, `required_if:`, `after:`. Regras que já estão no texto saem da lista. Regras só do navegador aparecem marcadas. |
| `data-mask`, `x-mask`, `data-format` | Máscaras (com exemplo e valor sem máscara) e formatos da Vitrine. |
| `<script>` dentro de HTML/PHP | `Vigia.` / `Vitrine.` e todos os subníveis (`Vigia.http.`, `Vigia.mask.`, `Vitrine.formats.`…), instâncias (`const vigia = Vigia.form(…)`, `const r = await Vigia.http.post(…)`), chaves das opções de `Vigia.form`, `Vigia.config`, `Vitrine.create`, `Vitrine.config`, `request: {}`, `classes: {}`… e os valores delas. |
| `rules: { … }` no JS | As chaves dos campos da página (`email`, `itens.*.qtd`) e as regras dentro dos textos. |
| Chamadas | Máscaras em `Vigia.mask(el, '…')`, formatos em `Vitrine.formats.format(v, '…')`, eventos em `vigia.on('…')` / `addEventListener('vigia:…')`, ids dos formulários e listas em `Vigia.form('#…')` / `Vitrine.create('#…')`. |
| Alpine | `x-data="vigia({ … })"` com as opções, `error`, `hasError`, `loading`… nas expressões, campos em `error('…')`, `x-mask:cpf`, `@vigia:success`, `@vitrine:loaded`. |
| JSON nos atributos | `data-vigia='{…}'`, `data-vigia-rules='{…}'`, `data-vigia-labels`, `-messages`, `-errors`. |
| Arquivos `.js` / `.ts` | Os tipos de `types/vigia.d.ts` e `types/vitrine.d.ts` entram sozinhos (plugin do TS server): autocompletar, assinaturas, documentação e checagem, sem `jsconfig` nem `/// <reference>`. Regras dentro de textos também. |
| PHP: `ValidationHelper` | As 55 regras que o PHP valida (as só do navegador, como `confirmed`, ficam de fora) em `validate()`, `passes()`, `fails()` e `clientConfig()`; em variáveis (`$regras = [...]`, `$this->rules`, ou a variável passada a `validate()`); e na chave `'rules'` das opções (ex.: `SheetToTableHelper`). Vale para texto (`'required\|cpf'`), lista (`['required', 'email']`) e regra como chave (`'unique' => fn (...)`), com `array(...)` ou `[...]`. Parâmetros como `same:` e `required_if:` sugerem os campos do próprio array. |
| PHP: mensagens e rótulos | Nas mensagens, as chaves `'regra'` e `'campo.regra'` (escolha o campo e a regra vem em seguida) e os marcadores `:field`, `:value`, `:min`, `:max`, `:other` e `:date`. Nos rótulos, os campos. Funciona nos argumentos de `validate()`, em `setCustomMessages()`/`setLabels()` e nas chaves `'messages'`/`'labels'`. |
| Passar o mouse | Documentação de atributos, regras (no PHP, a versão do ValidationHelper), máscaras, formatos e membros da API. |

Dentro de um texto, a lista abre sozinha ao digitar `'`, `|`, `:` ou `,`. Se ela fechar no meio de uma palavra, **Ctrl+Espaço** reabre (o VS Code não sugere dentro de textos por padrão).

Snippets: `vigia-form`, `vigia-campo`, `vigia-money`, `vigia-alpine`, `vigia-upload`, `vitrine`, `vitrine-acao`, `vitrine-lote`, `vigia-scripts` (PHP) e, no JS, `vigia.form`, `vigia.http.post`, `vigia.http.get`, `vigia.validate`, `vigia.rules.add`, `vitrine.create`, `vitrine.formats.add`.

## Instalar

O pacote pronto está no repositório: `vscode-vigia-vitrine/vigia-vitrine-intellisense-1.1.0.vsix`.

```bash
code --install-extension vscode-vigia-vitrine/vigia-vitrine-intellisense-1.1.0.vsix
```

Para gerar o pacote de novo (depois de mudar a extensão, o Vigia.js ou o Vitrine.js):

```bash
cd vscode-vigia-vitrine
npm install
npm run package
```

Ou, no VS Code: **Extensões → … → Instalar do VSIX**.

No **Cursor** (testado no 3.35), é o mesmo `.vsix`:

```bash
cursor --install-extension vscode-vigia-vitrine/vigia-vitrine-intellisense-1.1.0.vsix
```

Ou pela paleta de comandos: **Extensions: Install from VSIX…**.

Para desenvolver: abra a pasta `vscode-vigia-vitrine`, rode `npm run build` e aperte **F5** (Extension Development Host).

## Configurações

| Configuração | Padrão | O que faz |
|---|---|---|
| `vigiaVitrine.typescriptPlugin.enable` | `true` | Tipos de Vigia/Vitrine em todo `.js`/`.ts`. Projetos que já têm `vigia.d.ts`/`vitrine.d.ts` não recebem uma segunda cópia. |
| `vigiaVitrine.languages` | `["html", "php", "blade"]` | Onde os atributos e o JS embutido são completados. Tirar `php` desliga também as regras do ValidationHelper. |
| `vigiaVitrine.ruleStringsInJs` | `true` | Regras dentro de textos em `.js`/`.ts`. |
| `vigiaVitrine.docsBaseUrl` | `""` | URL da pasta `docs/` publicada: a documentação ao passar o mouse ganha um link para a seção certa. |

## Como funciona

- **`src/catalog.js`**: atributos, regras, máscaras, formatos, eventos e o componente Alpine, tirados de `js/vigia.js`, `js/vitrine.js` e das páginas em `docs/`.
- **`scripts/build.js`**: lê `../types/*.d.ts` com o compilador do TypeScript e gera `data/api.json` (a API JS usada dentro de `<script>` em HTML/PHP) e instala o plugin em `node_modules/vigia-vitrine-ts-plugin`.
- **`ts-plugin/`**: plugin do TS server que acrescenta os `.d.ts` a cada projeto JS/TS.
- **`src/engine.js`**: o motor (sem dependência do VS Code), com um leitor de PHP próprio (strings, comentários, heredoc, `[...]` e `array(...)`) para achar regras, mensagens e rótulos; **`src/providers.js`** liga o motor ao editor.

### Ao mudar o Vigia.js ou o Vitrine.js

1. Atualize `types/vigia.d.ts` / `types/vitrine.d.ts` (API JS) e, se mudou atributo, regra, máscara ou formato, `src/catalog.js`.
2. `npm test` (refaz o build e roda os testes do motor e de um tsserver real).
   `npm run test:vscode` e `npm run test:cursor` rodam a extensão num VS Code / Cursor de verdade, em `.php`, `.html` e `.js` (perfil temporário; abre uma janela por alguns segundos).
3. `npm run package` e reinstale o `.vsix`.
