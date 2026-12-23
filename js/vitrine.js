/*!
 * Vitrine.js 1.1.0
 * Telas de listagem para componentes Joomla: paginação, ordenação e
 * filtros na URL, busca com espera, cancelamento da requisição anterior,
 * ações por linha e em lote. Par do Vigia.js, sobre
 * ApiResponseHelper::paginated() e InputHelper::pagination()/sorting()/filters()
 * (https://github.com/heuderdev/helpers-joomla).
 *
 * Requer o Vigia.js (e o axios) carregados antes.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(root);
    } else {
        root.Vitrine = factory(root);
    }
}(typeof window !== 'undefined' ? window : this, function (window) {
    'use strict';

    var document = window.document;
    var VERSION = '1.1.0';

    var config = {
        limit: 20,
        debounce: 350,
        // Atualiza a URL do navegador (F5 e "voltar" mantêm página e filtros).
        history: true,
        pagesAround: 2,
        // 'numbers' (padrão: « ‹ 1 … 4 5 6 … 20 › ») ou 'jpaginate' (faixa de páginas que desliza, como o jQuery Paginate).
        paginationStyle: 'numbers',
        // Estilo 'jpaginate': quantas páginas a faixa mostra e a velocidade ao segurar a seta (ms).
        jpaginate: { display: 7, holdDelay: 350, holdSpeed: 90, goto: true },
        // Páginas já vistas ficam em memória por N segundos (0 desliga); a próxima é buscada antes do clique.
        cache: 60,
        prefetch: true,
        // Linhas "fantasma" enquanto a primeira página carrega (0 desliga).
        skeleton: 5,
        autoInit: true,
        params: { page: 'page', limit: 'limit', sort: 'sort', direction: 'direction' },
        classes: {
            pagination: 'pagination',
            pageItem: 'page-item',
            pageLink: 'page-link',
            active: 'active',
            disabled: 'disabled',
            loading: 'vitrine-loading',
            sortAsc: 'vitrine-sort-asc',
            sortDesc: 'vitrine-sort-desc',
            selected: 'vitrine-selected'
        },
        messages: {
            error: 'Não foi possível carregar a lista.',
            confirmBatch: 'Aplicar a :count itens selecionados?',
            summary: 'Mostrando :from–:to de :total',
            summaryEmpty: 'Nenhum registro',
            previous: 'Anterior',
            next: 'Próxima',
            first: 'Primeira',
            last: 'Última',
            slidePrevious: 'Mostrar páginas anteriores',
            slideNext: 'Mostrar próximas páginas',
            pageOf: 'Página :page de :total',
            goTo: 'Ir para a página',
            go: 'Ir',
            loadMore: 'Carregar mais (:remaining restantes)',
            retry: 'Tentar de novo',
            // Erro de JavaScript (callback, template, Vigia ausente): detalhes no console.
            client: 'Ocorreu um erro inesperado ao mostrar a lista. Atualize a página e tente novamente.',
            allLoaded: 'Todos os :total registros carregados'
        }
    };

    // ------------------------------------------------------------------
    // Utilidades
    // ------------------------------------------------------------------

    function str(value) {
        return value === null || value === undefined ? '' : String(value);
    }

    function extend(target) {
        for (var i = 1; i < arguments.length; i++) {
            var source = arguments[i] || {};

            Object.keys(source).forEach(function (key) {
                target[key] = source[key];
            });
        }

        return target;
    }

    function deepExtend(target, source) {
        Object.keys(source || {}).forEach(function (key) {
            if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key]) && target[key] && typeof target[key] === 'object') {
                deepExtend(target[key], source[key]);
            } else {
                target[key] = source[key];
            }
        });

        return target;
    }

    function getPath(item, path) {
        var value = item;

        str(path).split('.').forEach(function (part) {
            value = value !== null && value !== undefined ? value[part] : undefined;
        });

        return value;
    }

    // 'index.php?id={id}&c={cliente.nome}' -> valores codificados para URL
    function fillUrl(template, item) {
        // O atributo inteiro é um campo ({link}): é uma URL pronta, vai sem codificar (safeUrl confere o esquema).
        var whole = /^\{([a-zA-Z0-9_.]+)\}$/.exec(str(template).trim());

        if (whole) {
            return str(getPath(item, whole[1]));
        }

        return str(template).replace(/\{([a-zA-Z0-9_.]+)\}/g, function (m, path) {
            return encodeURIComponent(str(getPath(item, path)));
        });
    }

    // Mesmo, sem codificar (textos: confirmações, títulos)
    function fillText(template, item) {
        return str(template).replace(/\{([a-zA-Z0-9_.]+)\}/g, function (m, path) {
            return str(getPath(item, path));
        });
    }

    function addClasses(el, names) {
        str(names).split(/\s+/).filter(Boolean).forEach(function (name) {
            el.classList.add(name);
        });
    }

    function removeClasses(el, names) {
        str(names).split(/\s+/).filter(Boolean).forEach(function (name) {
            el.classList.remove(name);
        });
    }

    function emit(el, name, detail, cancelable) {
        var event = new window.CustomEvent(name, { bubbles: true, cancelable: !!cancelable, detail: detail });

        return el.dispatchEvent(event);
    }

    function message(name, values) {
        var text = config.messages[name] || '';

        // Chaves maiores primeiro: ':total' antes de ':to'.
        Object.keys(values || {}).sort(function (a, b) { return b.length - a.length; }).forEach(function (key) {
            text = text.split(':' + key).join(str(values[key]));
        });

        return text;
    }

    function vigia() {
        if (!window.Vigia || !window.Vigia.http) {
            throw new Error('Vitrine.js precisa do Vigia.js (e do axios) carregados antes.');
        }

        return window.Vigia;
    }

    function logError() {
        if (window.console && window.console.error) {
            window.console.error.apply(window.console, ['[Vitrine]'].concat([].slice.call(arguments)));
        }
    }

    // Requisição que nunca lança: sem Vigia/axios, rejeita (e a tela mostra o erro).
    function request(method, url, data, options) {
        try {
            return method === 'get'
                ? vigia().http.get(url, data, options)
                : vigia().http.request(extend({ url: url, method: method, data: data }, options));
        } catch (e) {
            return Promise.reject(e);
        }
    }

    function clientError(original) {
        var error = new Error(config.messages.client);

        error.name = 'VigiaError';
        error.type = 'client';
        error.isClient = true;
        error.errors = {};
        error.original = original;

        return error;
    }

    // Qualquer erro -> VigiaError (o do Vigia 1.1+ classifica e registra no console).
    function toError(error) {
        if (error && error.name === 'VigiaError') {
            return error;
        }

        if (window.Vigia && window.Vigia.http && typeof window.Vigia.http.toError === 'function') {
            var converted = window.Vigia.http.toError(error);

            if (converted.isClient) {
                converted.message = config.messages.client;
            }

            return converted;
        }

        logError('Erro de JavaScript:', error);

        return clientError(error);
    }

    /*
     * Resposta 2xx que não é sucesso: HTML no lugar de JSON (sessão
     * expirada, tela de login) ou success: false (JsonResponse do Joomla).
     * Antes isso virava "Nenhum registro" ou uma mensagem verde.
     */
    function responseProblem(response, url) {
        var V = window.Vigia;

        if (V && V.http && typeof V.http.problem === 'function') {
            return V.http.problem(response, url);
        }

        if (!response || response.json === false || response.success === false) {
            var error = new Error((response && response.message) || config.messages.error);

            error.name = 'VigiaError';
            error.type = response && response.json === false ? 'unexpected' : 'http';
            error.errors = (response && response.errors) || {};
            error.response = response || null;

            return error;
        }

        return null;
    }

    // Resposta 2xx sem sucesso: o que o desenvolvedor precisa para achar a causa.
    function reportProblem(problem, requisicao) {
        var data = problem.response ? problem.response.data : null;
        var details = { tipo: problem.type, mensagem: problem.message, requisicao: requisicao };

        if (typeof data === 'string' && data.trim() !== '') {
            details.resposta = data.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
        }

        logError('Resposta sem sucesso:', details);
    }

    // Mensagens de um erro: as dos campos (422) dizem o que corrigir; senão, a mensagem.
    function errorMessages(error) {
        var list = [];
        var errors = (error && error.errors) || {};

        Object.keys(errors).forEach(function (key) {
            [].concat(errors[key]).forEach(function (text) {
                text = str(text).trim();

                if (text && list.indexOf(text) === -1) {
                    list.push(text);
                }
            });
        });

        return list.length ? list : [(error && error.message) || config.messages.error];
    }

    function cssEscape(value) {
        if (window.CSS && window.CSS.escape) {
            return window.CSS.escape(value);
        }

        return String(value).replace(/["\\\]\[]/g, '\\$&');
    }

    // ------------------------------------------------------------------
    // Formatos (data-format)
    // ------------------------------------------------------------------

    var moneyFormat = typeof window.Intl !== 'undefined' ? new window.Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }) : null;
    var numberFormat = typeof window.Intl !== 'undefined' ? new window.Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : null;

    function pad(n) {
        return n < 10 ? '0' + n : String(n);
    }

    /*
     * Datas do banco são UTC (DateHelper): 'Y-m-d H:i:s' é convertida para
     * o fuso do navegador; 'Y-m-d' (só data) não muda de dia.
     */
    function parseDate(value) {
        var text = str(value).trim();
        var onlyDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);

        if (onlyDate) {
            return { date: new Date(+onlyDate[1], +onlyDate[2] - 1, +onlyDate[3]), dateOnly: true };
        }

        var sql = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text);

        if (sql) {
            return { date: new Date(Date.UTC(+sql[1], +sql[2] - 1, +sql[3], +sql[4], +sql[5], +(sql[6] || 0))), dateOnly: false };
        }

        var parsed = new Date(text);

        return isNaN(parsed.getTime()) ? null : { date: parsed, dateOnly: false };
    }

    var FORMATS = {
        text: function (v) { return str(v); },
        money: function (v) {
            var n = parseFloat(v);

            if (isNaN(n)) {
                return '';
            }

            return moneyFormat ? moneyFormat.format(n) : 'R$ ' + n.toFixed(2).replace('.', ',');
        },
        number: function (v) {
            var n = parseFloat(v);

            return isNaN(n) ? '' : (numberFormat ? numberFormat.format(n) : n.toFixed(2).replace('.', ','));
        },
        integer: function (v) {
            var n = parseInt(v, 10);

            return isNaN(n) ? '' : n.toLocaleString('pt-BR');
        },
        date: function (v) {
            var p = parseDate(v);

            return p ? pad(p.date.getDate()) + '/' + pad(p.date.getMonth() + 1) + '/' + p.date.getFullYear() : '';
        },
        datetime: function (v) {
            var p = parseDate(v);

            if (!p) {
                return '';
            }

            return FORMATS.date(v) + (p.dateOnly ? '' : ' ' + pad(p.date.getHours()) + ':' + pad(p.date.getMinutes()));
        },
        boolean: function (v) {
            return v === true || v === 1 || v === '1' || v === 'true' ? 'Sim' : 'Não';
        },
        cpf_cnpj: function (v) {
            return window.Vigia && window.Vigia.mask ? window.Vigia.mask.format(str(v), 'cpf_cnpj') : str(v);
        },
        phone: function (v) {
            return window.Vigia && window.Vigia.mask ? window.Vigia.mask.format(str(v), 'phone') : str(v);
        }
    };

    function format(value, name, item) {
        if (!name) {
            return str(value);
        }

        return own(FORMATS, name) ? str(FORMATS[name](value, item)) : str(value);
    }

    function canonicalQuery(search) {
        var pairs = [];

        new window.URLSearchParams(search).forEach(function (value, key) {
            pairs.push(key + '=' + value);
        });

        return pairs.sort().join('&');
    }

    function own(object, key) {
        return Object.prototype.hasOwnProperty.call(object, key);
    }

    // ------------------------------------------------------------------
    // Vitrine
    // ------------------------------------------------------------------

    function VitrineInstance(el, options) {
        this.el = el;
        this.options = extend({}, options || {});
        this.items = [];
        this.meta = {};
        this.response = null;
        this.loading = false;
        this.error = null;
        this.selection = {};
        this._controller = null;
        this._sequence = 0;
        this._timer = null;
        this._listeners = {};
        this._cache = {};
        this._prefetchController = null;
        this._refreshTimer = null;
        this._observer = null;

        var data = el.dataset || {};

        this.url = this.options.url || data.vitrine || el.getAttribute('data-vitrine') || '';
        this.prefix = this.options.prefix !== undefined ? this.options.prefix : (data.vitrinePrefix !== undefined ? data.vitrinePrefix : this._autoPrefix());
        this.idField = this.options.idField || data.vitrineId || 'id';
        this.useHistory = this.options.history !== undefined ? this.options.history : (data.vitrineHistory !== undefined ? data.vitrineHistory !== 'false' : config.history);

        this.state = {
            page: 1,
            limit: parseInt(this.options.limit || data.vitrineLimit || config.limit, 10),
            sort: this.options.sort || data.vitrineSort || '',
            direction: (this.options.direction || data.vitrineDirection || 'ASC').toUpperCase(),
            filters: extend({}, this.options.filters || {})
        };

        this._defaults = JSON.parse(JSON.stringify(this.state));

        this.parts = {
            items: el.querySelector('[data-vitrine-items]'),
            template: el.querySelector('template[data-vitrine-template]'),
            filters: el.querySelector('[data-vitrine-filters]'),
            pagination: el.querySelector('[data-vitrine-pagination]'),
            empty: el.querySelector('[data-vitrine-empty]'),
            error: el.querySelector('[data-vitrine-error]'),
            loadingBox: el.querySelector('[data-vitrine-loading]'),
            summary: el.querySelector('[data-vitrine-summary]'),
            limitSelect: el.querySelector('[data-vitrine-limit-select]'),
            selectAll: el.querySelector('[data-select-all]'),
            batch: el.querySelector('[data-vitrine-batch]'),
            selectedCount: el.querySelector('[data-vitrine-selected-count]')
        };

        if (!this.parts.items) {
            throw new Error('Vitrine.js: falta o elemento [data-vitrine-items] (o <tbody> ou a lista onde os itens entram).');
        }

        var number = function (option, attribute, fallback) {
            if (option !== undefined) {
                return Number(option);
            }

            return attribute !== undefined && attribute !== '' ? Number(attribute) : fallback;
        };

        this.cacheSeconds = number(this.options.cache, data.vitrineCache, config.cache);
        this.prefetchEnabled = this.options.prefetch !== undefined ? !!this.options.prefetch : (data.vitrinePrefetch !== undefined ? data.vitrinePrefetch !== 'false' : config.prefetch);
        this.refreshSeconds = number(this.options.refresh, data.vitrineRefresh, 0);
        this.skeletonRows = number(this.options.skeleton, data.vitrineSkeleton, config.skeleton);
        this.rememberKey = this.options.remember || data.vitrineRemember || '';

        this._readUrl();
        this._restorePreferences();
        this._writeFiltersToForm();
        this._bind();
        this._renderSortHeaders();

        if (this.parts.limitSelect) {
            this.parts.limitSelect.value = String(this.state.limit);
        }

        if (this.options.autoLoad !== false) {
            this.load();
        }

        this._startRefresh();
    }

    /*
     * Mais de uma vitrine na página e nenhum prefixo: cada uma guardaria
     * page/sort/filtros na URL com os mesmos nomes e uma apagaria o estado
     * da outra. Usa o id do contêiner (pedidos_page) ou, sem id, a posição
     * na página (vitrine2_page), avisando no console.
     */
    VitrineInstance.prototype._autoPrefix = function () {
        var all = Array.from(document.querySelectorAll('[data-vitrine]'));

        if (all.indexOf(this.el) === -1) {
            all.push(this.el);
        }

        if (all.length < 2) {
            return '';
        }

        var id = str(this.el.id).replace(/[^A-Za-z0-9_-]/g, '');

        if (id) {
            return id;
        }

        var position = all.indexOf(this.el) + 1;

        if (window.console && window.console.warn) {
            window.console.warn('[Vitrine] Há ' + all.length + ' vitrines na página e esta não tem id nem data-vitrine-prefix: usando o prefixo "vitrine' + position
                + '" na URL. Dê um id ao contêiner para o link continuar certo se a ordem das tabelas mudar.');
        }

        return 'vitrine' + position;
    };

    VitrineInstance.prototype.on = function (name, callback) {
        (this._listeners[name] = this._listeners[name] || []).push(callback);

        return this;
    };

    /*
     * Erro num callback (onLoaded, on('state')...) é bug de quem usa a
     * Vitrine: vai ao console e não trava a lista. Num evento cancelável
     * (before, action), o erro cancela.
     */
    VitrineInstance.prototype._trigger = function (name, detail, cancelable) {
        var callbackName = 'on' + name.charAt(0).toUpperCase() + name.slice(1);
        var self = this;
        var result;
        var failed = false;
        var call = function (callback, label) {
            try {
                return callback.call(self, detail, self);
            } catch (e) {
                failed = true;
                logError('Erro no callback ' + label + ':', e);
                return undefined;
            }
        };

        if (typeof this.options[callbackName] === 'function') {
            result = call(this.options[callbackName], callbackName);
        }

        (this._listeners[name] || []).forEach(function (callback) {
            call(callback, 'on(\'' + name + '\')');
        });

        var allowed = emit(this.el, 'vitrine:' + name, extend({ vitrine: this }, detail), cancelable);

        return result !== false && allowed && !(cancelable && failed);
    };

    // Parâmetros da requisição: page, limit, sort, direction + filtros.
    VitrineInstance.prototype.params = function () {
        var p = config.params;
        var params = {};

        params[p.page] = this.state.page;
        params[p.limit] = this.state.limit;

        if (this.state.sort) {
            params[p.sort] = this.state.sort;
            params[p.direction] = this.state.direction;
        }

        Object.keys(this.state.filters).forEach(function (key) {
            var value = this.state.filters[key];

            if (value !== '' && value !== null && value !== undefined && !(Array.isArray(value) && !value.length)) {
                params[key] = value;
            }
        }, this);

        return extend(params, typeof this.options.params === 'function' ? this.options.params(this) : this.options.params);
    };

    /*
     * Busca a página atual. Uma requisição em andamento é cancelada:
     * a última busca digitada sempre vence. Opções: force (ignora o
     * cache), append (soma itens: "carregar mais"), background
     * (atualização automática: sem indicador de carregamento).
     */
    VitrineInstance.prototype.load = function (options) {
        var self = this;
        var params;

        options = options || {};

        try {
            params = this.params();
        } catch (e) {
            return Promise.resolve(this._fail(toError(e), options));
        }

        // Cancelado no before: a requisição em andamento segue valendo (nada fica preso em "carregando").
        if (this._trigger('before', { params: params }, true) === false) {
            return Promise.resolve(null);
        }

        var sequence = ++this._sequence;

        if (this._controller) {
            this._controller.abort();
        }

        if (this._prefetchController) {
            this._prefetchController.abort();
            this._prefetchController = null;
        }

        this._controller = typeof window.AbortController !== 'undefined' ? new window.AbortController() : null;

        // Recargas (reload) e restaurações do histórico não criam entradas novas.
        if (!options.background && !options.fromHistory && !this._restoring) {
            this._writeUrl();
        }

        this._restoring = false;

        var cached = options.force ? null : this._cacheGet(params);
        // Erro ao desenhar (template, renderItem, onItem, transform): nunca deixa a lista presa.
        var renderFailed = function (error) {
            if (sequence !== self._sequence) {
                return null;
            }

            return self._fail(toError(error), options);
        };

        if (cached) {
            return Promise.resolve().then(function () {
                return self._apply(cached, options, true);
            }).catch(renderFailed);
        }

        if (!options.background) {
            this._setLoading(true);
            this._renderSkeleton(options.append);
        }

        return request('get', this.url, params, this._controller ? { signal: this._controller.signal } : {}).then(function (response) {
            if (sequence !== self._sequence) {
                return null;
            }

            var problem = responseProblem(response, self.url);

            if (problem) {
                reportProblem(problem, 'GET ' + self.url);

                return self._fail(problem, options);
            }

            self._cacheSet(params, response);

            return self._apply(response, options, false);
        }, function (error) {
            error = toError(error);

            if (error.isCancel || sequence !== self._sequence) {
                return null;
            }

            return self._fail(error, options);
        }).catch(renderFailed);
    };

    /*
     * Falha ao buscar ou desenhar: tira o carregamento e as linhas
     * fantasma, mostra o erro (com "Tentar de novo") e guarda o que
     * falhou para retry() repetir exatamente isso.
     */
    VitrineInstance.prototype._fail = function (error, options) {
        options = options || {};

        // "Carregar mais" que falhou: a página volta, senão a próxima tentativa pularia uma.
        if (options.append && options.previousPage) {
            this.state.page = options.previousPage;
        }

        this.error = error;
        this._failed = options;
        this._removeSkeleton();
        this._setLoading(false);

        if (this.parts.empty && !this.items.length) {
            this.parts.empty.hidden = true;
        }

        // Em segundo plano, só a sessão vencida aparece: o resto tenta de novo no próximo ciclo.
        if (!options.background || error.isSession) {
            this._renderError(error);
        }

        this._trigger('error', { error: error });

        return null;
    };

    // Repete a última busca que falhou (o botão [data-vitrine-retry] chama isto).
    VitrineInstance.prototype.retry = function () {
        var failed = this._failed;

        this._failed = null;

        if (failed && failed.append) {
            return this.loadMore();
        }

        return this.load({ force: true });
    };

    // Aplica uma resposta (do servidor ou do cache) e desenha.
    VitrineInstance.prototype._apply = function (response, options, fromCache) {
        var paginacao = response.meta && response.meta.paginacao ? response.meta.paginacao : null;
        var items = Array.isArray(response.data) ? response.data : [];
        var append = !!options.append;

        // transform(item): campos calculados antes de desenhar (data-if, {campo} nas URLs...).
        if (typeof this.options.transform === 'function') {
            items = items.map(this.options.transform, this);
        }
        var start = append ? this.items.length : 0;

        this.response = response;
        this._failed = null;
        this.items = append ? this.items.concat(items) : items;
        this.meta = paginacao || { total: this.items.length, por_pagina: this.state.limit, pagina_atual: 1, total_paginas: 1 };
        this.error = null;

        // Página além do fim (ex.: excluiu o último item da última página): volta uma.
        if (!append && !items.length && this.meta.total > 0 && this.state.page > 1 && this.state.page > this.meta.total_paginas) {
            this.state.page = Math.max(1, this.meta.total_paginas);

            return this.load({ force: true });
        }

        this._render(append ? start : null);
        this._setLoading(false);
        this._trigger('loaded', { items: this.items, meta: this.meta, response: response, fromCache: fromCache, appended: append ? items : null });
        this._prefetchNext();

        return response;
    };

    // ------------------------------------------------------------------
    // Cache de páginas e pré-carregamento
    // ------------------------------------------------------------------

    VitrineInstance.prototype._cacheKey = function (params) {
        var sorted = {};

        Object.keys(params).sort().forEach(function (key) {
            sorted[key] = params[key];
        });

        return JSON.stringify(sorted);
    };

    VitrineInstance.prototype._cacheGet = function (params) {
        if (!(this.cacheSeconds > 0)) {
            return null;
        }

        var entry = this._cache[this._cacheKey(params)];

        return entry && Date.now() - entry.time < this.cacheSeconds * 1000 ? entry.response : null;
    };

    VitrineInstance.prototype._cacheSet = function (params, response) {
        if (!(this.cacheSeconds > 0)) {
            return;
        }

        var keys = Object.keys(this._cache);

        // No máximo 30 páginas em memória: sai a mais antiga.
        if (keys.length >= 30) {
            var oldest = keys.sort(function (a, b) { return this._cache[a].time - this._cache[b].time; }.bind(this))[0];
            delete this._cache[oldest];
        }

        this._cache[this._cacheKey(params)] = { time: Date.now(), response: response };
    };

    // Esquece as páginas guardadas (depois de excluir, editar...).
    VitrineInstance.prototype.clearCache = function () {
        this._cache = {};
    };

    // Busca a próxima página em segundo plano: o clique em "próxima" é instantâneo.
    VitrineInstance.prototype._prefetchNext = function () {
        var self = this;
        var current = this.meta.pagina_atual || this.state.page;

        if (!this.prefetchEnabled || !(this.cacheSeconds > 0) || current >= (this.meta.total_paginas || 0)) {
            return;
        }

        var params = this.params();

        params[config.params.page] = current + 1;

        if (this._cacheGet(params)) {
            return;
        }

        this._prefetchController = typeof window.AbortController !== 'undefined' ? new window.AbortController() : null;

        // vigiaLog: false: falha no pré-carregamento não é erro de ninguém (o clique busca de novo).
        var options = { vigiaLog: false };

        if (this._prefetchController) {
            options.signal = this._prefetchController.signal;
        }

        request('get', this.url, params, options).then(function (response) {
            if (!responseProblem(response, self.url)) {
                self._cacheSet(params, response);
            }
        }, function () {
            // Falha no pré-carregamento não importa: o clique busca de novo.
        });
    };

    // Recarrega do servidor (ignora o cache). Nos modos "carregar mais", volta ao início.
    VitrineInstance.prototype.reload = function () {
        if (this._isAppendMode()) {
            this.state.page = 1;
        }

        return this.load({ force: true });
    };

    // Modos "carregar mais" e rolagem infinita: busca a próxima página e soma.
    VitrineInstance.prototype.loadMore = function () {
        var current = this.meta.pagina_atual || this.state.page;

        if (this.loading || current >= (this.meta.total_paginas || 0)) {
            return Promise.resolve(null);
        }

        this.state.page = current + 1;

        return this.load({ append: true, previousPage: current });
    };

    VitrineInstance.prototype._isAppendMode = function () {
        var style = this._paginationStyle();

        return style === 'more' || style === 'infinite';
    };

    VitrineInstance.prototype.page = function (page) {
        this.state.page = Math.max(1, parseInt(page, 10) || 1);

        return this.load();
    };

    // Ordena por um campo; sem direção, alterna (ASC -> DESC) no mesmo campo.
    VitrineInstance.prototype.sort = function (field, direction) {
        if (!direction) {
            direction = this.state.sort === field && this.state.direction === 'ASC' ? 'DESC' : 'ASC';
        }

        this.state.sort = field;
        this.state.direction = String(direction).toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
        this.state.page = 1;
        this._renderSortHeaders();
        this._savePreferences();

        return this.load();
    };

    VitrineInstance.prototype.limit = function (limit) {
        this.state.limit = Math.max(1, parseInt(limit, 10) || config.limit);
        this.state.page = 1;
        this._savePreferences();

        return this.load();
    };

    // Junta filtros ({ status: 'pago' }); null/'' remove. Volta para a página 1.
    VitrineInstance.prototype.filter = function (filters) {
        Object.keys(filters || {}).forEach(function (key) {
            var value = filters[key];

            if (value === null || value === undefined || value === '') {
                delete this.state.filters[key];
            } else {
                this.state.filters[key] = value;
            }
        }, this);

        this.state.page = 1;
        this.clearSelection();

        return this.load();
    };

    // Volta aos filtros, ordem e tamanho iniciais.
    VitrineInstance.prototype.reset = function () {
        this.state = JSON.parse(JSON.stringify(this._defaults));

        if (this.parts.filters && typeof this.parts.filters.reset === 'function') {
            this.parts.filters.reset();
        }

        this._writeFiltersToForm();
        this._renderSortHeaders();
        this.clearSelection();

        return this.load();
    };

    VitrineInstance.prototype.selected = function () {
        var self = this;

        return Object.keys(this.selection).map(function (key) {
            return self.selection[key];
        });
    };

    VitrineInstance.prototype.selectedIds = function () {
        var self = this;

        return this.selected().map(function (item) {
            return getPath(item, self.idField);
        });
    };

    VitrineInstance.prototype.clearSelection = function () {
        this.selection = {};
        this._renderSelection();
    };

    /*
     * Executa uma ação no servidor (excluir, mudar status). item: um item
     * (ação de linha) ou null (lote: manda os ids selecionados em ids[]).
     */
    VitrineInstance.prototype.action = function (options, item) {
        var self = this;
        var element = options.element || null;
        var ids = item ? [getPath(item, this.idField)] : this.selectedIds();
        var url = item ? fillUrl(options.url, item) : options.url;
        var method = str(options.method || 'post').toLowerCase();
        var confirmText = item ? fillText(options.confirm, item) : str(options.confirm).split(':count').join(String(ids.length));

        if (!url) {
            return Promise.reject(new Error('Vitrine.js: ação sem data-url.'));
        }

        if (!item && !ids.length) {
            return Promise.resolve(null);
        }

        if (confirmText && !window.confirm(confirmText)) {
            return Promise.resolve(null);
        }

        // A mesma ação nos mesmos itens já está rodando: clique repetido não manda de novo.
        var key = method + ' ' + url + ' ' + ids.join(',');

        this._running = this._running || {};

        if (this._running[key]) {
            return Promise.resolve(null);
        }

        var detail = { name: options.name, item: item, ids: ids };

        if (this._trigger('action', detail, true) === false) {
            return Promise.resolve(null);
        }

        var body = extend({}, options.data || {});

        if (!item) {
            body.ids = ids;
        }

        this._running[key] = true;
        this._setBusy(element, true);

        var finish = function () {
            delete self._running[key];
            self._setBusy(element, false);
        };

        // PUT/PATCH/DELETE vão em JSON: o PHP só lê corpo de formulário em POST
        // (no controller, leia com InputHelper::request() ou json()).
        var sent = request(method, url, body, method === 'get' || method === 'post' ? {} : { json: true });

        return sent.then(function (response) {
            var problem = responseProblem(response, url);

            if (problem) {
                reportProblem(problem, method.toUpperCase() + ' ' + url);

                throw problem;
            }

            finish();
            self._notify(response.message, 'success');
            self.clearCache();
            self._trigger('actionDone', extend({ response: response }, detail));

            if (!item) {
                self.clearSelection();
            }

            if (options.reload !== false) {
                return self.reload().then(function () {
                    return response;
                });
            }

            return response;
        }).catch(function (error) {
            finish();
            error = toError(error);

            // Erros de campo (422) dizem o que corrigir; cancelamento não mostra nada.
            if (!error.isCancel) {
                self._notify(errorMessages(error), 'error');
            }

            self._trigger('actionError', extend({ error: error }, detail));

            return null;
        });
    };

    // Botão da ação desabilitado enquanto ela roda.
    VitrineInstance.prototype._setBusy = function (element, busy) {
        if (!element) {
            return;
        }

        if (busy) {
            element.__vitrineDisabled = element.disabled;
            element.setAttribute('aria-busy', 'true');

            if ('disabled' in element) {
                element.disabled = true;
            }
        } else {
            element.removeAttribute('aria-busy');

            if ('disabled' in element) {
                element.disabled = !!element.__vitrineDisabled;
            }
        }
    };

    VitrineInstance.prototype.destroy = function () {
        if (this._controller) {
            this._controller.abort();
        }

        this.el.removeEventListener('click', this._onClick);
        this.el.removeEventListener('input', this._onInput);
        this.el.removeEventListener('change', this._onChange);
        this.el.removeEventListener('submit', this._onSubmit);
        window.removeEventListener('popstate', this._onPopState);
        window.clearInterval(this._refreshTimer);

        if (this._observer) {
            this._observer.disconnect();
        }

        if (this._prefetchController) {
            this._prefetchController.abort();
        }

        delete this.el.__vitrine;
    };

    // ------------------------------------------------------------------
    // Eventos do DOM
    // ------------------------------------------------------------------

    VitrineInstance.prototype._bind = function () {
        var self = this;

        this._onClick = function (event) {
            var target = event.target;
            var link = target.closest('[data-vitrine-page]');

            if (link && self.el.contains(link)) {
                event.preventDefault();

                if (!link.closest('.' + config.classes.disabled.split(' ')[0])) {
                    self.page(link.getAttribute('data-vitrine-page'));
                }

                return;
            }

            var header = target.closest('[data-sort]');

            if (header && self.el.contains(header) && !target.closest('input, select, textarea')) {
                event.preventDefault();
                self.sort(header.getAttribute('data-sort'));

                return;
            }

            var actionEl = target.closest('[data-action], [data-batch-action]');

            if (actionEl && self.el.contains(actionEl)) {
                event.preventDefault();

                var isBatch = actionEl.hasAttribute('data-batch-action');
                var row = actionEl.closest('[data-vitrine-index]');
                var item = !isBatch && row ? self.items[parseInt(row.getAttribute('data-vitrine-index'), 10)] : null;
                var name = actionEl.getAttribute(isBatch ? 'data-batch-action' : 'data-action');
                var handler = self.options.actions && self.options.actions[name];

                if (actionEl.getAttribute('aria-busy') === 'true') {
                    return;
                }

                if (typeof handler === 'function') {
                    try {
                        handler.call(self, isBatch ? self.selected() : item, self, actionEl);
                    } catch (e) {
                        logError('Erro na ação "' + name + '":', e);
                        self._notify(config.messages.client, 'error');
                    }

                    return;
                }

                self.action({
                    name: name,
                    url: actionEl.getAttribute('data-url'),
                    method: actionEl.getAttribute('data-method'),
                    confirm: actionEl.getAttribute('data-confirm'),
                    reload: actionEl.getAttribute('data-reload') !== 'false',
                    element: actionEl
                }, isBatch ? null : item).then(null, function (e) {
                    logError(e && e.message ? e.message : e);
                });

                return;
            }

            var exportLink = target.closest('[data-vitrine-export]');

            if (exportLink && self.el.contains(exportLink)) {
                event.preventDefault();
                self.exportUrl(exportLink.getAttribute('href') || exportLink.getAttribute('data-vitrine-export'), exportLink.getAttribute('target'));

                return;
            }

            if (target.closest('[data-vitrine-more]')) {
                event.preventDefault();
                self.loadMore();

                return;
            }

            if (target.closest('[data-vitrine-retry]')) {
                event.preventDefault();
                self.retry();

                return;
            }

            if (target.closest('[data-vitrine-reset]')) {
                event.preventDefault();
                self.reset();
            }
        };

        this._onInput = function (event) {
            var field = event.target;

            if (!self.parts.filters || !self.parts.filters.contains(field) || !field.name) {
                return;
            }

            var type = str(field.type).toLowerCase();

            // Texto: espera a pessoa parar de digitar. O resto vai no change.
            if (type === 'text' || type === 'search' || field.tagName === 'TEXTAREA' || type === 'email' || type === 'tel' || type === '') {
                window.clearTimeout(self._timer);
                self._timer = window.setTimeout(function () {
                    self._applyFormFilters();
                }, field.hasAttribute('data-debounce') ? parseInt(field.getAttribute('data-debounce'), 10) : config.debounce);
            }
        };

        this._onChange = function (event) {
            var field = event.target;

            if (field.hasAttribute('data-select-all')) {
                self._toggleAll(field.checked);

                return;
            }

            if (field.hasAttribute('data-select')) {
                var row = field.closest('[data-vitrine-index]');
                var item = row ? self.items[parseInt(row.getAttribute('data-vitrine-index'), 10)] : null;

                if (item) {
                    var id = String(getPath(item, self.idField));

                    if (field.checked) {
                        self.selection[id] = item;
                    } else {
                        delete self.selection[id];
                    }

                    self._renderSelection();
                }

                return;
            }

            if (self.parts.limitSelect && field === self.parts.limitSelect) {
                self.limit(field.value);

                return;
            }

            if (self.parts.filters && self.parts.filters.contains(field) && field.name) {
                window.clearTimeout(self._timer);
                self._applyFormFilters();
            }
        };

        // Enter no campo de busca: aplica já (sem recarregar a página).
        this._onSubmit = function (event) {
            if (event.target.classList && event.target.classList.contains('vitrine-jp-goto')) {
                event.preventDefault();

                var input = event.target.querySelector('input');
                var total = self.meta.total_paginas || 1;
                var page = Math.max(1, Math.min(total, parseInt(input.value, 10) || 1));

                input.value = '';
                self.page(page);

                return;
            }

            if (self.parts.filters && event.target === self.parts.filters) {
                event.preventDefault();
                window.clearTimeout(self._timer);
                self._applyFormFilters();
            }
        };

        // Voltar/avançar do navegador: restaura o estado da URL sem gravar no histórico.
        this._onPopState = function () {
            self._readUrl();
            self._writeFiltersToForm();
            self._renderSortHeaders();
            self._restoring = true;
            self.load({ fromHistory: true });
        };

        this.el.addEventListener('click', this._onClick);
        this.el.addEventListener('input', this._onInput);
        this.el.addEventListener('change', this._onChange);
        this.el.addEventListener('submit', this._onSubmit);

        if (this.useHistory) {
            window.addEventListener('popstate', this._onPopState);
        }
    };

    // Lê o formulário de filtros (mesmas regras de nomes do Vigia: x[] vira lista).
    VitrineInstance.prototype._formFilters = function () {
        var filters = {};
        var form = this.parts.filters;

        if (!form) {
            return filters;
        }

        var fields = form.elements ? Array.from(form.elements) : Array.from(form.querySelectorAll('input, select, textarea'));

        fields.forEach(function (field) {
            var type = str(field.type).toLowerCase();

            if (!field.name || field.disabled || ['button', 'submit', 'reset', 'file'].indexOf(type) !== -1) {
                return;
            }

            var name = field.name.replace(/\[\]$/, '');
            var isList = /\[\]$/.test(field.name) || (field.tagName === 'SELECT' && field.multiple);

            if (isList && !own(filters, name)) {
                filters[name] = [];
            }

            if ((type === 'checkbox' || type === 'radio') && !field.checked) {
                return;
            }

            var value = field.tagName === 'SELECT' && field.multiple
                ? Array.from(field.options).filter(function (o) { return o.selected; }).map(function (o) { return o.value; })
                : (field.__vigiaMask && field.hasAttribute('data-unmask') && window.Vigia ? window.Vigia.mask.unmask(field.value, field.__vigiaMask) : field.value);

            if (isList) {
                filters[name] = filters[name].concat(value);
            } else {
                filters[name] = value;
            }
        });

        return filters;
    };

    VitrineInstance.prototype._applyFormFilters = function () {
        var formFilters = this._formFilters();
        var changes = {};

        Object.keys(formFilters).forEach(function (key) {
            changes[key] = formFilters[key];
        });

        // Campos esvaziados saem do estado.
        Object.keys(this.state.filters).forEach(function (key) {
            if (!own(formFilters, key) && this._formHasField(key)) {
                changes[key] = null;
            }
        }, this);

        if (JSON.stringify(this._cleanFilters(extend({}, this.state.filters, changes))) === JSON.stringify(this._cleanFilters(this.state.filters))) {
            return;
        }

        this.filter(changes);
    };

    VitrineInstance.prototype._formHasField = function (key) {
        var name = cssEscape(key);

        return !!(this.parts.filters && this.parts.filters.querySelector('[name="' + name + '"], [name="' + name + '[]"]'));
    };

    VitrineInstance.prototype._cleanFilters = function (filters) {
        var clean = {};

        Object.keys(filters).sort().forEach(function (key) {
            var value = filters[key];

            if (value !== null && value !== undefined && value !== '' && !(Array.isArray(value) && !value.length)) {
                clean[key] = value;
            }
        });

        return clean;
    };

    VitrineInstance.prototype._writeFiltersToForm = function () {
        var form = this.parts.filters;
        var filters = this.state.filters;

        if (!form) {
            return;
        }

        Array.from(form.querySelectorAll('input, select, textarea')).forEach(function (field) {
            if (!field.name) {
                return;
            }

            var name = field.name.replace(/\[\]$/, '');
            var type = str(field.type).toLowerCase();

            if (!own(filters, name)) {
                return;
            }

            var value = filters[name];
            var values = Array.isArray(value) ? value.map(String) : [str(value)];

            if (type === 'checkbox' || type === 'radio') {
                field.checked = values.indexOf(field.value) !== -1;
            } else if (field.tagName === 'SELECT' && field.multiple) {
                Array.from(field.options).forEach(function (o) {
                    o.selected = values.indexOf(o.value) !== -1;
                });
            } else {
                field.value = values[0];

                if (field.__vigiaMask && window.Vigia) {
                    field.value = window.Vigia.mask.format(field.value, field.__vigiaMask);
                }
            }
        });
    };

    // ------------------------------------------------------------------
    // URL (F5 e "voltar")
    // ------------------------------------------------------------------

    VitrineInstance.prototype._key = function (name) {
        return this.prefix ? this.prefix + '_' + name : name;
    };

    VitrineInstance.prototype._readUrl = function () {
        if (!this.useHistory || !window.URLSearchParams) {
            return;
        }

        var query = new window.URLSearchParams(window.location.search);
        var p = config.params;
        var self = this;
        var page = parseInt(query.get(this._key(p.page)), 10);
        var limit = parseInt(query.get(this._key(p.limit)), 10);

        this.state = JSON.parse(JSON.stringify(this._defaults || this.state));
        this._urlHas = { limit: limit > 0, sort: !!query.get(this._key(p.sort)) };

        // Nos modos "carregar mais", sempre começa da página 1.
        if (page > 0 && !this._isAppendMode()) {
            this.state.page = page;
        }

        if (limit > 0) {
            this.state.limit = limit;
        }

        if (query.get(this._key(p.sort))) {
            this.state.sort = query.get(this._key(p.sort));
            this.state.direction = str(query.get(this._key(p.direction))).toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
        }

        var reserved = [p.page, p.limit, p.sort, p.direction].map(function (name) {
            return self._key(name);
        });
        var filterPrefix = this._key('f_');

        query.forEach(function (value, key) {
            if (reserved.indexOf(key) !== -1 || key.indexOf(filterPrefix) !== 0) {
                return;
            }

            var name = key.slice(filterPrefix.length).replace(/\[\]$/, '');

            if (/\[\]$/.test(key)) {
                self.state.filters[name] = (Array.isArray(self.state.filters[name]) ? self.state.filters[name] : []).concat(value);
            } else {
                self.state.filters[name] = value;
            }
        });
    };

    // Só os valores diferentes do padrão vão para a URL; o resto da query (option, view...) é mantido.
    VitrineInstance.prototype._writeUrl = function () {
        if (!this.useHistory || !window.history || !window.history.replaceState || !window.URLSearchParams) {
            return;
        }

        var query = new window.URLSearchParams(window.location.search);
        var p = config.params;
        var self = this;
        var filterPrefix = this._key('f_');

        Array.from(query.keys()).forEach(function (key) {
            if (key.indexOf(filterPrefix) === 0 || [p.page, p.limit, p.sort, p.direction].map(function (n) { return self._key(n); }).indexOf(key) !== -1) {
                query.delete(key);
            }
        });

        if (this.state.page > 1 && !this._isAppendMode()) {
            query.set(this._key(p.page), this.state.page);
        }

        if (this.state.limit !== this._defaults.limit) {
            query.set(this._key(p.limit), this.state.limit);
        }

        if (this.state.sort && (this.state.sort !== this._defaults.sort || this.state.direction !== this._defaults.direction)) {
            query.set(this._key(p.sort), this.state.sort);
            query.set(this._key(p.direction), this.state.direction);
        }

        var clean = this._cleanFilters(this.state.filters);

        Object.keys(clean).forEach(function (key) {
            if (Array.isArray(clean[key])) {
                clean[key].forEach(function (v) {
                    query.append(filterPrefix + key + '[]', v);
                });
            } else {
                query.set(filterPrefix + key, clean[key]);
            }
        });

        var search = query.toString();
        var url = window.location.pathname + (search ? '?' + search : '') + window.location.hash;

        // Compara o conjunto de parâmetros, não o texto: com várias vitrines, cada uma
        // reescreve os seus no fim da URL, e só a ordem mudar não é uma navegação nova.
        if (canonicalQuery(search) !== canonicalQuery(window.location.search.replace(/^\?/, ''))) {
            window.history.pushState(null, '', url);
        }
    };

    // ------------------------------------------------------------------
    // Renderização
    // ------------------------------------------------------------------

    VitrineInstance.prototype._setLoading = function (loading) {
        this.loading = loading;

        if (loading) {
            addClasses(this.el, config.classes.loading);
            this.el.setAttribute('aria-busy', 'true');
        } else {
            removeClasses(this.el, config.classes.loading);
            this.el.removeAttribute('aria-busy');
        }

        if (this.parts.loadingBox) {
            this.parts.loadingBox.hidden = !loading;
        }

        this._trigger('state', { loading: loading });
    };

    // appendFrom: índice do primeiro item novo (modo "carregar mais"); null redesenha tudo.
    VitrineInstance.prototype._render = function (appendFrom) {
        var self = this;
        var container = this.parts.items;
        var fragment = document.createDocumentFragment();
        var from = typeof appendFrom === 'number' ? appendFrom : 0;

        this.items.slice(from).forEach(function (item, offset) {
            var node = self._renderItem(item, from + offset);

            if (node) {
                fragment.appendChild(node);
            }
        });

        if (typeof appendFrom !== 'number') {
            container.textContent = '';
        }

        this._removeSkeleton();
        container.appendChild(fragment);

        if (this.parts.error) {
            this.parts.error.hidden = true;
        }

        if (this.parts.empty) {
            this.parts.empty.hidden = this.items.length > 0;
        }

        this._renderPagination();
        this._renderSummary();
        this._renderSelection();
    };

    /*
     * Preenche o <template data-vitrine-template> com o item:
     *   data-field="cliente.nome"            texto (sempre escapado)
     *   data-format="money|date|datetime..." formato do texto
     *   data-href / data-src / data-title / data-value  com {campo}
     *   data-attr-NOME="... {campo} ..."     qualquer atributo
     *   data-if="campo" / data-unless="campo" mostra/esconde
     *   data-class-NOME="campo"              classe se o campo for verdadeiro
     * Ou options.renderItem(item, index) devolvendo um elemento.
     */
    VitrineInstance.prototype._renderItem = function (item, index) {
        var node;

        if (typeof this.options.renderItem === 'function') {
            node = this.options.renderItem.call(this, item, index);
        } else if (this.parts.template) {
            var clone = this.parts.template.content.cloneNode(true);
            node = clone.firstElementChild;

            if (!node) {
                return null;
            }

            fillNode(node, item);
        } else {
            throw new Error('Vitrine.js: defina <template data-vitrine-template> ou a opção renderItem.');
        }

        node.setAttribute('data-vitrine-index', String(index));

        var id = String(getPath(item, this.idField));
        var checkbox = node.querySelector('[data-select]');

        if (checkbox) {
            checkbox.value = id;
            checkbox.checked = own(this.selection, id);
            checkbox.setAttribute('aria-label', checkbox.getAttribute('aria-label') || 'Selecionar ' + id);
        }

        if (typeof this.options.onItem === 'function') {
            this.options.onItem.call(this, item, node, index);
        }

        return node;
    };

    function fillNode(root, item) {
        var all = [root].concat(Array.from(root.querySelectorAll('*')));

        all.forEach(function (el) {
            if (el.hasAttribute('data-if')) {
                if (!truthy(getPath(item, el.getAttribute('data-if')))) {
                    el.parentNode ? el.parentNode.removeChild(el) : (el.hidden = true);
                    return;
                }
            }

            if (el.hasAttribute('data-unless')) {
                if (truthy(getPath(item, el.getAttribute('data-unless')))) {
                    el.parentNode ? el.parentNode.removeChild(el) : (el.hidden = true);
                    return;
                }
            }

            if (el.hasAttribute('data-field')) {
                el.textContent = format(getPath(item, el.getAttribute('data-field')), el.getAttribute('data-format'), item);
            }

            ['href', 'src', 'title', 'value'].forEach(function (attr) {
                if (el.hasAttribute('data-' + attr) && !(attr === 'value' && el.hasAttribute('data-select'))) {
                    var raw = el.getAttribute('data-' + attr);
                    var value = attr === 'href' || attr === 'src' ? safeUrl(fillUrl(raw, item)) : fillText(raw, item);

                    el.setAttribute(attr, value);
                }
            });

            Array.from(el.attributes).forEach(function (attribute) {
                if (attribute.name.indexOf('data-attr-') === 0) {
                    var name = attribute.name.slice(10);

                    // Nunca cria manipuladores de evento nem documentos (srcdoc) a partir de dados.
                    if (/^on/i.test(name) || name === 'srcdoc') {
                        return;
                    }

                    el.setAttribute(name, URL_ATTRIBUTES.indexOf(name) !== -1 ? safeUrl(fillUrl(attribute.value, item)) : fillText(attribute.value, item));
                } else if (attribute.name.indexOf('data-class-') === 0) {
                    if (truthy(getPath(item, attribute.value))) {
                        el.classList.add(attribute.name.slice(11));
                    }
                }
            });
        });
    }

    function truthy(value) {
        return !(value === null || value === undefined || value === false || value === 0 || value === '0' || value === '' || (Array.isArray(value) && !value.length));
    }

    /*
     * Bloqueia javascript:, data: e afins em links montados com dados. O
     * navegador ignora tab, quebra de linha e caracteres de controle na URL
     * ("java\tscript:" roda como javascript:): eles saem antes de conferir.
     */
    function safeUrl(url) {
        var text = str(url);
        var probe = text.replace(/[\u0000-\u0020\u007f-\u009f]+/g, '').toLowerCase();

        return /^(javascript|data|vbscript):/.test(probe) ? '#' : text;
    }

    // Atributos que o navegador trata como URL (data-attr-* passa pelo safeUrl neles).
    var URL_ATTRIBUTES = ['href', 'src', 'action', 'formaction', 'xlink:href', 'poster', 'background', 'cite', 'data', 'codebase', 'ping'];

    VitrineInstance.prototype._paginationStyle = function () {
        var nav = this.parts.pagination;
        var attribute = nav ? nav.getAttribute('data-vitrine-pagination') : '';

        return this.options.pagination || attribute || config.paginationStyle;
    };

    VitrineInstance.prototype._renderPagination = function () {
        var nav = this.parts.pagination;

        if (!nav) {
            return;
        }

        if (this._paginationStyle() === 'jpaginate') {
            this._renderJPaginate();

            return;
        }

        if (this._isAppendMode()) {
            this._renderLoadMore();

            return;
        }

        var current = this.meta.pagina_atual || this.state.page;
        var total = this.meta.total_paginas || 0;
        var classes = config.classes;

        nav.textContent = '';

        if (total <= 1) {
            nav.hidden = true;
            return;
        }

        nav.hidden = false;

        if (!nav.getAttribute('aria-label')) {
            nav.setAttribute('aria-label', 'Paginação');
        }

        var list = document.createElement('ul');
        addClasses(list, classes.pagination);

        var add = function (label, page, options) {
            options = options || {};

            var li = document.createElement('li');
            addClasses(li, classes.pageItem);

            var link = document.createElement(options.disabled || options.gap ? 'span' : 'a');
            addClasses(link, classes.pageLink);
            link.textContent = label;

            if (options.ariaLabel) {
                link.setAttribute('aria-label', options.ariaLabel);
            }

            if (options.active) {
                addClasses(li, classes.active);
                link.setAttribute('aria-current', 'page');
            }

            if (options.disabled || options.gap) {
                addClasses(li, classes.disabled);
            } else {
                link.href = '#';
                link.setAttribute('data-vitrine-page', String(page));
            }

            li.appendChild(link);
            list.appendChild(li);
        };

        add('«', 1, { disabled: current <= 1, ariaLabel: config.messages.first });
        add('‹', current - 1, { disabled: current <= 1, ariaLabel: config.messages.previous });

        var around = config.pagesAround;
        var start = Math.max(1, current - around);
        var end = Math.min(total, current + around);

        if (start > 1) {
            add('1', 1);

            if (start > 2) {
                add('…', 0, { gap: true });
            }
        }

        for (var page = start; page <= end; page++) {
            add(String(page), page, { active: page === current });
        }

        if (end < total) {
            if (end < total - 1) {
                add('…', 0, { gap: true });
            }

            add(String(total), total);
        }

        add('›', current + 1, { disabled: current >= total, ariaLabel: config.messages.next });
        add('»', total, { disabled: current >= total, ariaLabel: config.messages.last });

        nav.appendChild(list);
    };

    /*
     * Estilo jQuery Paginate: [Primeira] [‹] 4 5 [6] 7 8 [›] [Última].
     * As setas só deslizam a faixa (sem requisição; segurar desliza
     * contínuo); clicar num número busca aquela página no servidor.
     * Depois de cada carga, a faixa centraliza a página atual.
     */
    VitrineInstance.prototype._renderJPaginate = function () {
        var self = this;
        var nav = this.parts.pagination;
        var current = this.meta.pagina_atual || this.state.page;
        var total = this.meta.total_paginas || 0;
        var display = this._jpDisplay();

        nav.textContent = '';

        if (total <= 1) {
            nav.hidden = true;
            return;
        }

        nav.hidden = false;

        if (!nav.getAttribute('aria-label')) {
            nav.setAttribute('aria-label', 'Paginação');
        }

        // Centraliza a página atual na faixa.
        this._jpStart = Math.max(1, Math.min(current - Math.floor(display / 2), total - display + 1));

        var box = document.createElement('div');
        box.className = 'vitrine-jp';

        var edge = function (label, page, disabled, cls) {
            var button = document.createElement('button');

            button.type = 'button';
            button.className = 'vitrine-jp-edge ' + cls;
            button.textContent = label;
            button.disabled = disabled;

            if (!disabled) {
                button.setAttribute('data-vitrine-page', String(page));
            }

            return button;
        };

        var arrow = function (direction) {
            var button = document.createElement('button');

            button.type = 'button';
            button.className = 'vitrine-jp-arrow ' + (direction < 0 ? 'vitrine-jp-arrow-prev' : 'vitrine-jp-arrow-next');
            button.textContent = direction < 0 ? '‹' : '›';
            button.setAttribute('aria-label', direction < 0 ? config.messages.slidePrevious : config.messages.slideNext);
            self._bindJpArrow(button, direction);

            return button;
        };

        this._jpPrev = arrow(-1);
        this._jpNext = arrow(1);
        this._jpList = document.createElement('ol');
        this._jpList.className = 'vitrine-jp-pages';

        var strip = document.createElement('div');
        strip.className = 'vitrine-jp-strip';
        strip.appendChild(this._jpList);

        box.appendChild(edge(config.messages.first, 1, current <= 1, 'vitrine-jp-first'));
        box.appendChild(this._jpPrev);
        box.appendChild(strip);
        box.appendChild(this._jpNext);
        box.appendChild(edge(config.messages.last, total, current >= total, 'vitrine-jp-last'));

        var status = document.createElement('span');
        status.className = 'vitrine-jp-status';
        status.setAttribute('aria-live', 'polite');
        status.textContent = message('pageOf', { page: current.toLocaleString('pt-BR'), total: total.toLocaleString('pt-BR') });
        box.appendChild(status);

        if (config.jpaginate.goto && total > this._jpDisplay()) {
            var goto = document.createElement('form');
            var label = document.createElement('label');
            var input = document.createElement('input');
            var go = document.createElement('button');

            goto.className = 'vitrine-jp-goto';
            label.className = 'vitrine-jp-goto-label';
            label.textContent = config.messages.goTo + ' ';
            input.type = 'number';
            input.min = '1';
            input.max = String(total);
            input.inputMode = 'numeric';
            input.placeholder = String(current);
            label.appendChild(input);
            go.type = 'submit';
            go.textContent = config.messages.go;
            goto.appendChild(label);
            goto.appendChild(go);
            box.appendChild(goto);
        }

        nav.appendChild(box);
        this._renderJpPages();
    };

    VitrineInstance.prototype._jpDisplay = function () {
        var nav = this.parts.pagination;
        var fromAttribute = nav ? parseInt(nav.getAttribute('data-vitrine-display'), 10) : NaN;
        var display = this.options.display || (fromAttribute > 0 ? fromAttribute : config.jpaginate.display);

        return Math.max(3, parseInt(display, 10) || 7);
    };

    // Redesenha só os números (deslizar não refaz a navegação inteira nem busca nada).
    VitrineInstance.prototype._renderJpPages = function () {
        var list = this._jpList;
        var current = this.meta.pagina_atual || this.state.page;
        var total = this.meta.total_paginas || 0;
        var display = Math.min(this._jpDisplay(), total);
        var start = this._jpStart;

        list.textContent = '';

        for (var page = start; page < start + display; page++) {
            var li = document.createElement('li');
            var button = document.createElement('button');

            button.type = 'button';
            button.className = 'vitrine-jp-page';
            button.textContent = page.toLocaleString('pt-BR');

            if (page === current) {
                li.className = 'vitrine-jp-current';
                button.setAttribute('aria-current', 'page');
                button.disabled = true;
            } else {
                button.setAttribute('data-vitrine-page', String(page));
                button.setAttribute('aria-label', message('pageOf', { page: page, total: total }));
            }

            li.appendChild(button);
            list.appendChild(li);
        }

        this._jpPrev.disabled = start <= 1;
        this._jpNext.disabled = start + display - 1 >= total;
    };

    VitrineInstance.prototype._jpShift = function (direction) {
        var total = this.meta.total_paginas || 0;
        var display = Math.min(this._jpDisplay(), total);
        var next = Math.max(1, Math.min(this._jpStart + direction, total - display + 1));

        if (next === this._jpStart) {
            return false;
        }

        this._jpStart = next;
        this._renderJpPages();

        return true;
    };

    // Clique desliza 1 página; segurar (mouse, toque ou Enter/Espaço) desliza contínuo.
    VitrineInstance.prototype._bindJpArrow = function (button, direction) {
        var self = this;
        var delay = null;
        var repeat = null;
        var held = false;

        var stop = function () {
            window.clearTimeout(delay);
            window.clearInterval(repeat);
            delay = repeat = null;
        };

        var start = function (event) {
            if (button.disabled || (event.button !== undefined && event.button !== 0)) {
                return;
            }

            held = false;
            stop();
            delay = window.setTimeout(function () {
                held = true;
                repeat = window.setInterval(function () {
                    if (!self._jpShift(direction)) {
                        stop();
                    }
                }, config.jpaginate.holdSpeed);
            }, config.jpaginate.holdDelay);
        };

        button.addEventListener('pointerdown', start);
        ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(function (name) {
            button.addEventListener(name, stop);
        });

        button.addEventListener('click', function () {
            // Depois de segurar, o click final não desliza mais uma.
            if (!held) {
                self._jpShift(direction);
            }

            held = false;
        });
    };

    /*
     * "Carregar mais" (botão) e rolagem infinita (carrega ao chegar perto
     * do fim). Cada página é uma requisição; os itens se somam na tela.
     */
    VitrineInstance.prototype._renderLoadMore = function () {
        var self = this;
        var nav = this.parts.pagination;
        var total = this.meta.total || 0;
        var remaining = Math.max(0, total - this.items.length);
        var hasMore = (this.meta.pagina_atual || 1) < (this.meta.total_paginas || 0);

        nav.textContent = '';
        nav.hidden = total === 0;

        if (this._observer) {
            this._observer.disconnect();
            this._observer = null;
        }

        if (!hasMore) {
            var done = document.createElement('p');

            done.className = 'vitrine-more-done';
            done.textContent = message('allLoaded', { total: total.toLocaleString('pt-BR') });
            nav.appendChild(done);

            return;
        }

        var button = document.createElement('button');

        button.type = 'button';
        button.className = 'vitrine-more';
        button.setAttribute('data-vitrine-more', '');
        button.textContent = message('loadMore', { remaining: remaining.toLocaleString('pt-BR') });
        nav.appendChild(button);

        // Rolagem infinita: o botão continua lá (teclado, leitores de tela e navegadores antigos).
        if (this._paginationStyle() === 'infinite' && typeof window.IntersectionObserver !== 'undefined') {
            this._observer = new window.IntersectionObserver(function (entries) {
                if (entries.some(function (entry) { return entry.isIntersecting; })) {
                    self.loadMore();
                }
            }, { rootMargin: '300px' });

            this._observer.observe(button);
        }
    };

    // Linhas fantasma enquanto a primeira página carrega (sem "pular" o layout).
    VitrineInstance.prototype._renderSkeleton = function (append) {
        var container = this.parts.items;

        if (append || !(this.skeletonRows > 0) || !this.parts.template || container.querySelector('[data-vitrine-index]')) {
            return;
        }

        container.textContent = '';

        for (var i = 0; i < this.skeletonRows; i++) {
            var row = this.parts.template.content.cloneNode(true).firstElementChild;

            if (!row) {
                return;
            }

            fillNode(row, {});
            row.classList.add('vitrine-skeleton');
            row.setAttribute('aria-hidden', 'true');
            row.setAttribute('data-vitrine-skeleton', '');

            Array.from(row.querySelectorAll('[data-field]')).forEach(function (field) {
                field.textContent = '';
            });

            container.appendChild(row);
        }
    };

    VitrineInstance.prototype._removeSkeleton = function () {
        Array.from(this.parts.items.querySelectorAll('[data-vitrine-skeleton]')).forEach(function (row) {
            row.parentNode.removeChild(row);
        });
    };

    // Atualização automática (painéis): só com a aba visível e sem interromper a pessoa.
    VitrineInstance.prototype._startRefresh = function () {
        var self = this;

        if (!(this.refreshSeconds > 0)) {
            return;
        }

        this._refreshTimer = window.setInterval(function () {
            var hidden = document.visibilityState === 'hidden';

            if (hidden || self.loading || self._isAppendMode() || Object.keys(self.selection).length) {
                return;
            }

            self.load({ force: true, background: true });
        }, Math.max(5, this.refreshSeconds) * 1000);
    };

    /*
     * Leva os filtros e a ordem atuais para uma URL de exportação
     * (ExportHelper::download no controller, lendo com InputHelper::filters/sorting).
     */
    VitrineInstance.prototype.exportUrl = function (base, target) {
        var p = config.params;
        var params = this.params();
        var query = new window.URLSearchParams();

        Object.keys(params).forEach(function (key) {
            if (key === p.page || key === p.limit) {
                return;
            }

            var value = params[key];

            if (Array.isArray(value)) {
                value.forEach(function (v) {
                    query.append(key + '[]', v);
                });
            } else {
                query.append(key, value);
            }
        });

        var url = str(base) + (str(base).indexOf('?') === -1 ? '?' : '&') + query.toString();

        if (target === undefined) {
            return url;
        }

        if (target === '_blank') {
            window.open(url, '_blank', 'noopener');
        } else {
            window.location.href = url;
        }

        return url;
    };

    // Lembra tamanho da página e ordem (localStorage), se data-vitrine-remember="nome".
    VitrineInstance.prototype._savePreferences = function () {
        if (!this.rememberKey) {
            return;
        }

        try {
            window.localStorage.setItem('vitrine:' + this.rememberKey, JSON.stringify({
                limit: this.state.limit,
                sort: this.state.sort,
                direction: this.state.direction
            }));
        } catch (error) {
            // Navegação privada ou armazenamento cheio: segue sem lembrar.
        }
    };

    VitrineInstance.prototype._restorePreferences = function () {
        if (!this.rememberKey) {
            return;
        }

        var saved = null;

        try {
            saved = JSON.parse(window.localStorage.getItem('vitrine:' + this.rememberKey) || 'null');
        } catch (error) {
            saved = null;
        }

        if (!saved) {
            return;
        }

        var has = this._urlHas || {};

        // A URL (link compartilhado) vale mais que a preferência guardada.
        if (!has.limit && saved.limit > 0) {
            this.state.limit = parseInt(saved.limit, 10);
        }

        if (!has.sort && saved.sort) {
            this.state.sort = String(saved.sort);
            this.state.direction = saved.direction === 'DESC' ? 'DESC' : 'ASC';
        }
    };

    VitrineInstance.prototype._renderSummary = function () {
        if (!this.parts.summary) {
            return;
        }

        var total = this.meta.total || 0;

        if (!total) {
            this.parts.summary.textContent = config.messages.summaryEmpty;
            return;
        }

        var perPage = this.meta.por_pagina || this.state.limit;
        var current = this.meta.pagina_atual || this.state.page;
        var from = this._isAppendMode() ? 1 : (current - 1) * perPage + 1;

        this.parts.summary.textContent = message('summary', {
            from: from.toLocaleString('pt-BR'),
            to: Math.min(total, from + this.items.length - 1).toLocaleString('pt-BR'),
            total: total.toLocaleString('pt-BR')
        });
    };

    VitrineInstance.prototype._renderSortHeaders = function () {
        var state = this.state;
        var classes = config.classes;

        Array.from(this.el.querySelectorAll('[data-sort]')).forEach(function (header) {
            var active = header.getAttribute('data-sort') === state.sort;

            removeClasses(header, classes.sortAsc + ' ' + classes.sortDesc);

            if (active) {
                addClasses(header, state.direction === 'DESC' ? classes.sortDesc : classes.sortAsc);
            }

            if (header.tagName === 'TH') {
                header.setAttribute('aria-sort', active ? (state.direction === 'DESC' ? 'descending' : 'ascending') : 'none');
            }

            if (!header.hasAttribute('tabindex') && header.tagName !== 'BUTTON' && header.tagName !== 'A') {
                header.setAttribute('tabindex', '0');
                header.setAttribute('role', header.getAttribute('role') || 'button');
                header.addEventListener('keydown', function (event) {
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        header.click();
                    }
                });
            }
        });
    };

    VitrineInstance.prototype._toggleAll = function (checked) {
        var self = this;

        this.items.forEach(function (item) {
            var id = String(getPath(item, self.idField));

            if (checked) {
                self.selection[id] = item;
            } else {
                delete self.selection[id];
            }
        });

        this._renderSelection();
    };

    VitrineInstance.prototype._renderSelection = function () {
        var self = this;
        var count = Object.keys(this.selection).length;
        var pageIds = this.items.map(function (item) { return String(getPath(item, self.idField)); });
        var selectedOnPage = pageIds.filter(function (id) { return own(self.selection, id); }).length;

        Array.from(this.parts.items.querySelectorAll('[data-select]')).forEach(function (box) {
            box.checked = own(self.selection, box.value);

            var row = box.closest('[data-vitrine-index]');

            if (row) {
                row.classList.toggle(config.classes.selected, box.checked);
            }
        });

        if (this.parts.selectAll) {
            this.parts.selectAll.checked = pageIds.length > 0 && selectedOnPage === pageIds.length;
            this.parts.selectAll.indeterminate = selectedOnPage > 0 && selectedOnPage < pageIds.length;
        }

        if (this.parts.batch) {
            this.parts.batch.hidden = count === 0;
        }

        if (this.parts.selectedCount) {
            this.parts.selectedCount.textContent = String(count);
        }

        this._trigger('selection', { count: count, ids: this.selectedIds() });
    };

    /*
     * Erro ao carregar a lista: em [data-vitrine-error] ou, sem ele, numa
     * caixa criada logo acima da paginação, sempre com "Tentar de novo".
     */
    VitrineInstance.prototype._renderError = function (error) {
        var box = this.parts.error || this._createErrorBox();
        var target = box.querySelector('[data-vitrine-error-message]') || box;

        fillMessages(target, errorMessages(error));
        box.hidden = false;

        if (this.parts.empty) {
            this.parts.empty.hidden = true;
        }

        if (box.scrollIntoView && box.getBoundingClientRect && window.innerHeight) {
            var rect = box.getBoundingClientRect();

            if (rect.top < 0 || rect.bottom > window.innerHeight) {
                box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
        }
    };

    VitrineInstance.prototype._createErrorBox = function () {
        var box = document.createElement('div');
        var text = document.createElement('span');
        var retry = document.createElement('button');

        box.className = 'alert alert-danger vitrine-error';
        box.setAttribute('data-vitrine-error', '');
        box.setAttribute('data-vitrine-created', '');
        box.setAttribute('role', 'alert');
        text.setAttribute('data-vitrine-error-message', '');
        retry.type = 'button';
        retry.className = 'btn btn-sm btn-link vitrine-retry';
        retry.setAttribute('data-vitrine-retry', '');
        retry.textContent = config.messages.retry;
        box.appendChild(text);
        box.appendChild(document.createTextNode(' '));
        box.appendChild(retry);

        var nav = this.parts.pagination;

        if (nav && nav.parentNode) {
            nav.parentNode.insertBefore(box, nav);
        } else {
            this.el.appendChild(box);
        }

        this.parts.error = box;

        return box;
    };

    // Uma mensagem vira texto; várias, uma lista.
    function fillMessages(target, list) {
        target.textContent = '';

        if (list.length === 1) {
            target.textContent = list[0];
            return;
        }

        var ul = document.createElement('ul');

        ul.className = 'vitrine-message-list mb-0';

        list.forEach(function (text) {
            var li = document.createElement('li');

            li.textContent = text;
            ul.appendChild(li);
        });

        target.appendChild(ul);
    }

    /*
     * Mensagem geral (texto ou lista): [data-vitrine-message] da vitrine,
     * Joomla.renderMessages, ou uma caixa criada no topo da vitrine, para
     * o resultado de uma ação nunca sumir em silêncio.
     */
    VitrineInstance.prototype._notify = function (text, type) {
        var list = (Array.isArray(text) ? text : [text]).map(str).filter(function (item) {
            return item.trim() !== '';
        });

        if (!list.length) {
            return;
        }

        var box = this.el.querySelector('[data-vitrine-message]');

        if (!box && window.Joomla && typeof window.Joomla.renderMessages === 'function') {
            var payload = {};

            payload[type === 'error' ? 'error' : 'message'] = list;

            try {
                window.Joomla.renderMessages(payload);

                return;
            } catch (e) {
                logError('Joomla.renderMessages falhou; a mensagem vai na caixa da Vitrine.', e);
            }
        }

        if (!box) {
            box = document.createElement('div');
            box.setAttribute('data-vitrine-message', '');
            box.setAttribute('data-vitrine-created', '');
            box.className = 'vitrine-message';
            this.el.insertBefore(box, this.el.firstChild);
        }

        fillMessages(box, list);
        box.hidden = false;
        box.className = box.className.split(/\s+/).filter(function (name) {
            return name !== 'alert' && name.indexOf('alert-') !== 0;
        }).join(' ');
        addClasses(box, 'alert ' + (type === 'error' ? 'alert-danger' : 'alert-success'));
        box.setAttribute('role', type === 'error' ? 'alert' : 'status');
    };

    // ------------------------------------------------------------------
    // API pública
    // ------------------------------------------------------------------

    function vitrineFor(el, options) {
        if (typeof el === 'string') {
            el = document.querySelector(el);
        }

        if (!el) {
            throw new Error('Vitrine.js: elemento não encontrado.');
        }

        if (!el.__vitrine) {
            el.__vitrine = new VitrineInstance(el, options);
        } else if (options) {
            extend(el.__vitrine.options, options);
        }

        return el.__vitrine;
    }

    function init(root) {
        root = root || document;

        var found = root.querySelectorAll ? Array.from(root.querySelectorAll('[data-vitrine]')) : [];

        if (root.matches && root.matches('[data-vitrine]')) {
            found.unshift(root);
        }

        // Uma vitrine mal montada não impede as outras da página de iniciar.
        found.forEach(function (el) {
            if (!el.__vitrine) {
                try {
                    vitrineFor(el);
                } catch (e) {
                    logError('Não foi possível iniciar a vitrine', el, e);
                }
            }
        });
    }

    var Vitrine = {
        version: VERSION,
        config: function (options) {
            if (options) {
                deepExtend(config, options);
            }

            return config;
        },
        init: init,
        create: vitrineFor,
        of: vitrineFor,
        formats: {
            add: function (name, fn) {
                FORMATS[name] = fn;
            },
            format: format
        },
        utils: { fillUrl: fillUrl, fillText: fillText, getPath: getPath, parseDate: parseDate }
    };

    if (document) {
        var start = function () {
            if (config.autoInit) {
                init(document);
            }
        };

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', start);
        } else {
            setTimeout(start, 0);
        }
    }

    return Vitrine;
}));
