<?php

declare(strict_types=1);

use TetrisArena\Autoloader;
use TetrisArena\Http\Request;
use TetrisArena\Http\Response;
use TetrisArena\Http\Router;
use TetrisArena\Security\RateLimiter;
use TetrisArena\Storage\Database;
use TetrisArena\Storage\GameRepository;
use TetrisArena\Storage\ScoreRepository;

ini_set('display_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);
set_time_limit(5);

require_once dirname(__DIR__) . '/src/Autoloader.php';
Autoloader::register(dirname(__DIR__) . '/src');

try {
    $dataDir = dirname(__DIR__) . '/data';
    if (!is_dir($dataDir)) {
        mkdir($dataDir, 0750, true);
    }

    $dsn = getenv('TETRIS_DB_DSN') ?: ('sqlite:' . $dataDir . '/tetris.sqlite');
    $pdo = Database::connect($dsn);

    $allowedOriginsRaw = getenv('TETRIS_ALLOWED_ORIGINS') ?: '';
    $allowedOrigins = $allowedOriginsRaw !== ''
        ? array_values(array_filter(array_map('trim', explode(',', $allowedOriginsRaw))))
        : [];

    $apiKey = getenv('TETRIS_API_KEY') ?: null;

    $router = new Router(
        games: new GameRepository($pdo),
        scores: new ScoreRepository($pdo),
        rateLimiter: new RateLimiter($pdo, maxRequests: 120, windowSeconds: 60),
        allowedOrigins: $allowedOrigins,
        apiKey: $apiKey,
        timeoutSeconds: 5,
    );

    $response = $router->handle(Request::fromGlobals());
    $response->send();
} catch (\Throwable) {
    Response::error(500, 'INTERNAL_ERROR', 'An internal error occurred.')->send();
}
