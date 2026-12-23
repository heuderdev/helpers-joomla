/*
 * Comportamentos da documentação. Tudo é melhoria progressiva: sem
 * JavaScript, as páginas continuam legíveis e navegáveis.
 *
 * - destaque de sintaxe PHP/SQL nos blocos de código
 * - botão "Copiar" em cada bloco
 * - índice "Nesta página" montado a partir dos <h2> (no conteúdo e, em
 *   telas largas, fixo à direita com a seção atual destacada)
 * - âncoras nos títulos
 * - filtro do menu lateral (atalho "/", Enter abre o primeiro resultado)
 * - alternância de tema claro/escuro e menu em gaveta no celular
 */
(function () {
    'use strict';

    function lerTema() {
        try {
            return localStorage.getItem('docs-tema');
        } catch (e) {
            return null;
        }
    }

    function salvarTema(tema) {
        try {
            localStorage.setItem('docs-tema', tema);
        } catch (e) {
        }
    }

    var temaSalvo = lerTema();

    if (temaSalvo === 'dark' || temaSalvo === 'light') {
        document.documentElement.setAttribute('data-theme', temaSalvo);
    }

    var ICONES = {
        copiar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
        ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
        busca: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
        subir: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>'
    };

    var NOMES_LINGUAGEM = {
        php: 'PHP', js: 'JavaScript', html: 'HTML', sql: 'SQL', bash: 'Terminal', css: 'CSS',
        json: 'JSON', xml: 'XML', ini: 'INI', text: 'Texto'
    };

    function escapar(texto) {
        return texto
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    var PALAVRAS_PHP = [
        'abstract', 'array', 'as', 'break', 'callable', 'case', 'catch', 'class', 'clone', 'const',
        'continue', 'default', 'defined', 'die', 'do', 'echo', 'else', 'elseif', 'empty', 'extends',
        'false', 'finally', 'fn', 'for', 'foreach', 'function', 'if', 'implements', 'instanceof',
        'interface', 'isset', 'list', 'namespace', 'new', 'null', 'or', 'and', 'private', 'protected',
        'public', 'require', 'require_once', 'include', 'return', 'self', 'static', 'switch', 'throw',
        'trait', 'true', 'try', 'unset', 'use', 'while', 'parent'
    ];

    var PALAVRAS_SQL = [
        'SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', 'NULL', 'IS', 'IN', 'LIKE', 'ILIKE', 'INSERT',
        'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE', 'PRIMARY', 'KEY', 'INT',
        'INTEGER', 'VARCHAR', 'DECIMAL', 'NUMERIC', 'DATETIME', 'TIMESTAMP', 'BOOLEAN', 'TINYINT',
        'DEFAULT', 'AUTO_INCREMENT', 'ENGINE', 'GENERATED', 'ALWAYS', 'AS', 'IDENTITY', 'UNIQUE',
        'JSON', 'JSONB', 'ORDER', 'BY', 'GROUP', 'HAVING', 'LIMIT', 'OFFSET', 'FOR', 'BETWEEN',
        'JOIN', 'LEFT', 'INNER', 'ON', 'RETURNING', 'TRUNCATE', 'RESTART', 'BEGIN', 'COMMIT',
        'ROLLBACK', 'SAVEPOINT', 'RELEASE', 'TO', 'START', 'TRANSACTION', 'COUNT', 'SUM', 'DESC',
        'ASC', 'TRUE', 'FALSE', 'TEXT', 'SERIAL', 'BIGINT', 'REFERENCES', 'INDEX'
    ];

    function destacarPhp(codigo) {
        var padrao = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n\[]*$|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|\$[A-Za-z_][A-Za-z0-9_]*|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/gm;
        var palavras = {};

        PALAVRAS_PHP.forEach(function (p) {
            palavras[p] = true;
        });

        var saida = '';
        var ultimo = 0;
        var m;

        while ((m = padrao.exec(codigo)) !== null) {
            var token = m[0];
            saida += escapar(codigo.slice(ultimo, m.index));
            ultimo = m.index + token.length;

            var classe = null;
            var resto = codigo.slice(ultimo);

            if (token.indexOf('/*') === 0 || token.indexOf('//') === 0 || token.charAt(0) === '#') {
                classe = 'tk-c';
            } else if (token.charAt(0) === '\'' || token.charAt(0) === '"') {
                classe = 'tk-s';
            } else if (token.charAt(0) === '$') {
                classe = 'tk-v';
            } else if (/^\d/.test(token)) {
                classe = 'tk-n';
            } else if (palavras[token.toLowerCase()]) {
                classe = 'tk-k';
            } else if (/^\s*::/.test(resto) || /^[A-Z][A-Za-z0-9_]*[a-z][A-Za-z0-9_]*$/.test(token) && /^\s*(::|\(|\s+\$|\s*\{|\s+extends|\s+implements)/.test(resto)) {
                classe = 'tk-t';
            } else if (/^\s*\(/.test(resto)) {
                classe = 'tk-f';
            }

            saida += classe
                ? '<span class="' + classe + '">' + escapar(token) + '</span>'
                : escapar(token);
        }

        return saida + escapar(codigo.slice(ultimo));
    }

    function destacarSql(codigo) {
        var padrao = /(--[^\n]*|'(?:''|[^'])*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;
        var palavras = {};

        PALAVRAS_SQL.forEach(function (p) {
            palavras[p] = true;
        });

        var saida = '';
        var ultimo = 0;
        var m;

        while ((m = padrao.exec(codigo)) !== null) {
            var token = m[0];
            saida += escapar(codigo.slice(ultimo, m.index));
            ultimo = m.index + token.length;

            var classe = null;

            if (token.indexOf('--') === 0) {
                classe = 'tk-c';
            } else if (token.charAt(0) === '\'') {
                classe = 'tk-s';
            } else if (/^\d/.test(token)) {
                classe = 'tk-n';
            } else if (palavras[token.toUpperCase()]) {
                classe = 'tk-k';
            }

            saida += classe
                ? '<span class="' + classe + '">' + escapar(token) + '</span>'
                : escapar(token);
        }

        return saida + escapar(codigo.slice(ultimo));
    }

    // HTML: comentários, tags, atributos e valores (o PHP embutido vira texto).
    function destacarHtml(codigo) {
        var padrao = /(<!--[\s\S]*?-->|<\/?[A-Za-z][A-Za-z0-9-]*|\/?>|\s[A-Za-z_:@][A-Za-z0-9_:.@-]*(?==)|"[^"]*"|'[^']*')/g;
        var saida = '';
        var ultimo = 0;
        var m;

        while ((m = padrao.exec(codigo)) !== null) {
            var token = m[0];
            saida += escapar(codigo.slice(ultimo, m.index));
            ultimo = m.index + token.length;

            var classe = null;

            if (token.indexOf('<!--') === 0) {
                classe = 'tk-c';
            } else if (token.charAt(0) === '<' || token === '>' || token === '/>') {
                classe = 'tk-k';
            } else if (token.charAt(0) === '"' || token.charAt(0) === '\'') {
                classe = 'tk-s';
            } else {
                classe = 'tk-t';
            }

            saida += '<span class="' + classe + '">' + escapar(token) + '</span>';
        }

        return saida + escapar(codigo.slice(ultimo));
    }

    function prepararBlocos() {
        var blocos = document.querySelectorAll('pre > code');

        Array.prototype.forEach.call(blocos, function (bloco) {
            var original = bloco.textContent;
            var linguagem = bloco.getAttribute('data-lang') || 'php';

            if (linguagem === 'php' || linguagem === 'js') {
                bloco.innerHTML = destacarPhp(original);
            } else if (linguagem === 'html') {
                bloco.innerHTML = destacarHtml(original);
            } else if (linguagem === 'sql') {
                bloco.innerHTML = destacarSql(original);
            }

            var pre = bloco.parentNode;
            var involucro = pre.parentNode.classList.contains('codigo') ? pre.parentNode : null;
            var botao = document.createElement('button');

            botao.type = 'button';
            botao.className = 'copiar';
            botao.innerHTML = ICONES.copiar + '<span>Copiar</span>';
            botao.setAttribute('aria-label', 'Copiar código');

            botao.addEventListener('click', function () {
                var concluir = function () {
                    botao.classList.add('copiado');
                    botao.innerHTML = ICONES.ok + '<span>Copiado</span>';
                    setTimeout(function () {
                        botao.classList.remove('copiado');
                        botao.innerHTML = ICONES.copiar + '<span>Copiar</span>';
                    }, 1600);
                };

                if (navigator.clipboard && window.isSecureContext) {
                    navigator.clipboard.writeText(original).then(concluir, function () {
                        copiarAntigo(original);
                        concluir();
                    });
                } else {
                    copiarAntigo(original);
                    concluir();
                }
            });

            if (!involucro) {
                involucro = document.createElement('div');
                involucro.className = 'codigo';
                pre.parentNode.insertBefore(involucro, pre);
                involucro.appendChild(pre);
            }

            // Barra superior: título (se houver), linguagem e botão Copiar
            var barra = involucro.querySelector('.titulo-codigo');

            if (barra) {
                var texto = document.createElement('span');
                texto.className = 'titulo-texto';

                while (barra.firstChild) {
                    texto.appendChild(barra.firstChild);
                }

                barra.appendChild(texto);
            } else {
                barra = document.createElement('div');
                barra.className = 'titulo-codigo';
                involucro.insertBefore(barra, pre);
            }

            var rotulo = document.createElement('span');
            rotulo.className = 'linguagem';
            rotulo.textContent = NOMES_LINGUAGEM[linguagem] || linguagem.toUpperCase();
            barra.appendChild(rotulo);
            barra.appendChild(botao);
        });
    }

    function copiarAntigo(texto) {
        var area = document.createElement('textarea');

        area.value = texto;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();

        try {
            document.execCommand('copy');
        } catch (e) {
        }

        document.body.removeChild(area);
    }

    function prepararAncoras() {
        var titulos = document.querySelectorAll('.conteudo h2[id], .conteudo h3[id]');

        Array.prototype.forEach.call(titulos, function (titulo) {
            var link = document.createElement('a');

            link.href = '#' + titulo.id;
            link.className = 'ancora';
            link.textContent = '#';
            link.setAttribute('aria-label', 'Link para esta seção');
            titulo.appendChild(link);
        });
    }

    function prepararIndice() {
        var destino = document.getElementById('nesta-pagina');

        if (!destino) {
            return;
        }

        var titulos = document.querySelectorAll('.conteudo h2[id]');

        if (titulos.length < 3) {
            destino.parentNode.removeChild(destino);
            return;
        }

        var lista = document.createElement('ol');

        Array.prototype.forEach.call(titulos, function (titulo) {
            var item = document.createElement('li');
            var link = document.createElement('a');

            link.href = '#' + titulo.id;
            link.textContent = titulo.getAttribute('data-titulo') || titulo.textContent;
            item.appendChild(link);
            lista.appendChild(item);
        });

        var rotulo = document.createElement('strong');
        rotulo.textContent = 'Nesta página';

        destino.appendChild(rotulo);
        destino.appendChild(lista);
        destino.className = 'nesta-pagina';
        destino.setAttribute('role', 'navigation');
        destino.setAttribute('aria-label', 'Nesta página');

        // Cópia fixa à direita em telas largas
        var layout = document.querySelector('.layout');

        if (!layout) {
            return;
        }

        var lateral = document.createElement('aside');
        lateral.className = 'indice-lateral';
        lateral.setAttribute('aria-label', 'Nesta página');

        var rotuloLateral = rotulo.cloneNode(true);
        var listaLateral = lista.cloneNode(true);
        var subir = document.createElement('button');

        subir.type = 'button';
        subir.className = 'topo-pagina';
        subir.innerHTML = ICONES.subir + 'Voltar ao topo';
        subir.addEventListener('click', function () {
            window.scrollTo(0, 0);
            var titulo = document.querySelector('.conteudo h1');

            if (titulo) {
                titulo.setAttribute('tabindex', '-1');
                titulo.focus({ preventScroll: true });
            }
        });

        lateral.appendChild(rotuloLateral);
        lateral.appendChild(listaLateral);
        lateral.appendChild(subir);
        layout.appendChild(lateral);
        layout.classList.add('com-indice');

        acompanharLeitura(titulos, listaLateral);
    }

    // Destaca no índice lateral a seção que está sendo lida.
    function acompanharLeitura(titulos, lista) {
        if (!('IntersectionObserver' in window)) {
            return;
        }

        var links = {};

        Array.prototype.forEach.call(lista.querySelectorAll('a'), function (link) {
            links[link.getAttribute('href').slice(1)] = link;
        });

        var atual = null;

        function marcar(id) {
            if (id === atual || !links[id]) {
                return;
            }

            if (atual && links[atual]) {
                links[atual].classList.remove('ativo');
                links[atual].removeAttribute('aria-current');
            }

            links[id].classList.add('ativo');
            links[id].setAttribute('aria-current', 'location');
            atual = id;
        }

        var visiveis = {};
        var observador = new IntersectionObserver(function (entradas) {
            entradas.forEach(function (entrada) {
                visiveis[entrada.target.id] = entrada.isIntersecting;
            });

            for (var i = 0; i < titulos.length; i++) {
                if (visiveis[titulos[i].id]) {
                    marcar(titulos[i].id);
                    return;
                }
            }

            // Nenhum título na tela: vale o último que ficou acima
            var acima = null;

            for (var j = 0; j < titulos.length; j++) {
                if (titulos[j].getBoundingClientRect().top < 120) {
                    acima = titulos[j].id;
                }
            }

            if (acima) {
                marcar(acima);
            }
        }, { rootMargin: '-64px 0px -55% 0px' });

        Array.prototype.forEach.call(titulos, function (titulo) {
            observador.observe(titulo);
        });
    }

    function prepararFiltroMenu() {
        var campo = document.getElementById('filtro-menu');

        if (!campo) {
            return;
        }

        if (!campo.parentNode.classList.contains('busca-menu')) {
            var caixa = document.createElement('div');
            caixa.className = 'busca-menu';
            campo.parentNode.insertBefore(caixa, campo);
            caixa.innerHTML = ICONES.busca;
            caixa.appendChild(campo);

            var atalho = document.createElement('kbd');
            atalho.textContent = '/';
            atalho.setAttribute('aria-hidden', 'true');
            caixa.appendChild(atalho);

            campo.addEventListener('focus', function () { atalho.style.display = 'none'; });
            campo.addEventListener('blur', function () { atalho.style.display = campo.value ? 'none' : ''; });
        }

        document.addEventListener('keydown', function (evento) {
            var alvo = evento.target;
            var digitando = alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.isContentEditable);

            if (evento.key === '/' && !digitando && !evento.ctrlKey && !evento.metaKey && !evento.altKey) {
                evento.preventDefault();
                abrirMenu(true);
                campo.focus();
            }
        });

        campo.addEventListener('keydown', function (evento) {
            if (evento.key === 'Escape' && campo.value) {
                evento.stopPropagation();
                campo.value = '';
                campo.dispatchEvent(new Event('input'));
            } else if (evento.key === 'Enter') {
                var primeiro = Array.prototype.filter.call(document.querySelectorAll('.nav a'), function (link) {
                    return link.style.display !== 'none';
                })[0];

                if (primeiro) {
                    window.location.href = primeiro.href;
                }
            }
        });

        var links = document.querySelectorAll('.nav a');
        var grupos = document.querySelectorAll('.nav .grupo');
        var vazio = document.querySelector('.nav .vazio');

        campo.addEventListener('input', function () {
            var termo = campo.value.trim().toLowerCase();
            var visiveis = 0;

            Array.prototype.forEach.call(links, function (link) {
                var texto = (link.textContent + ' ' + (link.getAttribute('data-busca') || '')).toLowerCase();
                var mostrar = termo === '' || texto.indexOf(termo) !== -1;

                link.style.display = mostrar ? '' : 'none';

                if (mostrar) {
                    visiveis++;
                }
            });

            Array.prototype.forEach.call(grupos, function (grupo) {
                grupo.style.display = termo === '' ? '' : 'none';
            });

            if (vazio) {
                vazio.style.display = visiveis === 0 ? 'block' : 'none';
            }
        });
    }

    function prepararBotoes() {
        var tema = document.getElementById('alternar-tema');
        var menu = document.getElementById('alternar-menu');

        if (tema) {
            tema.addEventListener('click', function () {
                var atual = document.documentElement.getAttribute('data-theme');

                if (!atual) {
                    atual = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
                        ? 'dark'
                        : 'light';
                }

                var novo = atual === 'dark' ? 'light' : 'dark';

                document.documentElement.setAttribute('data-theme', novo);
                salvarTema(novo);
            });
        }

        if (menu) {
            menu.addEventListener('click', function () {
                abrirMenu(!document.body.classList.contains('menu-aberto'));
            });

            var fundo = document.createElement('div');
            fundo.className = 'menu-fundo';
            fundo.addEventListener('click', function () {
                abrirMenu(false);
            });
            document.body.appendChild(fundo);

            document.addEventListener('keydown', function (evento) {
                if (evento.key === 'Escape' && document.body.classList.contains('menu-aberto')) {
                    abrirMenu(false);
                    menu.focus();
                }
            });

            Array.prototype.forEach.call(document.querySelectorAll('.nav a'), function (link) {
                link.addEventListener('click', function () {
                    abrirMenu(false);
                });
            });
        }
    }

    function menuEhGaveta() {
        var menu = document.getElementById('alternar-menu');

        return !!menu && window.getComputedStyle(menu).display !== 'none';
    }

    function abrirMenu(abrir) {
        var menu = document.getElementById('alternar-menu');

        if (!menu || (abrir && !menuEhGaveta())) {
            return;
        }

        document.body.classList.toggle('menu-aberto', abrir);
        menu.setAttribute('aria-expanded', abrir ? 'true' : 'false');
        menu.setAttribute('aria-label', abrir ? 'Fechar menu' : 'Abrir menu');
    }

    // Deixa o item da página atual visível no menu lateral.
    function mostrarItemAtivo() {
        var nav = document.querySelector('.nav');
        var ativo = nav && nav.querySelector('a.ativo');

        if (!ativo) {
            return;
        }

        var topo = ativo.offsetTop - nav.clientHeight / 3;

        if (topo > 0) {
            nav.scrollTop = topo;
        }
    }

    document.addEventListener('DOMContentLoaded', function () {
        prepararIndice();
        prepararBlocos();
        prepararAncoras();
        prepararFiltroMenu();
        prepararBotoes();
        mostrarItemAtivo();
    });
})();
