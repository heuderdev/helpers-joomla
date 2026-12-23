<?php

defined('_JEXEC') or die;

/**
 * Base de todo job. Implemente handle() e, dentro dele, use:
 *
 *     $this->getPayload('chave')      dados enviados no push()
 *     $this->progress($feito, $total) atualiza a barra e renova o lock
 *     $this->shouldStop()             hora de parar? (tempo acabando, job cancelado, worker encerrando)
 *     $this->release()                pausa e volta à fila (não gasta tentativa)
 *     $this->complete([...])          conclui com um resultado
 *     $this->fail('motivo')           erro: tenta de novo mais tarde
 *
 * Se handle() terminar sem chamar complete/release/fail, o worker conclui
 * o job com o retorno de handle() como resultado. Se lançar exceção, o
 * worker chama fail() com a mensagem.
 *
 * @see docs/fila-worker.html
 * @see docs/guia-fila.html
 */
abstract class AbstractJob
{
    /** @var stdClass Linha do job (colunas da tabela da fila, como devolvida por QueueHelper::next()). */
    protected $job;

    /** @var array<string, mixed> Dados enviados no push() (use getPayload()). */
    protected $payload = [];

    private $iniciadoEm;

    private $ultimoHeartbeat = 0.0;

    private $perdeuLock = false;

    private $finalizado = false;

    /**
 * @var int Intervalo mínimo entre heartbeats automáticos de shouldStop(), em segundos.
 *          Redefina na subclasse se precisar.
 */
    protected $intervaloHeartbeat = 15;

    /**
     * Cria o job a partir da linha reservada; o JobRegistry::resolve() faz isso para você.
     *
     * @param stdClass $job Linha do job (QueueHelper::next()), com payload já como array.
     */
    public function __construct($job)
    {
        $this->job = $job;
        $this->payload = isset($job->payload) && is_array($job->payload) ? $job->payload : [];
        $this->iniciadoEm = microtime(true);
        $this->ultimoHeartbeat = $this->iniciadoEm;
    }

    /**
     * O trabalho do job: implemente na subclasse.
     *
     * Devolver um array (ou nada) sem chamar complete()/release()/fail() faz o worker concluir o job
     * com esse resultado (valor não-array vira ['retorno' => valor]). Lançar exceção faz o worker chamar fail().
     * Para pausar, termine com `return $this->release();`.
     *
     * @return mixed Resultado do job (array de preferência), ou o retorno de release()/complete()/fail().
     */
    abstract public function handle();

    /* -------------------------- dados do job -------------------------- */

    /**
     * A linha completa do job (objeto com as colunas da tabela da fila).
     *
     * @return stdClass
     */
    public function getJob()
    {
        return $this->job;
    }

    /**
     * Um valor do payload, ou o payload inteiro quando $key é null.
     *
     * @param string|null $key Chave do payload; null devolve tudo.
     * @param mixed $default Valor devolvido se a chave não existir.
     * @return mixed
     *
     * @example $this->getPayload('importacao_id', 0);
     */
    public function getPayload($key = null, $default = null)
    {
        if ($key === null) {
            return $this->payload;
        }

        return array_key_exists($key, $this->payload) ? $this->payload[$key] : $default;
    }

    /**
     * Id do job.
     *
     * @return int
     */
    public function getId()
    {
        return (int) $this->job->id;
    }

    /**
     * Uuid do job (identificador público).
     *
     * @return string
     */
    public function getUuid()
    {
        return (string) $this->job->uuid;
    }

    /**
     * Tipo do job, como registrado no JobRegistry.
     *
     * @return string
     */
    public function getType()
    {
        return (string) $this->job->tipo;
    }

    /**
     * Fila do job.
     *
     * @return string
     */
    public function getQueue()
    {
        return (string) $this->job->queue;
    }

    /**
     * Dono do job (usuario_id), ou null se não tiver.
     *
     * @return int|null
     */
    public function getUserId()
    {
        return isset($this->job->usuario_id) ? $this->job->usuario_id : null;
    }

    /**
     * Lock desta execução, para chamar o QueueHelper diretamente.
     *
     * @return string
     */
    public function getLockToken()
    {
        return (string) $this->job->lock_token;
    }

    /**
     * Número desta tentativa (1 na primeira). Pausas com release() não contam.
     *
     * @return int
     */
    public function getAttempt()
    {
        return (int) $this->job->tentativas;
    }

    /**
     * Limite de tentativas do job.
     *
     * @return int
     */
    public function getMaxAttempts()
    {
        return (int) $this->job->max_tentativas;
    }

    /**
     * true se uma falha agora levar o job a 'failed' (esta já é a última tentativa).
     *
     * @return bool
     */
    public function isLastAttempt()
    {
        return $this->getAttempt() >= $this->getMaxAttempts();
    }

    /**
     * Progresso salvo até agora: use para retomar um job liberado com release().
     *
     * @return float
     */
    public function getProgress()
    {
        return isset($this->job->progresso) ? (float) $this->job->progresso : 0.0;
    }

    /**
     * Tempo máximo desta execução, em segundos (timeout_seconds do job; 240 se não houver).
     *
     * @return int
     */
    public function timeoutSeconds()
    {
        return isset($this->job->timeout_seconds) && (int) $this->job->timeout_seconds > 0
            ? (int) $this->job->timeout_seconds
            : 240;
    }

    /**
     * Tempo sem sinal de vida após o qual o job é dado como abandonado (retry_after_seconds; 300 se não houver).
     *
     * @return int
     */
    public function retryAfterSeconds()
    {
        return isset($this->job->retry_after_seconds) && (int) $this->job->retry_after_seconds > 0
            ? (int) $this->job->retry_after_seconds
            : 300;
    }

    /* ----------------------------- tempo ----------------------------- */

    /**
     * Segundos desde o início desta execução.
     *
     * @return float
     */
    public function elapsedSeconds()
    {
        return microtime(true) - $this->iniciadoEm;
    }

    /**
     * Segundos até o timeout desta execução (timeout_seconds do job), nunca negativo.
     *
     * @return float
     */
    public function remainingSeconds()
    {
        return max(0.0, $this->timeoutSeconds() - $this->elapsedSeconds());
    }

    /**
     * true quando o job deve parar e devolver o controle.
     *
     * Motivos: faltam menos de $margemSegundos para o timeout; o job foi cancelado ou o lock foi
     * perdido (checado com heartbeat no máximo a cada $intervaloHeartbeat segundos); o worker
     * recebeu pedido para encerrar (SIGTERM/SIGINT).
     *
     * Uso típico num laço longo: `if ($this->shouldStop()) { return $this->release(); }`
     *
     * @param int|float $margemSegundos Folga antes do timeout, em segundos.
     * @return bool
     */
    public function shouldStop($margemSegundos = 10)
    {
        if ($this->perdeuLock || $this->remainingSeconds() <= $margemSegundos) {
            return true;
        }

        if (class_exists('QueueWorker', false) && QueueWorker::stopRequested()) {
            return true;
        }

        if (microtime(true) - $this->ultimoHeartbeat >= $this->intervaloHeartbeat) {
            $this->heartbeat();
        }

        return $this->perdeuLock;
    }

    /**
     * true se o job foi cancelado ou outro worker o assumiu (algum heartbeat/progress já falhou).
     *
     * @return bool
     */
    public function lostLock()
    {
        return $this->perdeuLock;
    }

    /* ------------------------------ ações ------------------------------ */

    /**
     * Avisa que o worker continua vivo e renova o lock (QueueHelper::heartbeat()).
     *
     * @return bool false se o job não é mais deste worker: pare o processamento.
     */
    public function heartbeat()
    {
        $ok = QueueHelper::heartbeat($this->getId(), $this->getLockToken());

        return $this->registrarSinal($ok);
    }

    /**
     * Salva o progresso e renova o lock (QueueHelper::progress()).
     *
     * @param int|float $progresso Quanto já foi feito (em qualquer unidade).
     * @param int|float|null $total Total esperado; null mantém o atual.
     * @return bool false se o job não é mais deste worker.
     *
     * @example $this->progress($i + 1, count($lotes));
     */
    public function progress($progresso, $total = null)
    {
        $ok = QueueHelper::progress($this->getId(), $this->getLockToken(), $progresso, $total);

        if ($ok) {
            $this->job->progresso = (float) $progresso;

            if ($total !== null) {
                $this->job->total = (float) $total;
            }
        }

        return $this->registrarSinal($ok);
    }

    /**
     * Pausa o job e devolve à fila (QueueHelper::release()). Por padrão não gasta tentativa.
     *
     * @param int $delaySeconds Só volta a ficar disponível daqui a N segundos.
     * @param bool $contaTentativa true para contar como tentativa (ex.: API externa fora do ar).
     * @return bool true se liberou; false se o lock foi perdido.
     */
    public function release($delaySeconds = 0, $contaTentativa = false)
    {
        return $this->finalizar(QueueHelper::release($this->getId(), $this->getLockToken(), [
            'delay_seconds' => (int) $delaySeconds,
            'count_attempt' => (bool) $contaTentativa,
        ]));
    }

    /**
     * Conclui o job com sucesso (QueueHelper::complete()).
     *
     * @param array<string, mixed> $resultado Resultado do job, guardado em JSON.
     * @return bool false se o lock foi perdido ou houve erro.
     */
    public function complete(array $resultado = [])
    {
        return $this->finalizar(QueueHelper::complete($this->getId(), $this->getLockToken(), $resultado));
    }

    /**
     * Registra erro (QueueHelper::fail()): tenta de novo mais tarde, ou falha de vez se for $definitivo
     * ou se esta for a última tentativa.
     *
     * @param string $mensagem Motivo da falha.
     * @param bool $definitivo true falha de vez, sem novas tentativas (ex.: dado inválido).
     * @return bool false se o lock foi perdido ou houve erro.
     */
    public function fail($mensagem, $definitivo = false)
    {
        return $this->finalizar(QueueHelper::fail($this->getId(), $this->getLockToken(), $mensagem, [
            'permanent' => (bool) $definitivo,
        ]));
    }

    /**
     * true depois que complete(), release() ou fail() deu certo. O worker usa para saber
     * se precisa concluir o job automaticamente.
     *
     * @return bool
     */
    public function isFinished()
    {
        return $this->finalizado;
    }

    private function registrarSinal($ok)
    {
        $this->ultimoHeartbeat = microtime(true);

        if (!$ok) {
            $this->perdeuLock = true;
        }

        return $ok;
    }

    private function finalizar($ok)
    {
        if ($ok) {
            $this->finalizado = true;
        }

        return $ok;
    }
}
