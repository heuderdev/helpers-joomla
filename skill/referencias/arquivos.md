# Arquivos: UploadMaster, FileHelper, CsvHelper, SheetToTableHelper, ChunkHelper, ExportHelper

Todos devolvem `['success', 'status', 'mensagem', 'data', 'errors']`, não lançam exceção e só operam dentro de um **diretório base** (padrão `JPATH_SITE`; fora do Joomla, a raiz do `PlatformHelper`). Caminhos são relativos à base; `../` é recusado.

## UploadMaster (receber e entregar arquivos)

```php
$arquivo = UploadMaster::getFileFromInput('documento');            // <input type="file" name="documento">
$pacote = UploadMaster::getFileFromInput('pacote', null, true);     // ZIP/RAR/GZ: $raw = true, senão o isSafeFile do Joomla descarta em silêncio; e passe 'raw' => true no upload(), que repete a checagem ao mover
$r = UploadMaster::upload($arquivo, 'contratos/' . date('Y'), null, [
    'allowed_extensions' => ['pdf', 'jpg', 'png'],
    'max_size' => 5 * 1024 * 1024,
    'base_directory' => 'media/com_x/privado',                     // opcional
]);
if (!$r['success']) return ApiResponseHelper::error($r['mensagem']);   // mensagem já traz o motivo
$r['data'];   // path (absoluto, não exponha), relative_path (grave no banco), url, file_name, extension, mime, size, size_formatted
```
- Confere o **tipo real** do conteúdo, gera nome único, recodifica imagens (remove EXIF).
- Opções: `allowed_extensions`, `allowed_mimes`, `max_size`, `base_directory`, `file_name`, `keep_original_name`, `prefix`, `overwrite`, `reencode_images`.
- `uploadMany($arquivos, $pasta, $op)` · `info($rel)` · `exists($rel)` (bool) · `copy/move($origem, $pasta, $nome, $op)` · `delete($rel)` · `removeEmptyDirectories($pasta)`.
- `thumbnail($rel, $pasta, $largura, $altura, ['crop' => true, 'format' => 'webp', 'quality' => 85, 'upscale' => false])` (precisa de GD).
- `stream($rel, $nomeDownload, ['inline' => true, 'max_age' => 0])`: download/exibição com suporte a Range (vídeo); encerra a aplicação. **Confira a permissão antes.**
- `publicData($r['data'])`: só as chaves seguras para devolver ao navegador.
- Globais: `setBaseDirectory`, `setAllowedExtensions`, `setMaxFileSize`, `setMimeMap`, `setAllowedMimes`, `setCreateIndexFiles`, `setThrowExceptions`, `maxUploadSize()`, `formatBytes()`.
- Arquivo privado: pasta fora da web ou com `.htaccess` `Require all denied`; entregue por `stream()`.

## FileHelper (sistema de arquivos)

`exists` · `directoryExists` · `ensureDirectory` · `info` · `read($rel, $base, $maxBytes)` · `readJson` · `write($rel, $conteudo, $base, ['overwrite' => true, 'append' => false])` · `writeJson` · `append` · `copy/move($origem, $destino, $baseOrigem, $baseDestino, ['overwrite'])` · `delete` · `deleteDirectory($pasta, $base, ['recursive' => true])` · `listFiles($pasta, $base, ['recursive', 'filter' => '\.csv$', 'exclude', 'flat'])` · `listDirectories` · `cleanOlderThan($pasta, $dias)` · `createZip($zip, [$arquivos], $base)` · `stream($rel, $nome, $base, ['inline', 'mime'])` · `formatBytes` · `randomFileName('relatorio', 'pdf')`. Conteúdo lido fica em `$r['data']`.

## CsvHelper (qualquer CSV → banco)

Descobre sozinho a codificação (UTF-8, BOM, UTF-16, Windows-1252), o delimitador (`;` `,` tab `|`), a linha do cabeçalho, os nomes de coluna para o banco ("Descrição" → `descricao`) e o tipo de cada coluna ("1.234,56", datas BR).

```php
$a = CsvHelper::analyze($rel, $base);                  // mostrar ao usuário: colunas, tipos, avisos
$p = CsvHelper::preview($rel, $base, 10);              // primeiras linhas já convertidas

$r = CsvHelper::import($rel, '#__clientes', $base, [
    'mapping' => ['CPF/CNPJ' => 'documento', 'Nome Completo' => 'nome'],   // cabeçalho → coluna
    'required_columns' => ['documento', 'nome'],
    'rules' => ['documento' => 'required|cpf_cnpj', 'email' => 'nullable|email'],   // ValidationHelper
    'transform' => function ($dados, $linha, $bruto) { $dados['nome'] = mb_strtoupper($dados['nome']); return $dados; },   // false = pula
    'defaults' => ['importacao_id' => $id],
    'mode' => 'upsert', 'unique_by' => ['documento'],   // padrão 'insert'
    'atomic' => false,                                  // true = tudo ou nada
    'dry_run' => false,                                 // true = só valida
    'chunk_size' => 500, 'max_errors' => 1000, 'connection' => null,
]);
// $r['data']: total_rows, processed_rows, success_rows, skipped_rows, inserted_rows, updated_rows, errors_count, errors[], rolled_back, columns, warnings
CsvHelper::writeRejectedCsv('rejeitados.csv', $r['data']['errors'], $base);   // devolver ao usuário as linhas com erro
```
- `process($rel, function ($lote, $relatorio) {...}, $base, $op)`: lotes de `['line', 'data', 'raw']` para gravar do seu jeito (mesmas opções de leitura/validação).
- Outras opções: `header_row`, `has_header`, `columns`, `types`, `convert`, `empty_as_null`, `validate_row` (fn → `true` ou `['valid', 'first_error']`), `required_headers`, `stop_on_error`, `delimiter`, `encoding`, `on_progress`.
- Também: `detectEncoding`, `detectDelimiter`, `headers`, `setBaseDirectory`, `setMaxFileSize` (padrão 100 MB), `setDefaultChunkSize`.
- Erros com texto seguro para o usuário são `CsvHelperException`.
- CSV grande: `'bulk' => true` grava cada lote (`chunk_size`) num único INSERT (`insertMany`), só no modo insert; erro de banco descarta e reporta o lote inteiro. `'truncate_before' => true` faz DELETE da tabela na transação do `atomic` (exige `atomic`; rollback devolve os dados antigos); resultado ganha `data.truncated`.
- CSV grande (mais de alguns segundos): rode o `import` dentro de um job da fila (ficha `fila.md`).

## SheetToTableHelper (planilha → tabela pelo cabeçalho)

CSV, XLSX (leitor próprio, linha a linha), XLS e ODS (phpspreadsheet). Casa o cabeçalho com os campos da tabela pelo nome, em qualquer ordem (`Data Base` = `DATA_BASE`); coluna faltando ou repetida bloqueia antes de abrir transação. Confere cada valor pelo tipo da coluna (inteiro e limites, `DECIMAL(p,s)`, datas BR/ISO/serial do Excel, `ENUM`, tamanho do texto, JSON, UUID) e depois pelas regras de `rules` (ValidationHelper). Depende de DbConnectionHelper, DbTransactionHelper, OrmTables e ValidationHelper.

```php
$res = SheetToTableHelper::import(InputHelper::file('planilha', null, true), '#__producao', [
    'require'       => 'not_null',                          // padrão 'all': exige até as colunas que aceitam NULL
    'fixed'         => ['cod_singular' => UserHelper::singular(), 'importado_por' => UserHelper::id()],
    'mode'          => 'replace',                           // append (padrão) | replace | upsert | insert_new
    'replace_where' => ['cod_singular' => UserHelper::singular(), 'data_base' => $dataBase],
    'on_error'      => 'rollback',                          // padrão: tudo ou nada; 'skip' grava as boas
]);
if (!$res['valido']) {
    return ApiResponseHelper::error($res['mensagem'], ['erros' => SheetToTableHelper::errorLines($res, 50)], [], ['http_status' => 422]);
}
```

- `$arquivo`: caminho ou o array do `$_FILES` (o formato sai do `name`). XLSX é ZIP: leia com `InputHelper::file($n, null, true)`.
- Antes de gravar: `validate()` (só cabeçalho, para enfileirar), `preview($arq, $tab, 20, $op)` (`linhas` com `dados` e `erros`), `dry_run => true`, `template($tab, $destino)` (modelo CSV com BOM ou XLSX), `expectedColumns()`.
- Regras de negócio sobre o valor **já convertido** (data `'Y-m-d'`, decimal `'1234.56'`): `'rules' => ['status' => 'required|in:PARCIAL,FINAL', 'num_coop' => ['between:3000,9999', SheetToTableHelper::ruleExists('#__cooperativas', 'NUM_COOP', ['connection' => ..., 'where' => fn ($q) => $q->where('ativo', 1)])], 'cpf' => ['cpf', SheetToTableHelper::ruleUnique()]]`, `messages`, `labels`, `row_rules => fn ($reg, $linha) => true | 'erro da linha' | ['CAMPO' => 'erro']`. Closure de campo **sempre dentro de array** (`'campo' => [fn ...]`; solta não roda). Regra de campo só roda se o tipo passou; `row_rules` só se a linha não teve erro. `ruleExists` carrega a coluna uma vez e não herda o `connection` da importação; `ruleUnique` é só dentro do arquivo. Evite `exists`/`unique` do ValidationHelper (consulta por linha).
- Sem banco/outro destino: `process($arq, $tab, fn ($regs, $lote) => ..., ['columns' => ['nome' => 'varchar(150)', 'nasc' => 'date']])`.
- Retorno: `valido`, `mensagem`, `total_linhas`, `validas`, `com_erro`, `puladas` (`row_callback` devolveu `false`), `gravadas`, `apagadas`, `ignoradas_duplicadas`, `erros` (`linha`, `campo`, `mensagem`, `valor`), `rollback`, `faltantes`, `sugestoes`, `tempo_segundos`.
- Opções: `ignore`, `only`, `optional`, `aliases` (`['data_base' => ['Competência']]`), `match` (`strict`), `extra_columns => 'error'`, `header_row`, `sheet`, `delimiter`, `encoding`, `decimal` (`br`/`us`), `date_format`, `transform`, `row_callback` (`false` pula e conta em `puladas`; exceção vira erro), `unique_by` (obrigatório no upsert do PostgreSQL), `replace_by` (apaga as chaves do arquivo em **toda** a tabela: com dono, prefira `replace_where`), `replace_strategy => 'truncate'` (fora da transação; MySQL exige `atomic => false`), `atomic`, `validate_first`, `batch_size` (1000), `max_sql_bytes`, `max_errors`, `on_progress`, `show_db_errors => false` em tela de usuário, `connection`, `charset` (padrão `'utf8mb4'`: no MySQL o `import()` põe a sessão nele e restaura no fim; `false` não mexe; emoji em coluna/conexão sem utf8mb4 vira erro da linha).
- Exceção `SheetToTableException` (mensagem segura): arquivo vazio, formato, aba, tabela, opções. Problema nas linhas volta no resumo.
- Arquivo grande: `UploadMaster::upload(..., ['raw' => true])` + `QueueHelper::push` (`max_tentativas => 1`) + job com `on_progress` → `$this->progress($p['linhas_lidas'])`. Proteja com `LockHelper::run` e audite com `AuditHelper::imported`.
## ChunkHelper (arquivo `ChunkUploadHelper.php`, classe `ChunkHelper`)

```php
$r = ChunkHelper::readLines($rel, function (array $linhas, array $meta) {
    // cada item: ['line' => nº, 'value' => texto]; return ['stop' => true] para parar
}, $base, ['rows_per_chunk' => 1000, 'skip_first_line' => true, 'max_chunks' => 20]);

ChunkHelper::resumeLines($rel, 'checkpoints/import.json', $callback, $base, $op);   // 1ª vez cria o checkpoint; depois continua de onde parou
// fim: if ($r['success'] && $r['data']['completed']) ChunkHelper::deleteCheckpoint(...) (devolve envelope, não bool)
ChunkHelper::readBytes($rel, $callback, $base, ['read_size' => 8388608]);
ChunkHelper::splitFile($rel, 'partes', $base, ['max_bytes_per_file' => 50 * 1048576]); // corta em quebra de linha; 'split_by_lines' => false corta por bytes
ChunkHelper::deleteCheckpoint($checkpoint, $base); ChunkHelper::info($rel); ChunkHelper::formatBytes($n);
```

## ExportHelper (gerar CSV)

```php
$colunas = [
    'id' => 'ID',                                                       // chave => rótulo
    'total' => ['label' => 'Total', 'callback' => function ($linha, $i) { $linha = (array) $linha; return number_format($linha['total'], 2, ',', '.'); }],
    'Cliente' => function ($linha) { $linha = (array) $linha; return $linha['nome']; },   // rótulo => callback
];
ExportHelper::download('pedidos.csv', $linhas, $colunas, ['delimiter' => ';']);       // envia e encerra
ExportHelper::csv('exportacoes/pedidos.csv', $linhas, $colunas, $base, $op);           // grava em arquivo

$q = JFactory::getDbo()->getQuery(true)->select('*')->from('#__loja_pedidos');
ExportHelper::downloadFromQuery('pedidos.csv', $q, $colunas);           // lê em lotes (milhões de linhas)
ExportHelper::fromQuery('exportacoes/p.csv', $q, $colunas, $base);
```
Opções: `delimiter`, `enclosure`, `headers` (true), `overwrite`, `max_rows`, `protect_csv_injection` (ativo: neutraliza `=`, `+`, `-`, `@` no início), `on_row`, `on_progress`, `progress_every`. `generatorFromQuery($q, 1000)` itera linhas; `temporaryFileName('exportacao')`.

## Joomla 6, Laravel e PHP puro (PlatformHelper)

`LogHelper`, `FileHelper`, `ExportHelper`, `CsvHelper`, `ChunkHelper` e `UploadMaster` não chamam mais `JFile`/`JFolder`/`JLog`/`JFactory`/`JUri` direto: passam pelo `PlatformHelper.php` (tem que estar na mesma pasta; `instalar.sh` e `IncludeHelper` já copiam/carregam). No Joomla 3, 4, 5 e 6 usa as classes do próprio Joomla (comportamento de sempre); no Laravel usa `base_path()`, `storage/logs`, `url()`, `DB`, `auth()` e `request()->file()`; em PHP puro, funções nativas.

```php
// Só fora do Joomla, e só se os padrões não servirem:
PlatformHelper::setRootPath(__DIR__);                // raiz permitida (padrão: DOCUMENT_ROOT / base_path())
PlatformHelper::addPublicPath(__DIR__ . '/public', 'https://site.com');  // só esta pasta gera URL (storage/ privado: url = null)
PlatformHelper::setLogPath(__DIR__ . '/logs');       // padrão: <raiz>/logs, storage/logs no Laravel
PlatformHelper::setPdo($pdo);                        // ExportHelper::*FromQuery em PHP puro
PlatformHelper::setUserResolver(function () { return $_SESSION['uid'] ?? null; });
```
- `ExportHelper::*FromQuery` aceita SQL, query do Joomla, `array($sql, $bindings)` (Laravel/PHP) e Query/Eloquent Builder (Laravel).
- Fora do Joomla, `CsvHelper::import()` não funciona (usa OrmTables/conexão do Joomla): leia/valide com o CsvHelper e grave com o banco do projeto.
- No Laravel, não use `ExportHelper::download()`/`UploadMaster::stream()` no controller (escrevem na saída e dão `exit`): gere com `ExportHelper::csv()` e devolva `response()->download()`; documento privado: `UploadMaster::info()` + `response()->file()`.
- Sistemas completos testados (importação com prévia e rejeitados, exportação, foto/documento, CLI com retomada, backup) nas três plataformas: `docs/platform-helper.html`.
