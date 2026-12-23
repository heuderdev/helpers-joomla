'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const catalog = require('../src/catalog');
const api = require('../data/api.json');
const { createEngine, paramNames } = require('../src/engine');

const engine = createEngine(catalog, api);

/** Completa no ponto marcado com ¦. */
function at(source, languageId = 'php') {
    const offset = source.indexOf('¦');
    assert.ok(offset >= 0, 'marque o cursor com ¦');
    const text = source.slice(0, offset) + source.slice(offset + 1);
    const result = engine.complete(text, offset, languageId);
    return { result, labels: result ? result.items.map((i) => i.label) : [], text, offset };
}

function hoverAt(source, languageId = 'php') {
    const offset = source.indexOf('¦');
    const text = source.slice(0, offset) + source.slice(offset + 1);
    return engine.hover(text, offset, languageId);
}

const FORM = `
<form id="form-cliente" data-vigia action="x" method="post">
  <input name="nome">
  <input name="email" type="email">
  <input name="itens[0][qtd]">
  <input name="tags[]">
  <input name="0123456789abcdef0123456789abcdef" value="1">
</form>
<div id="pedidos" data-vitrine="url"><tbody data-vitrine-items></tbody></div>
`;

// ---------------------------------------------------------------------------
// Atributos
// ---------------------------------------------------------------------------

test('sugere atributos do Vigia e da Vitrine dentro de uma tag', () => {
    const { labels, result, offset } = at('<form data-vi¦>');
    assert.ok(labels.includes('data-vigia'));
    assert.ok(labels.includes('data-vigia-validate-on'));
    assert.ok(labels.includes('data-vitrine-items'));
    assert.ok(labels.includes('data-msg-min-length'));
    assert.equal(result.from, offset - 'data-vi'.length);
});

test('atributo com valores fixos vira snippet de escolha', () => {
    const { result } = at('<form ¦>');
    const item = result.items.find((i) => i.label === 'data-vigia-validate-on');
    assert.equal(item.insertText, 'data-vigia-validate-on="${1|blur,input,submit|}"');
    const bare = result.items.find((i) => i.label === 'data-unmask');
    assert.equal(bare.insertText, 'data-unmask');
    const rules = result.items.find((i) => i.label === 'data-rules');
    assert.equal(rules.retrigger, true);
});

test('não sugere fora de tag, no nome da tag nem dentro de PHP', () => {
    assert.equal(at('<p>texto data-¦</p>').result, null);
    assert.equal(at('<inp¦').result, null);
    assert.equal(at('<?php $x = "<form data-¦"; ').result, null);
    assert.equal(at('<input value="<?php echo $a¦ ?>">').result, null);
});

test('PHP dentro do valor não atrapalha a tag', () => {
    const { labels } = at('<form action="<?php echo JRoute::_(\'x\'); ?>" data-vigia-n¦>');
    assert.ok(labels.includes('data-vigia-notify'));
});

test('eventos do Alpine só aparecem com Alpine na página', () => {
    assert.ok(!at('<form ¦>').labels.includes('@vigia:success'));
    const { labels } = at('<form x-data="vigia({})" ¦>');
    assert.ok(labels.includes('@vigia:success'));
    assert.ok(labels.includes('x-on:vitrine:loaded'));
});

// ---------------------------------------------------------------------------
// Valores de atributos
// ---------------------------------------------------------------------------

test('regras em data-rules: nome, depois do | e parâmetros', () => {
    let r = at('<input data-rules="req¦">');
    assert.ok(r.labels.includes('required'));
    assert.equal(r.result.from, r.offset - 3);

    r = at('<input data-rules="required|¦">');
    assert.ok(r.labels.includes('cpf'));
    assert.ok(!r.labels.includes('required'), 'regra já usada sai da lista');
    const min = r.result.items.find((i) => i.label === 'min_length');
    assert.equal(min.insertText, 'min_length:${1:3}');

    r = at('<input data-rules="required|after:¦">');
    assert.ok(r.labels.includes('today'));

    r = at(FORM + '<input data-rules="same:¦">');
    assert.ok(r.labels.includes('email'));
    assert.ok(r.labels.includes('itens.*.qtd'));
    assert.ok(!r.labels.some((l) => /^[a-f0-9]{32}$/.test(l)), 'token do Joomla fica de fora');
});

test('máscaras, formatos e valores fixos', () => {
    assert.ok(at('<input data-mask="¦">').labels.includes('cpf_cnpj'));
    assert.ok(at('<td data-format="mo¦">').labels.includes('money'));
    assert.deepEqual(at('<nav data-vitrine-pagination="¦">').labels, ['numbers', 'jpaginate', 'more', 'infinite']);
    assert.ok(at(FORM + '<div data-error-for="¦">').labels.includes('itens.0.qtd'));
});

test('JSON em data-vigia-rules e data-vigia', () => {
    let r = at(FORM + `<form data-vigia-rules='{"email": "required|¦"}'>`);
    assert.ok(r.labels.includes('email'));
    r = at(FORM + `<form data-vigia-rules='{"¦'>`);
    assert.ok(r.labels.includes('nome'));
    r = at(`<form data-vigia='{"validateOn": "¦"}'>`);
    assert.deepEqual(r.labels.sort(), ['blur', 'input', 'submit']);
    r = at(`<form data-vigia='{"val¦'>`);
    assert.ok(r.labels.includes('validateOn'));
});

// ---------------------------------------------------------------------------
// JS em <script> (HTML/PHP)
// ---------------------------------------------------------------------------

test('membros de Vigia e Vitrine', () => {
    assert.ok(at('<script>Vigia.¦</script>').labels.includes('form'));
    assert.ok(at('<script>Vigia.http.¦</script>').labels.includes('post'));
    assert.ok(at('<script>Vigia.mask.¦</script>').labels.includes('unmask'));
    assert.ok(at('<script>Vitrine.formats.¦</script>').labels.includes('add'));
    assert.ok(at('<script>Vigia.form("#x").¦</script>').labels.includes('validate'));
});

test('variáveis com tipo inferido', () => {
    const page = `<script>
const vigia = Vigia.form('#form-cliente');
const lista = Vitrine.create('#pedidos');
async function x() { const resposta = await Vigia.http.post('u', {}); resposta.¦ }
</script>`;
    assert.ok(at(page).labels.includes('requestId'));
    assert.ok(at(page.replace('resposta.¦', 'vigia.¦')).labels.includes('showErrors'));
    assert.ok(at(page.replace('resposta.¦', 'lista.¦')).labels.includes('selectedIds'));
    assert.equal(at('<script>const p = Vigia.http.post("u"); p.¦</script>').result, null, 'sem await é uma Promise');
});

test('chaves das opções e valores', () => {
    let r = at("<script>Vigia.form('#x', { val¦ })</script>");
    assert.ok(r.labels.includes('validateOn'));
    assert.ok(r.labels.includes('onSuccess'));
    const onSuccess = r.result.items.find((i) => i.label === 'onSuccess');
    assert.equal(onSuccess.insertText, 'onSuccess(detalhe, vigia) {\n\t$0\n}');

    r = at("<script>Vigia.form('#x', { validateOn: '¦' })</script>");
    assert.deepEqual(r.labels.sort(), ['blur', 'input', 'submit']);

    r = at("<script>Vigia.config({ classes: { ¦ } })</script>");
    assert.ok(r.labels.includes('invalid'));

    r = at("<script>Vigia.form('#x', { request: { ti¦ } })</script>");
    assert.ok(r.labels.includes('timeout'));

    r = at("<script>Vitrine.create('#p', { pagination: '¦' })</script>");
    assert.ok(r.labels.includes('jpaginate'));

    r = at("<script>Vigia.form('#x', { onSuccess(d) { ¦ } })</script>");
    assert.equal(r.result, null, 'corpo de função não é objeto de opções');
});

test('regras e campos dentro de rules: {}', () => {
    let r = at(FORM + "<script>Vigia.form('#form-cliente', { rules: { ¦ } })</script>");
    assert.ok(r.labels.includes('email'));
    assert.equal(r.result.items.find((i) => i.label === 'itens.*.qtd').insertText, "'itens.*.qtd': '$1'");

    r = at("<script>Vigia.form('#x', { rules: { email: 'required|em¦' } })</script>");
    assert.ok(r.labels.includes('email'));

    r = at("<script>Vigia.form('#x', { rules: { qtd: ['required', 'mi¦'] } })</script>");
    assert.ok(r.labels.includes('min'));

    r = at("<script>await Vigia.validate(dados, { cpf: 'cp¦' })</script>");
    assert.ok(r.labels.includes('cpf'));
});

test('máscaras, formatos, eventos e seletores em chamadas', () => {
    assert.ok(at("<script>Vigia.mask(el, '¦')</script>").labels.includes('cep'));
    assert.ok(at("<script>Vigia.mask.format(v, 'c¦')</script>").labels.includes('cnpj'));
    assert.ok(at("<script>Vitrine.formats.format(v, '¦')</script>").labels.includes('datetime'));
    assert.ok(at("<script>form.addEventListener('¦')</script>").labels.includes('vigia:success'));
    const page = "<script>const lista = Vitrine.of('#p'); lista.on('¦')</script>";
    assert.ok(at(page).labels.includes('actionDone'));
    assert.ok(!at(page).labels.includes('invalid'));
    assert.deepEqual(at(FORM + "<script>Vigia.form('¦')</script>").labels, ['#form-cliente']);
    assert.deepEqual(at(FORM + "<script>Vitrine.create('¦')</script>").labels, ['#pedidos']);
});

test('script de template e JSON não é JS', () => {
    assert.equal(at('<script type="text/template">Vigia.¦</script>').result, null);
    assert.ok(at('<script type="module">Vigia.¦</script>').labels.includes('http'));
});

test('comentário não completa', () => {
    assert.equal(at('<script>// Vigia.¦</script>').result, null);
});

// ---------------------------------------------------------------------------
// Alpine
// ---------------------------------------------------------------------------

test('Alpine: opções em x-data, membros e campos', () => {
    let r = at('<form x-data="vigia({ rend¦ })">');
    assert.ok(r.labels.includes('render'));

    r = at(FORM.replace('data-vigia', 'x-data="vigia({})"') + '<div x-text="err¦"></div>');
    assert.ok(r.labels.includes('error'));
    assert.ok(r.labels.includes('hasError'));

    r = at(FORM.replace('data-vigia', 'x-data="vigia({})"') + `<div x-text="error('¦')"></div>`);
    assert.ok(r.labels.includes('email'));

    r = at(`<input x-mask="'¦'">`);
    assert.ok(r.labels.includes('cpf'));
});

// ---------------------------------------------------------------------------
// Arquivos .js
// ---------------------------------------------------------------------------

test('em .js só completa regras dentro de textos', () => {
    assert.equal(at('Vigia.¦', 'javascript').result, null, 'membros ficam com o TS server');
    let r = at("Vigia.form('#x', { rules: { email: 'required|¦' } });", 'javascript');
    assert.ok(r.labels.includes('email'));
    r = at("const regras = { cpf: 'required|c¦' };", 'javascript');
    assert.ok(r.labels.includes('cpf'), 'texto que já parece regra');
    assert.equal(at("const x = 'a|b¦';", 'typescript').result, null);
});

// ---------------------------------------------------------------------------
// Documentação ao passar o mouse
// ---------------------------------------------------------------------------

test('hover em atributos, regras, máscaras e membros', () => {
    assert.match(hoverAt('<form data-vigia-valid¦ate-on="blur">').doc, /Quando validar/);
    assert.match(hoverAt('<input data-rules="required|cp¦f">').doc, /CPF com dígitos/);
    assert.match(hoverAt('<input data-rules="required|min_le¦ngth:3">').doc, /Tamanho mínimo/);
    assert.match(hoverAt('<input data-mask="mon¦ey">').doc, /1234\.56/);
    assert.match(hoverAt('<script>Vigia.http.po¦st("u")</script>').doc, /POST multipart/);
    assert.match(hoverAt('<input x-mask:c¦pf>').doc, /123\.456/);
    assert.equal(hoverAt('<p>no¦me</p>'), null);
});

test('nomes dos parâmetros das assinaturas', () => {
    assert.deepEqual(paramNames('onSuccess(this: VigiaForm, detalhe: { response: VigiaResponse<any>; data: any; }, vigia: VigiaForm): void'), ['detalhe', 'vigia']);
    assert.deepEqual(paramNames('transform(this: X, item: T, index: number): T'), ['item', 'index']);
    assert.deepEqual(paramNames('onState(estado: VigiaState) => void'), ['estado']);
});
