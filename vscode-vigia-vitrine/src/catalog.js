'use strict';

/**
 * Catálogo do que não está nos tipos (.d.ts): atributos do HTML, regras,
 * máscaras, formatos, eventos e o componente do Alpine.
 *
 * Fonte: js/vigia.js, js/vitrine.js, docs/vigia-js.html e docs/vitrine-js.html.
 * Ao mudar uma das bibliotecas, atualize aqui e rode `npm run build`.
 */

const DOCS_VIGIA = 'docs/vigia-js.html';
const DOCS_VITRINE = 'docs/vitrine-js.html';

/**
 * Regras do Vigia (mesma sintaxe do ValidationHelper).
 * params: texto mostrado; snippet: o que entra depois de "nome:"; server: existe no PHP.
 */
const rules = [
    { name: 'required', doc: 'Preenchido (texto sem só espaços, lista não vazia, arquivo escolhido).', server: true },
    { name: 'required_if', params: 'campo,valor1,valor2…', snippet: '${1:campo},${2:valor}', doc: 'Obrigatório quando outro campo tiver um dos valores.', server: true, fieldParam: true },
    { name: 'required_with', params: 'campo1,campo2…', snippet: '${1:campo}', doc: 'Obrigatório quando algum dos outros campos estiver preenchido.', server: true, fieldParam: true },
    { name: 'accepted', doc: 'Marcado: 1, true, on, yes, sim (checkbox de termos).', server: true },
    { name: 'nullable', doc: 'Só documenta que o campo pode ficar vazio.', server: true },
    { name: 'string', doc: 'O valor é texto.', server: true },
    { name: 'array', doc: 'O valor é uma lista (tags[], select multiple, grupo de checkboxes).', server: true },
    { name: 'json', doc: 'Texto JSON válido.', server: true },
    { name: 'integer', doc: 'Inteiro (-3, 42; não 1.000). Alias: int.', server: true },
    { name: 'int', doc: 'Alias de integer.', server: true },
    { name: 'numeric', doc: 'Número, como o is_numeric() do PHP.', server: true },
    { name: 'decimal', doc: 'Número digitado por pessoas: 1.234,56, R$ 99,90, 10.5.', server: true },
    { name: 'boolean', doc: '0, 1, true, false, on, off, yes, no, sim, não… Alias: bool.', server: true },
    { name: 'bool', doc: 'Alias de boolean.', server: true },
    { name: 'min', params: 'n', snippet: '${1:1}', doc: 'Mínimo. Número: valor; texto: tamanho; lista: quantidade de itens.', server: true },
    { name: 'max', params: 'n', snippet: '${1:100}', doc: 'Máximo. Número: valor; texto: tamanho; lista: quantidade de itens.', server: true },
    { name: 'between', params: 'min,max', snippet: '${1:1},${2:10}', doc: 'Entre dois limites (mesma medida de min/max).', server: true },
    { name: 'min_length', params: 'n', snippet: '${1:3}', doc: 'Tamanho mínimo em caracteres (acentos e emojis contam 1).', server: true },
    { name: 'max_length', params: 'n', snippet: '${1:150}', doc: 'Tamanho máximo em caracteres (acentos e emojis contam 1).', server: true },
    { name: 'length', params: 'n', snippet: '${1:8}', doc: 'Tamanho exato em caracteres.', server: true },
    { name: 'in', params: 'a,b,c', snippet: '${1:a},${2:b}', doc: 'Valor permitido (comparação exata, sensível a maiúsculas).', server: true },
    { name: 'not_in', params: 'a,b,c', snippet: '${1:a},${2:b}', doc: 'Valor proibido (comparação exata, sensível a maiúsculas).', server: true },
    { name: 'same', params: 'campo', snippet: '${1:campo}', doc: 'Igual a outro campo.', server: true, fieldParam: true },
    { name: 'different', params: 'campo', snippet: '${1:campo}', doc: 'Diferente de outro campo.', server: true, fieldParam: true },
    { name: 'email', doc: 'E-mail válido (até 254 caracteres).', server: true },
    { name: 'url', params: 'http,https… (opcional)', doc: 'URL com esquema permitido. Sem parâmetro, só http/https (bloqueia javascript:).', server: true, values: ['http', 'https', 'http,https'] },
    { name: 'cpf', doc: 'CPF com dígitos verificadores, com ou sem máscara.', server: true },
    { name: 'cnpj', doc: 'CNPJ com dígitos verificadores, com ou sem máscara.', server: true },
    { name: 'cpf_cnpj', doc: 'CPF ou CNPJ válido, com ou sem máscara.', server: true },
    { name: 'phone', doc: 'Telefone: 10 a 13 dígitos. Alias: telefone.', server: true },
    { name: 'telefone', doc: 'Alias de phone.', server: true },
    { name: 'cep', doc: 'CEP: 8 dígitos.', server: true },
    { name: 'date', params: 'formato (padrão Y-m-d)', doc: 'Data estrita: 31/02 é inválida. Com data-mask="date" + data-unmask o valor validado é Y-m-d.', server: true, values: ['Y-m-d', 'd/m/Y'] },
    { name: 'date_br', doc: 'Data dd/mm/aaaa (campo com data-mask="date" sem data-unmask).', server: true },
    { name: 'datetime', params: 'formato (padrão Y-m-d H:i:s)', doc: 'Data e hora.', server: true, values: ['Y-m-d H:i:s', 'Y-m-d H:i', 'd/m/Y H:i'] },
    { name: 'time', params: 'formato (padrão H:i ou H:i:s)', doc: 'Horário.', server: true, values: ['H:i', 'H:i:s'] },
    { name: 'after', params: 'campo ou data', snippet: '${1:today}', doc: 'Depois de outro campo ou de today, now, tomorrow, yesterday, 2026-01-01, 01/01/2026.', server: true, fieldParam: true, values: ['today', 'now', 'tomorrow', 'yesterday'] },
    { name: 'after_or_equal', params: 'campo ou data', snippet: '${1:today}', doc: 'Igual ou depois de outro campo ou data (today, now, tomorrow, yesterday…).', server: true, fieldParam: true, values: ['today', 'now', 'tomorrow', 'yesterday'] },
    { name: 'before', params: 'campo ou data', snippet: '${1:today}', doc: 'Antes de outro campo ou de today, now, tomorrow, yesterday, 2026-01-01, 01/01/2026.', server: true, fieldParam: true, values: ['today', 'now', 'tomorrow', 'yesterday'] },
    { name: 'before_or_equal', params: 'campo ou data', snippet: '${1:today}', doc: 'Igual ou antes de outro campo ou data (today, now, tomorrow, yesterday…).', server: true, fieldParam: true, values: ['today', 'now', 'tomorrow', 'yesterday'] },
    { name: 'alpha', doc: 'Só letras (e espaços). Acentos contam como letra.', server: true },
    { name: 'alpha_num', doc: 'Letras e números.', server: true },
    { name: 'alpha_dash', doc: 'Letras, números, - e _.', server: true },
    { name: 'uuid', doc: 'UUID.', server: true },
    { name: 'ip', doc: 'IPv4 ou IPv6.', server: true },
    { name: 'regex', params: '/padrão/flags', snippet: '/${1:^[A-Z]+$}/', doc: 'Expressão regular no formato do PHP. Sempre a última regra (pode conter | e vírgulas).', server: true },
    { name: 'file', doc: 'Arquivo escolhido.', server: true },
    { name: 'file_size', params: '500K, 2M, 1G ou bytes', snippet: '${1:2M}', doc: 'Tamanho máximo de cada arquivo.', server: true, values: ['500K', '1M', '2M', '5M', '10M', '50M'] },
    { name: 'file_extension', params: 'jpg,png,pdf', snippet: '${1:pdf}', doc: 'Extensões permitidas (sem diferenciar maiúsculas).', server: true, values: ['pdf', 'jpg,jpeg,png', 'jpg,jpeg,png,webp', 'csv,xlsx'] },
    { name: 'file_mime', params: 'image/jpeg,application/pdf', snippet: '${1:application/pdf}', doc: 'Tipo informado pelo navegador (o servidor confere o conteúdo real).', server: true },
    { name: 'image', doc: 'Imagem (exceto SVG).', server: true },
    { name: 'image_dimensions', params: 'largura,altura', snippet: '${1:1920},${2:1080}', doc: 'Dimensões máximas (lidas no navegador; 0 = sem limite).', server: true },
    { name: 'unique', doc: 'Só o servidor confere: no navegador passa. Use remote para checar antes de enviar.', server: true , browser: false, phpAnchor: 'personalizadas', phpDoc: "Recebe uma função: `'unique' => function ($valor, $dados, $campo) { return true; }` (true = valor livre). Mensagem padrão: \"já está em uso\"." },
    { name: 'exists', doc: 'Só o servidor confere: no navegador passa.', server: true , browser: false, phpAnchor: 'personalizadas', phpDoc: "Recebe uma função: `'exists' => function ($valor, $dados, $campo) { return true; }` (true = o valor existe). Mensagem padrão: \"não foi encontrado\"." },
    { name: 'callback', doc: 'Só o servidor confere: no navegador passa.', server: true , browser: false, phpAnchor: 'personalizadas', phpDoc: "Função ou método estático: `'callback' => function ($valor, $dados, $campo) {…}` ou `'callback:Classe::metodo'`. Devolver uma string usa ela como mensagem." },
    { name: 'remote', params: 'url', snippet: '${1:index.php?option=com_x&task=x.verificar&format=json}', doc: 'Pergunta ao servidor (POST com field e value). Sucesso = válido; 422 = inválido, com a mensagem da resposta. Falha de rede = válido. Só no navegador.', server: false },
    { name: 'confirmed', params: 'campo (padrão: campo_confirmation)', doc: 'Confirmação igual (senha / senha_confirmation). Só no navegador.', server: false, fieldParam: true },
    { name: 'password', params: 'tamanho mínimo (padrão 8)', doc: 'Senha forte: maiúscula, minúscula, número e símbolo. Só no navegador.', server: false, values: ['8', '10', '12'] },
    { name: 'digits', params: 'n', snippet: '${1:6}', doc: 'Só dígitos, com tamanho exato. Só no navegador.', server: false },
    { name: 'digits_between', params: 'min,max', snippet: '${1:4},${2:8}', doc: 'Só dígitos, com tamanho entre limites. Só no navegador.', server: false },
    { name: 'starts_with', params: 'a,b', snippet: '${1:a}', doc: 'Começa com algum dos valores. Só no navegador.', server: false },
    { name: 'ends_with', params: 'a,b', snippet: '${1:a}', doc: 'Termina com algum dos valores. Só no navegador.', server: false },
    { name: 'credit_card', doc: 'Cartão (algoritmo de Luhn, 13 a 19 dígitos). Só no navegador.', server: false },
    { name: 'placa', doc: 'Placa antiga (ABC-1234) ou Mercosul (ABC1D23). Só no navegador.', server: false },
    { name: 'pis', doc: 'PIS/PASEP/NIS. Só no navegador.', server: false },
    { name: 'cnh', doc: 'CNH (dígitos verificadores). Só no navegador.', server: false }
];

/** Máscaras do Vigia (data-mask, x-mask, Vigia.mask). */
const masks = [
    { name: 'cpf', example: '123.456.789-09', unmasked: '12345678909' },
    { name: 'cnpj', example: '11.222.333/0001-81', unmasked: '11222333000181' },
    { name: 'cpf_cnpj', example: 'muda de CPF para CNPJ ao passar de 11 dígitos', unmasked: 'só dígitos' },
    { name: 'phone', example: '(11) 3333-4444 ou (11) 98765-4321, sozinho', unmasked: '11987654321' },
    { name: 'telefone', example: 'alias de phone', unmasked: '11987654321' },
    { name: 'celular', example: '(11) 98765-4321', unmasked: 'só dígitos' },
    { name: 'fixo', example: '(11) 3333-4444', unmasked: 'só dígitos' },
    { name: 'cep', example: '01310-100', unmasked: '01310100' },
    { name: 'date', example: '05/10/2026', unmasked: '2026-10-05' },
    { name: 'data', example: 'alias de date', unmasked: '2026-10-05' },
    { name: 'time', example: '14:30', unmasked: '14:30' },
    { name: 'hora', example: 'alias de time', unmasked: '14:30' },
    { name: 'time_seconds', example: '14:30:15', unmasked: '14:30:15' },
    { name: 'datetime', example: '05/10/2026 14:30', unmasked: '2026-10-05 14:30' },
    { name: 'money', example: 'R$ 1.234,56 (digitando da direita para a esquerda)', unmasked: '1234.56' },
    { name: 'moeda', example: 'alias de money', unmasked: '1234.56' },
    { name: 'dinheiro', example: 'alias de money', unmasked: '1234.56' },
    { name: 'decimal', example: '1.234,56', unmasked: '1234.56' },
    { name: 'integer', example: '1.234.567', unmasked: '1234567' },
    { name: 'inteiro', example: 'alias de integer', unmasked: '1234567' },
    { name: 'percent', example: '12,50%', unmasked: '12.50' },
    { name: 'placa', example: 'ABC-1D23 (maiúsculas)', unmasked: 'ABC1D23' },
    { name: 'credit_card', example: '4111 1111 1111 1111', unmasked: 'só dígitos' },
    { name: 'cartao', example: 'alias de credit_card', unmasked: 'só dígitos' },
    { name: 'validade_cartao', example: '12/29', unmasked: '1229' },
    { name: 'pis', example: '120.54681.05-0', unmasked: 'só dígitos' },
    { name: 'cnh', example: '11 dígitos', unmasked: '—' },
    { name: 'uuid', example: '8-4-4-4-12', unmasked: 'sem hífens' },
    { name: 'uppercase', example: 'só transforma o texto em maiúsculas', unmasked: 'igual' },
    { name: 'lowercase', example: 'só transforma o texto em minúsculas', unmasked: 'igual' },
    { name: 'digits', example: 'só aceita dígitos', unmasked: 'igual' }
];

/** Formatos da Vitrine (data-format, Vitrine.formats.format). */
const formats = [
    { name: 'text', doc: 'Texto como está.' },
    { name: 'money', doc: 'R$ 1.234,50' },
    { name: 'number', doc: 'Número com separadores brasileiros (1.234,5).' },
    { name: 'integer', doc: 'Inteiro com ponto de milhar (1.234).' },
    { name: 'date', doc: 'Data dd/mm/aaaa.' },
    { name: 'datetime', doc: 'Data e hora dd/mm/aaaa hh:mm.' },
    { name: 'boolean', doc: 'Sim / Não.' },
    { name: 'cpf_cnpj', doc: 'CPF ou CNPJ com máscara.' },
    { name: 'phone', doc: 'Telefone com máscara.' }
];

const events = {
    vigia: [
        { name: 'invalid', doc: 'Validação no navegador falhou. detail: { errors }' },
        { name: 'before', doc: 'Vai enviar. preventDefault() (ou onBefore devolvendo false) cancela. detail: { data }' },
        { name: 'success', doc: 'Resposta de sucesso. detail: { response, data }' },
        { name: 'error', doc: 'Falha (4xx/5xx, rede, timeout). detail: { error, errors }' },
        { name: 'complete', doc: 'Sempre, no fim. detail: { response }' }
    ],
    vitrine: [
        { name: 'before', doc: 'Antes de buscar (preventDefault() cancela). detail: { params }' },
        { name: 'loaded', doc: 'Página carregada e desenhada. detail: { items, meta, response, fromCache, appended }' },
        { name: 'error', doc: 'Falha ao buscar ou ao desenhar (não dispara em cancelamento). detail: { error }' },
        { name: 'state', doc: 'Começou/terminou de carregar. detail: { loading }' },
        { name: 'selection', doc: 'Seleção mudou. detail: { count, ids }' },
        { name: 'action', doc: 'Ação vai rodar (cancelável). detail: { name, item, ids }' },
        { name: 'actionDone', doc: 'Ação concluída. detail: { name, item, ids, response }' },
        { name: 'actionError', doc: 'Ação falhou. detail: { name, item, ids, error }' }
    ]
};

const FALSE = [{ name: 'false', doc: 'Desliga.' }];
const METHODS = ['get', 'post', 'put', 'patch', 'delete'].map((name) => ({ name }));

/**
 * Atributos do HTML.
 * values: lista de { name, doc } | 'rules' | 'masks' | 'formats' | 'fields'
 * bare: atributo sem valor (só a presença conta).
 * where: onde costuma ficar (só para a documentação).
 */
const attributes = [
    // ---------- Vigia: formulário ----------
    { name: 'data-vigia', lib: 'vigia', where: '<form>', bare: true, doc: 'Ativa o Vigia no formulário. O valor pode ser o JSON do `ValidationHelper::clientConfig()` e de outras opções.', anchor: 'primeiro-formulario' },
    { name: 'data-vigia-form', lib: 'vigia', where: 'contêiner', bare: true, doc: 'Ativa o Vigia num contêiner que não é `<form>` (formulário dentro de outro formulário).', anchor: 'envio-sem-form' },
    { name: 'data-vigia-url', lib: 'vigia', where: '<form>', doc: 'Para onde enviar (no lugar do `action`). Padrão: URL atual.', anchor: 'opcoes' },
    { name: 'data-vigia-validate-on', lib: 'vigia', where: '<form>', doc: 'Quando validar. Padrão `blur`.', values: [
        { name: 'blur', doc: 'Ao sair do campo e, depois do erro, a cada tecla (padrão).' },
        { name: 'input', doc: 'A cada tecla.' },
        { name: 'submit', doc: 'Só no envio (bom para formulários com centenas de campos).' }
    ], anchor: 'opcoes' },
    { name: 'data-vigia-submit', lib: 'vigia', where: '<form>', doc: '`native`: valida e deixa o navegador enviar (formulário clássico, com recarga). Padrão `ajax`.', values: [
        { name: 'native', doc: 'Valida e deixa o navegador enviar.' },
        { name: 'ajax', doc: 'Envia por AJAX (padrão).' }
    ], anchor: 'joomla-classico' },
    { name: 'data-vigia-confirm', lib: 'vigia', where: '<form>', doc: 'Texto de confirmação (window.confirm) antes de validar e enviar.', anchor: 'opcoes' },
    { name: 'data-vigia-reset', lib: 'vigia', where: '<form>', bare: true, doc: 'Limpa o formulário depois do sucesso.', anchor: 'envio-depois' },
    { name: 'data-vigia-redirect', lib: 'vigia', where: '<form>', doc: 'Navega para esta URL depois do sucesso. Também usa `data.redirect` da resposta.', anchor: 'envio-depois' },
    { name: 'data-vigia-success-message', lib: 'vigia', where: '<form>', doc: '`false` esconde a mensagem de sucesso.', values: FALSE, anchor: 'opcoes' },
    { name: 'data-vigia-notify', lib: 'vigia', where: '<form>', doc: 'Como mostrar a mensagem geral. Padrão `auto`.', values: [
        { name: 'auto', doc: 'Usa [data-vigia-message] ou Joomla.renderMessages (padrão).' },
        { name: 'joomla', doc: 'Sempre Joomla.renderMessages.' },
        { name: 'none', doc: 'Só estado e eventos.' }
    ], anchor: 'opcoes' },
    { name: 'data-vigia-focus', lib: 'vigia', where: '<form>', doc: '`false`: não foca (nem rola até) o primeiro campo inválido.', values: FALSE, anchor: 'opcoes' },
    { name: 'data-vigia-errors', lib: 'vigia', where: '<form>', doc: "Erros para mostrar ao carregar (depois de um envio nativo): `data-vigia-errors='{\"email\":[\"...\"]}'`.", anchor: 'erros-pagina' },
    { name: 'data-vigia-rules', lib: 'vigia', where: '<form>', doc: "Regras em JSON: `data-vigia-rules='{\"email\":\"required|email\"}'`.", json: 'rules', anchor: 'regras-js' },
    { name: 'data-vigia-messages', lib: 'vigia', where: '<form>', doc: "Mensagens em JSON: `{\"email.required\": \"...\"}`.", anchor: 'mensagens' },
    { name: 'data-vigia-labels', lib: 'vigia', where: '<form>', doc: "Rótulos em JSON (no lugar de :field): `{\"documento\": \"CPF ou CNPJ\"}`.", anchor: 'mensagens' },
    { name: 'data-vigia-message', lib: 'vigia', where: 'dentro do form', bare: true, doc: 'Onde a mensagem geral (sucesso/erro) aparece.', anchor: 'mensagem-geral' },
    { name: 'data-vigia-progress', lib: 'vigia', where: '<progress> / barra', bare: true, doc: 'Barra de progresso do upload (recebe a % do envio).', anchor: 'arquivos' },
    { name: 'data-vigia-feedback-for', lib: 'vigia', where: 'elemento de erro', doc: 'Elemento onde o Vigia escreve o erro do campo (criado sozinho se faltar).', values: 'fields', anchor: 'erros-servidor' },
    // ---------- Vigia: campo ----------
    { name: 'data-rules', lib: 'vigia', where: 'campo', doc: 'Regras do campo, como no PHP: `required|cpf|max_length:150`. `regex` sempre por último.', values: 'rules', anchor: 'regras' },
    { name: 'data-label', lib: 'vigia', where: 'campo', doc: 'Rótulo usado no lugar de :field nas mensagens (padrão: o `<label>` do campo).', anchor: 'mensagens' },
    { name: 'data-field', lib: 'vigia', where: 'campo', doc: 'Vigia: outra chave para o mesmo campo (ex.: `jform[email]` recebe erros de `email`). Vitrine (no template): campo do item a mostrar como texto (`cliente.nome`).', anchor: 'jform' },
    { name: 'data-error-for', lib: 'vigia', where: 'qualquer elemento', doc: 'Lugar escolhido para o erro desta chave (aceita `itens.1.qtd` ou `itens[1][qtd]`).', values: 'fields', anchor: 'erros-servidor' },
    { name: 'data-mask', lib: 'vigia', where: 'campo', doc: 'Máscara do campo.', values: 'masks', anchor: 'mascaras' },
    { name: 'data-unmask', lib: 'vigia', where: 'campo com máscara', bare: true, doc: 'Envia (e valida) o valor sem máscara: `R$ 1.234,56` → `1234.56`, `05/10/2026` → `2026-10-05`.', anchor: 'mascaras-regras' },
    { name: 'data-mask-decimals', lib: 'vigia', where: 'campo com máscara', doc: 'Casas decimais (money, decimal, percent).', values: [{ name: '0' }, { name: '2' }, { name: '3' }, { name: '4' }], anchor: 'mascaras' },
    { name: 'data-mask-prefix', lib: 'vigia', where: 'campo com máscara', doc: 'Prefixo (money: padrão `R$ `).', anchor: 'mascaras' },
    { name: 'data-mask-suffix', lib: 'vigia', where: 'campo com máscara', doc: 'Sufixo (percent: padrão `%`).', anchor: 'mascaras' },
    { name: 'data-mask-thousands', lib: 'vigia', where: 'campo com máscara', doc: 'Separador de milhar (padrão `.`).', anchor: 'mascaras' },
    { name: 'data-mask-negative', lib: 'vigia', where: 'campo com máscara', doc: 'Permite números negativos.', values: [{ name: 'true' }, { name: 'false' }], anchor: 'mascaras' },
    { name: 'data-loading-text', lib: 'vigia', where: 'botão de envio', doc: 'Texto do botão enquanto envia.', anchor: 'opcoes' },

    // ---------- Vitrine: contêiner ----------
    { name: 'data-vitrine', lib: 'vitrine', where: 'contêiner', doc: 'Ativa a Vitrine. O valor é a URL da listagem (JSON do `ApiResponseHelper::paginated()`).', anchor: 'visao-geral' },
    { name: 'data-vitrine-limit', lib: 'vitrine', where: 'contêiner', doc: 'Itens por página. Padrão 20.', values: [{ name: '10' }, { name: '20' }, { name: '25' }, { name: '50' }, { name: '100' }] },
    { name: 'data-vitrine-sort', lib: 'vitrine', where: 'contêiner', doc: 'Campo da ordem inicial.' },
    { name: 'data-vitrine-direction', lib: 'vitrine', where: 'contêiner', doc: 'Direção da ordem inicial.', values: [{ name: 'ASC' }, { name: 'DESC' }] },
    { name: 'data-vitrine-id', lib: 'vitrine', where: 'contêiner', doc: 'Campo usado como id na seleção e nas ações. Padrão `id`.' },
    { name: 'data-vitrine-prefix', lib: 'vitrine', where: 'contêiner', doc: 'Prefixo dos parâmetros na URL quando há mais de uma vitrine (padrão: id do contêiner).' },
    { name: 'data-vitrine-history', lib: 'vitrine', where: 'contêiner', doc: '`false`: não grava página e filtros na URL (lista em modal).', values: FALSE },
    { name: 'data-vitrine-cache', lib: 'vitrine', where: 'contêiner', doc: 'Segundos que as páginas vistas ficam em memória (0 desliga). Padrão 60.', values: [{ name: '0' }, { name: '30' }, { name: '60' }, { name: '300' }] },
    { name: 'data-vitrine-prefetch', lib: 'vitrine', where: 'contêiner', doc: '`false`: não busca a próxima página em segundo plano.', values: FALSE },
    { name: 'data-vitrine-skeleton', lib: 'vitrine', where: 'contêiner', doc: 'Linhas fantasma na primeira carga (0 desliga). Padrão 5.', values: [{ name: '0' }, { name: '3' }, { name: '5' }, { name: '10' }] },
    { name: 'data-vitrine-refresh', lib: 'vitrine', where: 'contêiner', doc: 'Atualiza sozinho a cada N segundos (mínimo 5). Pausa com a aba escondida e com itens selecionados.', values: [{ name: '15' }, { name: '30' }, { name: '60' }] },
    { name: 'data-vitrine-remember', lib: 'vitrine', where: 'contêiner', doc: 'Nome para guardar no navegador o tamanho e a ordem escolhidos.' },
    // ---------- Vitrine: partes ----------
    { name: 'data-vitrine-items', lib: 'vitrine', where: '<tbody> / lista', bare: true, doc: 'Onde os itens entram (obrigatório).' },
    { name: 'data-vitrine-template', lib: 'vitrine', where: '<template>', bare: true, doc: 'Template de uma linha (`<template data-vitrine-template>`).' },
    { name: 'data-vitrine-filters', lib: 'vitrine', where: '<form>', bare: true, doc: 'Formulário de filtros: cada campo vira parâmetro (vazios não vão; `x[]` vira lista).' },
    { name: 'data-vitrine-pagination', lib: 'vitrine', where: '<nav>', doc: 'Onde a paginação é desenhada e o estilo dela.', values: [
        { name: 'numbers', doc: 'Números (padrão).' },
        { name: 'jpaginate', doc: 'Faixa deslizante no estilo jQuery Paginate.' },
        { name: 'more', doc: 'Botão "Carregar mais".' },
        { name: 'infinite', doc: 'Rolagem infinita.' }
    ] },
    { name: 'data-vitrine-display', lib: 'vitrine', where: '<nav jpaginate>', doc: 'Quantas páginas a faixa jpaginate mostra (mínimo 3). Padrão 7.', values: [{ name: '5' }, { name: '7' }, { name: '9' }] },
    { name: 'data-vitrine-empty', lib: 'vitrine', where: 'qualquer', bare: true, doc: 'Mostrado quando não há registros.' },
    { name: 'data-vitrine-error', lib: 'vitrine', where: 'qualquer', bare: true, doc: 'Mostrado quando a busca falha.' },
    { name: 'data-vitrine-error-message', lib: 'vitrine', where: 'dentro do [data-vitrine-error]', bare: true, doc: 'Recebe o texto do erro.' },
    { name: 'data-vitrine-retry', lib: 'vitrine', where: 'botão', bare: true, doc: 'Botão que repete a busca que falhou.' },
    { name: 'data-vitrine-loading', lib: 'vitrine', where: 'qualquer', bare: true, doc: 'Mostrado enquanto carrega.' },
    { name: 'data-vitrine-message', lib: 'vitrine', where: 'qualquer', bare: true, doc: 'Mensagens das ações (sucesso/erro).' },
    { name: 'data-vitrine-summary', lib: 'vitrine', where: 'qualquer', bare: true, doc: 'Resumo: "Mostrando 1 a 20 de 135".' },
    { name: 'data-vitrine-limit-select', lib: 'vitrine', where: '<select>', bare: true, doc: 'Select que muda o tamanho da página.' },
    { name: 'data-vitrine-reset', lib: 'vitrine', where: 'botão', bare: true, doc: 'Volta filtros, ordem e tamanho iniciais.' },
    { name: 'data-vitrine-more', lib: 'vitrine', where: 'botão', bare: true, doc: 'Botão "Carregar mais" próprio.' },
    { name: 'data-vitrine-export', lib: 'vitrine', where: '<a>', bare: true, doc: 'O link leva os filtros e a ordem atuais (para o ExportHelper).' },
    { name: 'data-vitrine-batch', lib: 'vitrine', where: 'qualquer', bare: true, doc: 'Barra de ações em lote (aparece com itens selecionados).' },
    { name: 'data-vitrine-selected-count', lib: 'vitrine', where: 'qualquer', bare: true, doc: 'Recebe a quantidade de selecionados.' },
    { name: 'data-select-all', lib: 'vitrine', where: 'checkbox', bare: true, doc: 'Checkbox que seleciona todos da página.' },
    { name: 'data-sort', lib: 'vitrine', where: '<th>', doc: 'Cabeçalho que ordena por este campo (clicar alterna a direção).' },
    { name: 'data-debounce', lib: 'vitrine', where: 'campo de filtro', doc: 'ms de espera ao digitar neste filtro (padrão 350).', values: [{ name: '0' }, { name: '350' }, { name: '600' }] },
    // ---------- Vitrine: template ----------
    { name: 'data-format', lib: 'vitrine', where: 'template', doc: 'Formata o data-field.', values: 'formats' },
    { name: 'data-href', lib: 'vitrine', where: 'template', doc: 'href com {campo} (codificado). `data-href="{link}"` sozinho usa a URL pronta.' },
    { name: 'data-src', lib: 'vitrine', where: 'template', doc: 'src com {campo}.' },
    { name: 'data-title', lib: 'vitrine', where: 'template', doc: 'title com {campo}.' },
    { name: 'data-value', lib: 'vitrine', where: 'template', doc: 'value com {campo}.' },
    { name: 'data-if', lib: 'vitrine', where: 'template', doc: 'Mantém o elemento só se o campo for verdadeiro (0, "0", "", null, false e lista vazia são falsos).' },
    { name: 'data-unless', lib: 'vitrine', where: 'template', doc: 'Mantém o elemento só se o campo for falso.' },
    { name: 'data-select', lib: 'vitrine', where: 'checkbox do template', bare: true, doc: 'Checkbox de seleção da linha (o valor é o id).' },
    // ---------- Vitrine: ações ----------
    { name: 'data-action', lib: 'vitrine', where: 'botão do template', doc: 'Botão de ação da linha (nome de `actions` ou envio para data-url).' },
    { name: 'data-batch-action', lib: 'vitrine', where: 'botão em [data-vitrine-batch]', doc: 'Ação em lote com os selecionados (envia `ids[]`).' },
    { name: 'data-url', lib: 'vitrine', where: 'botão de ação', doc: 'Para onde enviar a ação ({campo} do item é substituído).' },
    { name: 'data-method', lib: 'vitrine', where: 'botão de ação', doc: 'post (padrão); put/patch/delete vão em JSON (leia com InputHelper::request()); get na query.', values: METHODS },
    { name: 'data-confirm', lib: 'vitrine', where: 'botão de ação', doc: 'Confirmação: {campo} na linha, :count no lote.' },
    { name: 'data-reload', lib: 'vitrine', where: 'botão de ação', doc: '`false`: não recarrega depois do sucesso.', values: FALSE }
];

/** Atributos com prefixo: data-msg-<regra>, data-attr-<atributo>, data-class-<classe>. */
const prefixAttributes = [
    { prefix: 'data-msg-', lib: 'vigia', doc: 'Mensagem própria desta regra neste campo (`data-msg-required="Informe o CPF."`). `_` vira `-`: `data-msg-min-length`.', from: 'rules' },
    { prefix: 'data-attr-', lib: 'vitrine', doc: 'Qualquer atributo com {campo} no template (`data-attr-aria-label="Pedido {id}"`). Atributos on* são ignorados.', examples: ['aria-label', 'data-id', 'alt', 'target'] },
    { prefix: 'data-class-', lib: 'vitrine', doc: 'Adiciona a classe se o campo do item for verdadeiro (`data-class-table-warning="atrasado"`).', examples: ['table-warning', 'table-danger', 'text-muted', 'fw-bold'] }
];

/** Componente Alpine: x-data="vigia(opções, estado)". */
const alpine = {
    members: [
        { name: 'errors', kind: 'property', doc: '{ campo: [mensagens] }' },
        { name: 'error', kind: 'method', signature: "error(campo: string): string", doc: 'Primeira mensagem do campo (ou "").' },
        { name: 'hasError', kind: 'method', signature: 'hasError(campo: string): boolean', doc: 'O campo tem erro.' },
        { name: 'valid', kind: 'property', doc: 'Sem erros.' },
        { name: 'loading', kind: 'property', doc: 'Enviando.' },
        { name: 'progress', kind: 'property', doc: '% do upload.' },
        { name: 'message', kind: 'property', doc: 'Mensagem geral.' },
        { name: 'messageType', kind: 'property', doc: "'success' | 'error' | 'warning' | 'info'" },
        { name: 'response', kind: 'property', doc: 'Última resposta normalizada.' },
        { name: 'submit', kind: 'method', signature: 'submit()', doc: 'Valida e envia.' },
        { name: 'validate', kind: 'method', signature: 'validate()', doc: 'Valida tudo.' },
        { name: 'reset', kind: 'method', signature: 'reset()', doc: 'Limpa o formulário e os erros.' },
        { name: 'setErrors', kind: 'method', signature: 'setErrors(errors)', doc: 'Limpa e mostra estes erros.' },
        { name: 'form', kind: 'method', signature: 'form(): VigiaForm', doc: 'A instância do Vigia (todos os métodos).' }
    ]
};

// Seção da documentação da Vitrine para quem não indicou uma.
const VITRINE_ANCHORS = {
    paginacao: ['data-vitrine-pagination', 'data-vitrine-display', 'data-vitrine-limit-select', 'data-vitrine-summary', 'data-vitrine-more'],
    recursos: ['data-vitrine-cache', 'data-vitrine-prefetch', 'data-vitrine-skeleton', 'data-vitrine-refresh', 'data-vitrine-remember', 'data-vitrine-export'],
    filtros: ['data-vitrine-filters', 'data-vitrine-reset', 'data-debounce'],
    url: ['data-vitrine-prefix', 'data-vitrine-history'],
    template: ['data-vitrine-template', 'data-format', 'data-href', 'data-src', 'data-title', 'data-value', 'data-if', 'data-unless', 'data-select', 'data-attr-', 'data-class-'],
    acoes: ['data-action', 'data-batch-action', 'data-url', 'data-method', 'data-confirm', 'data-reload', 'data-vitrine-batch', 'data-vitrine-selected-count', 'data-select-all', 'data-vitrine-message']
};

for (const item of attributes.concat(prefixAttributes)) {
    const key = item.name || item.prefix;
    if (item.lib !== 'vitrine' || item.anchor) {
        continue;
    }
    item.anchor = Object.keys(VITRINE_ANCHORS).find((anchor) => VITRINE_ANCHORS[anchor].includes(key)) || 'visao-geral';
}

module.exports = { DOCS_VIGIA, DOCS_VITRINE, rules, masks, formats, events, attributes, prefixAttributes, alpine };
