<?php

declare(strict_types=1);

namespace TetrisArena\Http;

use TetrisArena\Engine\GameStatus;
use TetrisArena\Engine\MoveDirection;
use TetrisArena\Engine\TetrisGame;
use TetrisArena\Security\InputValidator;
use TetrisArena\Security\RateLimiter;
use TetrisArena\Storage\GameRepository;
use TetrisArena\Storage\ScoreRepository;

/**
 * HTTP API front-controller router with strict validation, rate limiting,
 * origin/auth checks, execution timeout, and non-leaky error handling.
 */
final class Router
{
    /** @var list<string> */
    private readonly array $allowedOrigins;

    private readonly ?string $apiKey;
    private readonly int $timeoutSeconds;

    /**
     * @param list<string> $allowedOrigins Empty list allows same-origin / non-browser requests and echoes no wildcard CORS.
     */
    public function __construct(
        private readonly GameRepository $games,
        private readonly ScoreRepository $scores,
        private readonly ?RateLimiter $rateLimiter = null,
        array $allowedOrigins = [],
        ?string $apiKey = null,
        int $timeoutSeconds = 5,
    ) {
        $this->allowedOrigins = $allowedOrigins;
        $this->apiKey = $apiKey !== '' ? $apiKey : null;
        $this->timeoutSeconds = max(1, $timeoutSeconds);
    }

    public function handle(Request $request): Response
    {
        if (function_exists('set_time_limit')) {
            @set_time_limit($this->timeoutSeconds);
        }

        $extraHeaders = [];

        try {
            $extraHeaders = $this->applyOriginPolicy($request);

            if ($request->method === 'OPTIONS') {
                return Response::json(204, [], $extraHeaders);
            }

            $this->enforceAuth($request);
            $this->enforceRateLimit($request);

            return $this->dispatch($request, $extraHeaders);
        } catch (ApiException $e) {
            $headers = array_merge($extraHeaders, $e->headers);
            if ($e->statusCode === 429 && !isset($headers['Retry-After'])) {
                $headers['Retry-After'] = '60';
            }
            return Response::error($e->statusCode, $e->errorCode, $e->getMessage(), $headers);
        } catch (\Throwable) {
            return Response::error(500, 'INTERNAL_ERROR', 'An internal error occurred.', $extraHeaders);
        }
    }

    /**
     * @return array<string, string>
     */
    private function applyOriginPolicy(Request $request): array
    {
        $origin = $request->header('origin');
        if ($origin === null || $origin === '') {
            return [];
        }

        if ($this->allowedOrigins === []) {
            throw new ApiException(403, 'ORIGIN_FORBIDDEN', 'Cross-origin requests are not permitted.');
        }

        if (!in_array($origin, $this->allowedOrigins, true)) {
            throw new ApiException(403, 'ORIGIN_FORBIDDEN', 'Origin is not permitted.');
        }

        return [
            'Access-Control-Allow-Origin' => $origin,
            'Access-Control-Allow-Methods' => 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers' => 'Content-Type, Authorization, X-API-Key',
            'Vary' => 'Origin',
        ];
    }

    private function enforceAuth(Request $request): void
    {
        if ($this->apiKey === null) {
            return;
        }

        $provided = $request->header('x-api-key');
        if ($provided === null) {
            $auth = $request->header('authorization') ?? '';
            if (str_starts_with($auth, 'Bearer ')) {
                $provided = substr($auth, 7);
            }
        }

        if ($provided === null || !hash_equals($this->apiKey, $provided)) {
            throw new ApiException(401, 'UNAUTHORIZED', 'Valid API credentials are required.');
        }
    }

    private function enforceRateLimit(Request $request): void
    {
        if ($this->rateLimiter === null) {
            return;
        }

        if (!$this->rateLimiter->consume($request->clientIp)) {
            throw new ApiException(429, 'RATE_LIMIT_EXCEEDED', 'Too many requests; please retry shortly.');
        }
    }

    /**
     * @param array<string, string> $headers
     */
    private function dispatch(Request $request, array $headers): Response
    {
        $path = '/' . trim($request->path, '/');
        if ($path === '/') {
            return Response::json(200, ['service' => 'tetris-arena-php', 'status' => 'ok'], $headers);
        }

        if ($path === '/api/health') {
            $this->requireMethod($request, ['GET'], $headers);
            return Response::json(200, ['status' => 'ok'], $headers);
        }

        if ($path === '/api/game') {
            $this->requireMethod($request, ['POST'], $headers);
            return $this->createGame($request, $headers);
        }

        if (preg_match('#^/api/game/([^/]+)$#', $path, $matches) === 1) {
            $this->requireMethod($request, ['GET'], $headers);
            return $this->getGame($matches[1], $headers);
        }

        if (preg_match('#^/api/game/([^/]+)/(move|rotate|drop)$#', $path, $matches) === 1) {
            $this->requireMethod($request, ['POST'], $headers);
            return $this->actOnGame($matches[1], $matches[2], $request, $headers);
        }

        if ($path === '/api/scores') {
            $this->requireMethod($request, ['GET', 'POST'], $headers);
            return $request->method === 'POST'
                ? $this->createScore($request, $headers)
                : $this->listScores($request, $headers);
        }

        throw new ApiException(404, 'NOT_FOUND', 'Endpoint not found.');
    }

    /**
     * @param list<string> $allowed
     * @param array<string, string> $headers
     */
    private function requireMethod(Request $request, array $allowed, array $headers): void
    {
        if (!in_array($request->method, $allowed, true)) {
            $allowHeader = implode(', ', $allowed);
            throw new ApiException(
                405,
                'METHOD_NOT_ALLOWED',
                "Method {$request->method} is not allowed; allowed: {$allowHeader}.",
                ['Allow' => $allowHeader],
            );
        }
    }

    private function requireJsonContentType(Request $request, bool $allowEmptyBody = false): void
    {
        if ($allowEmptyBody && trim($request->rawBody) === '') {
            return;
        }

        $contentType = strtolower((string) ($request->header('content-type') ?? ''));
        $mime = trim(explode(';', $contentType, 2)[0]);
        if ($mime !== 'application/json') {
            throw new ApiException(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json.');
        }
    }

    /**
     * @param array<string, string> $headers
     */
    private function createGame(Request $request, array $headers): Response
    {
        $this->requireJsonContentType($request, allowEmptyBody: true);
        if (trim($request->rawBody) !== '') {
            InputValidator::decodeJsonBody($request->rawBody, allowEmpty: true);
        }

        $id = InputValidator::generateUuidV4();
        $game = new TetrisGame();
        $this->games->create($id, $game);

        return Response::json(201, $game->toPublicArray($id), $headers);
    }

    /**
     * @param array<string, string> $headers
     */
    private function getGame(string $rawId, array $headers): Response
    {
        $id = InputValidator::validateUuid($rawId, 'gameId');
        $game = $this->games->find($id);
        if ($game === null) {
            throw new ApiException(404, 'GAME_NOT_FOUND', 'Game not found.');
        }

        return Response::json(200, $game->toPublicArray($id), $headers);
    }

    /**
     * @param array<string, string> $headers
     */
    private function actOnGame(string $rawId, string $action, Request $request, array $headers): Response
    {
        $id = InputValidator::validateUuid($rawId, 'gameId');
        $allowEmpty = $action !== 'move';
        $this->requireJsonContentType($request, allowEmptyBody: $allowEmpty);
        $body = InputValidator::decodeJsonBody($request->rawBody, allowEmpty: $allowEmpty);

        $game = $this->games->find($id);
        if ($game === null) {
            throw new ApiException(404, 'GAME_NOT_FOUND', 'Game not found.');
        }

        if ($game->getStatus() !== GameStatus::Active) {
            throw new ApiException(409, 'GAME_OVER', 'Cannot perform actions on a finished game.');
        }

        $meta = [];
        if ($action === 'move') {
            $direction = InputValidator::validateMoveDirection($body['direction'] ?? null);
            $meta['moved'] = $game->move($direction);
        } elseif ($action === 'rotate') {
            $direction = InputValidator::validateRotationDirection($body['direction'] ?? null);
            $meta['rotated'] = $game->rotate($direction);
        } else {
            $dropType = InputValidator::validateDropType($body['type'] ?? null);
            if ($dropType === 'soft') {
                $moved = $game->move(MoveDirection::Down);
                $meta['droppedRows'] = $moved ? 1 : 0;
            } else {
                $meta['droppedRows'] = $game->hardDrop();
            }
        }

        $this->games->save($id, $game);

        return Response::json(200, array_merge($meta, $game->toPublicArray($id)), $headers);
    }

    /**
     * @param array<string, string> $headers
     */
    private function createScore(Request $request, array $headers): Response
    {
        $this->requireJsonContentType($request);
        $body = InputValidator::decodeJsonBody($request->rawBody);

        $playerName = InputValidator::validatePlayerName($body['playerName'] ?? null);
        $score = InputValidator::validateIntRange($body['score'] ?? null, 'score', 0, InputValidator::MAX_SCORE);
        $lines = InputValidator::validateIntRange($body['lines'] ?? null, 'lines', 0, InputValidator::MAX_LINES);
        $level = InputValidator::validateIntRange($body['level'] ?? null, 'level', 1, InputValidator::MAX_LEVEL);

        $gameId = null;
        if (array_key_exists('gameId', $body) && $body['gameId'] !== null) {
            if (!is_string($body['gameId'])) {
                throw new ApiException(422, 'INVALID_ID', 'gameId must be a UUID v4 string.');
            }
            $gameId = InputValidator::validateUuid($body['gameId'], 'gameId');
        }

        $record = $this->scores->create(
            id: InputValidator::generateUuidV4(),
            playerName: $playerName,
            score: $score,
            lines: $lines,
            level: $level,
            gameId: $gameId,
        );

        return Response::json(201, $record, $headers);
    }

    /**
     * @param array<string, string> $headers
     */
    private function listScores(Request $request, array $headers): Response
    {
        $limit = InputValidator::validateQueryLimit($request->query['limit'] ?? null, 10, 100);
        $rows = $this->scores->top($limit);

        return Response::json(200, [
            'scores' => $rows,
            'limit' => $limit,
        ], $headers);
    }
}
