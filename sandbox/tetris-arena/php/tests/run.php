<?php

declare(strict_types=1);

use TetrisArena\Autoloader;
use TetrisArena\Engine\ActivePiece;
use TetrisArena\Engine\GameStatus;
use TetrisArena\Engine\MoveDirection;
use TetrisArena\Engine\PieceBag;
use TetrisArena\Engine\RotationDirection;
use TetrisArena\Engine\TetrisGame;
use TetrisArena\Engine\TetrominoType;
use TetrisArena\Http\ApiException;
use TetrisArena\Http\Request;
use TetrisArena\Http\Router;
use TetrisArena\Security\InputValidator;
use TetrisArena\Security\RateLimiter;
use TetrisArena\Storage\Database;
use TetrisArena\Storage\GameRepository;
use TetrisArena\Storage\ScoreRepository;

require_once dirname(__DIR__) . '/src/Autoloader.php';
Autoloader::register(dirname(__DIR__) . '/src');

final class TestRunner
{
    private int $passed = 0;
    private int $failed = 0;

    public function assertTrue(bool $condition, string $label): void
    {
        if ($condition) {
            $this->passed++;
            return;
        }
        $this->failed++;
        fwrite(STDERR, "[FAIL] {$label}\n");
    }

    public function assertSame(mixed $expected, mixed $actual, string $label): void
    {
        if ($expected === $actual) {
            $this->passed++;
            return;
        }
        $this->failed++;
        $expStr = var_export($expected, true);
        $actStr = var_export($actual, true);
        fwrite(STDERR, "[FAIL] {$label}: expected {$expStr}, got {$actStr}\n");
    }

    public function assertThrows(string $exceptionClass, callable $fn, string $label): ?\Throwable
    {
        try {
            $fn();
        } catch (\Throwable $e) {
            if ($e instanceof $exceptionClass) {
                $this->passed++;
                return $e;
            }
            $this->failed++;
            fwrite(STDERR, "[FAIL] {$label}: expected {$exceptionClass}, got " . $e::class . "\n");
            return null;
        }

        $this->failed++;
        fwrite(STDERR, "[FAIL] {$label}: expected {$exceptionClass} to be thrown\n");
        return null;
    }

    public function summary(): int
    {
        $total = $this->passed + $this->failed;
        fwrite(STDOUT, "Tests: {$total}, Passed: {$this->passed}, Failed: {$this->failed}\n");
        return $this->failed === 0 ? 0 : 1;
    }
}

$t = new TestRunner();

// -----------------------------------------------------------------------------
// 1. Engine: Board dimensions, Tetrominoes, and 7-bag randomizer
// -----------------------------------------------------------------------------
$game = TetrisGame::newSeeded(42);
$board = $game->getBoard();
$t->assertSame(20, count($board), 'Board has 20 rows');
$t->assertSame(10, count($board[0]), 'Board has 10 columns');
$t->assertSame(GameStatus::Active, $game->getStatus(), 'New game starts active');
$t->assertSame(1, $game->getLevel(), 'New game starts at level 1');

foreach (TetrominoType::cases() as $type) {
    for ($rot = 0; $rot < 4; $rot++) {
        $cells = $type->cells($rot);
        $t->assertSame(4, count($cells), "{$type->value} rot {$rot} has 4 cells");
        $unique = [];
        foreach ($cells as [$cx, $cy]) {
            $unique["{$cx},{$cy}"] = true;
        }
        $t->assertSame(4, count($unique), "{$type->value} rot {$rot} cells are distinct");
    }
}

$bag = new PieceBag(null, 12345);
$seen = [];
for ($i = 0; $i < 7; $i++) {
    $seen[$bag->next()->value] = true;
}
$t->assertSame(7, count($seen), '7-bag deals all 7 distinct tetrominoes in first 7 draws');

// -----------------------------------------------------------------------------
// 2. Engine: Movement, boundary checks, soft drop, hard drop
// -----------------------------------------------------------------------------
$controlledBag = new PieceBag([TetrominoType::O, TetrominoType::T, TetrominoType::I]);
$moveGame = new TetrisGame(
    bag: $controlledBag,
    board: TetrisGame::createEmptyBoard(),
    activePiece: new ActivePiece(TetrominoType::O, 3, 0, 0),
);

// O piece occupies x+1..x+2 => at x=3 occupies cols 4..5.
$t->assertTrue($moveGame->move(MoveDirection::Left), 'Move left from x=3 succeeds');
$t->assertSame(2, $moveGame->getActivePiece()?->x, 'x is 2 after left');
$t->assertTrue($moveGame->move(MoveDirection::Left), 'Move left to x=1');
$t->assertTrue($moveGame->move(MoveDirection::Left), 'Move left to x=0');
$t->assertTrue($moveGame->move(MoveDirection::Left), 'Move left to x=-1 (O cells at cols 0..1)');
$t->assertTrue(!$moveGame->move(MoveDirection::Left), 'Cannot move past left wall');

$t->assertTrue($moveGame->move(MoveDirection::Down), 'Soft drop down succeeds');
$t->assertSame(1, $moveGame->getScore(), 'Soft drop awards 1 point');

$dropped = $moveGame->hardDrop();
$t->assertSame(17, $dropped, 'Hard drop descends remaining 17 rows (y=1 to y=18)');
// Score: 1 (soft) + 17*2 (hard) = 35
$t->assertSame(35, $moveGame->getScore(), 'Hard drop awards 2 pts per row');
$t->assertSame('O', $moveGame->getBoard()[19][0], 'Locked O piece occupies bottom row col 0');
$t->assertSame('O', $moveGame->getBoard()[19][1], 'Locked O piece occupies bottom row col 1');

// -----------------------------------------------------------------------------
// 3. Engine: Rotation & SRS wall kicks
// -----------------------------------------------------------------------------
$kickGame = new TetrisGame(
    bag: new PieceBag([TetrominoType::O, TetrominoType::T]),
    board: TetrisGame::createEmptyBoard(),
    activePiece: new ActivePiece(TetrominoType::I, -1, 5, 1), // Vertical I along x=1, rotate CCW/CW near left wall
);
$t->assertTrue($kickGame->rotate(RotationDirection::Clockwise), 'I piece rotates CW with wall kick near left wall');
$t->assertSame(2, $kickGame->getActivePiece()?->rotation, 'Rotation state advanced to 2');
$t->assertTrue(($kickGame->getActivePiece()?->x ?? -99) >= 0, 'Wall kick pushed piece inside board');

$ccwGame = new TetrisGame(
    bag: new PieceBag([TetrominoType::O, TetrominoType::T]),
    board: TetrisGame::createEmptyBoard(),
    activePiece: new ActivePiece(TetrominoType::T, 4, 5, 0),
);
$t->assertTrue($ccwGame->rotate(RotationDirection::CounterClockwise), 'T piece rotates CCW');
$t->assertSame(3, $ccwGame->getActivePiece()?->rotation, 'CCW from 0 goes to 3');

// -----------------------------------------------------------------------------
// 4. Engine: Line clearing (1, 2, 3, 4 lines), scoring, level progression
// -----------------------------------------------------------------------------
// Test 4-line clear (Tetris) with vertical I piece at col 9.
$tetrisBoard = TetrisGame::createEmptyBoard();
for ($y = 16; $y < 20; $y++) {
    for ($x = 0; $x < 9; $x++) {
        $tetrisBoard[$y][$x] = 'J';
    }
}
$tetrisGame = new TetrisGame(
    bag: new PieceBag([TetrominoType::O, TetrominoType::T]),
    board: $tetrisBoard,
    activePiece: new ActivePiece(TetrominoType::I, 7, 0, 1), // cells at x=9, y=0..3
);
$droppedRows = $tetrisGame->hardDrop(); // drops 16 rows -> y=16..19 at x=9
$t->assertSame(16, $droppedRows, 'I piece drops 16 rows to complete 4 lines');
$t->assertSame(4, $tetrisGame->getLines(), '4 lines cleared');
$t->assertSame(4, $tetrisGame->getLastLinesCleared(), 'lastLinesCleared reports 4');
// Score: 16*2 (32) + 800 * 1 = 832
$t->assertSame(832, $tetrisGame->getScore(), 'Tetris clear awards 800*level + hard drop pts');
for ($x = 0; $x < 10; $x++) {
    $t->assertSame(null, $tetrisGame->getBoard()[19][$x], 'Bottom row is empty after clearing 4 full lines');
}

// Test level progression across 10 lines -> level 2 and 2-line clear at level 2.
$lvlBoard = TetrisGame::createEmptyBoard();
for ($y = 18; $y < 20; $y++) {
    for ($x = 0; $x < 8; $x++) {
        $lvlBoard[$y][$x] = 'L';
    }
}
$lvlGame = new TetrisGame(
    bag: new PieceBag([TetrominoType::I, TetrominoType::T]),
    board: $lvlBoard,
    activePiece: new ActivePiece(TetrominoType::O, 7, 17, 0), // O at x=8..9, y=17..18 -> drops 1 row to y=18..19
    score: 1000,
    lines: 8,
    level: 1,
);
$lvlGame->hardDrop(); // 1*2 + 300*1 = 302 => lines=10, level=2
$t->assertSame(10, $lvlGame->getLines(), 'Lines reached 10');
$t->assertSame(2, $lvlGame->getLevel(), 'Level advanced to 2 at 10 lines');
$t->assertSame(1302, $lvlGame->getScore(), 'Score updated with 2-line clear at level 1');

// Test 1-line clear at level 2 => +200.
$lvl2Board = TetrisGame::createEmptyBoard();
for ($x = 0; $x < 9; $x++) {
    $lvl2Board[19][$x] = 'S';
}
$lvl2Game = new TetrisGame(
    bag: new PieceBag([TetrominoType::T, TetrominoType::Z]),
    board: $lvl2Board,
    activePiece: new ActivePiece(TetrominoType::I, 7, 16, 1), // x=9, y=16..19 -> 0 rows drop, locks immediately
    score: 0,
    lines: 10,
    level: 2,
);
$lvl2Game->hardDrop();
$t->assertSame(11, $lvl2Game->getLines(), '1 line cleared at level 2');
$t->assertSame(200, $lvl2Game->getScore(), '1 line at level 2 awards 200 points');

// -----------------------------------------------------------------------------
// 5. Engine: Game Over detection
// -----------------------------------------------------------------------------
$fullTopBoard = TetrisGame::createEmptyBoard();
$fullTopBoard[0][4] = 'T';
$fullTopBoard[1][4] = 'T';
$goGame = new TetrisGame(
    bag: new PieceBag([TetrominoType::O, TetrominoType::T]),
    board: $fullTopBoard,
    activePiece: new ActivePiece(TetrominoType::O, 0, 18, 0),
);
$goGame->hardDrop();
$t->assertSame(GameStatus::GameOver, $goGame->getStatus(), 'Game detects game_over when spawn collides');
$t->assertTrue(!$goGame->move(MoveDirection::Left), 'Moves rejected after game over');
$t->assertSame(0, $goGame->hardDrop(), 'Hard drop returns 0 after game over');

// -----------------------------------------------------------------------------
// 6. Security: InputValidator, XSS, SQLi, JSON body limits
// -----------------------------------------------------------------------------
$validUuid = InputValidator::generateUuidV4();
$t->assertSame($validUuid, InputValidator::validateUuid($validUuid), 'Generated UUID v4 validates');

$t->assertThrows(ApiException::class, static function (): void {
    InputValidator::validateUuid("1234' OR '1'='1");
}, 'SQLi UUID rejected');

$t->assertThrows(ApiException::class, static function (): void {
    InputValidator::validatePlayerName('<script>alert(1)</script>');
}, 'XSS playerName rejected');

$t->assertThrows(ApiException::class, static function (): void {
    InputValidator::validatePlayerName("Alice'; DROP TABLE scores; --");
}, 'SQLi playerName rejected');

$t->assertSame('&lt;b&gt;Test&lt;/b&gt;', InputValidator::escapeHtml('<b>Test</b>'), 'escapeHtml escapes tags');

$oversized = str_repeat('a', InputValidator::MAX_BODY_BYTES + 10);
$oversizeErr = $t->assertThrows(ApiException::class, static function () use ($oversized): void {
    InputValidator::decodeJsonBody($oversized);
}, 'Oversized JSON body rejected with ApiException');
$t->assertSame(413, $oversizeErr instanceof ApiException ? $oversizeErr->statusCode : 0, 'Oversized returns 413');

// -----------------------------------------------------------------------------
// 7. Integration: SQLite PDO + Repositories + HTTP Router
// -----------------------------------------------------------------------------
$pdo = Database::connect('sqlite::memory:');
$t->assertSame(false, $pdo->getAttribute(PDO::ATTR_EMULATE_PREPARES), 'PDO emulate prepares is disabled');

$gameRepo = new GameRepository($pdo);
$scoreRepo = new ScoreRepository($pdo);
$rateLimiter = new RateLimiter($pdo, maxRequests: 50, windowSeconds: 60);

$router = new Router(
    games: $gameRepo,
    scores: $scoreRepo,
    rateLimiter: $rateLimiter,
    allowedOrigins: ['https://tetris.local'],
    apiKey: null,
    timeoutSeconds: 5,
);

// Health & security headers
$healthRes = $router->handle(new Request('GET', '/api/health'));
$t->assertSame(200, $healthRes->statusCode, 'GET /api/health returns 200');
$t->assertSame('application/json; charset=utf-8', $healthRes->headers['Content-Type'], 'JSON UTF-8 header set');
$t->assertSame('nosniff', $healthRes->headers['X-Content-Type-Options'], 'nosniff header set');
$t->assertSame('DENY', $healthRes->headers['X-Frame-Options'], 'X-Frame-Options DENY set');

// Origin check
$badOriginRes = $router->handle(new Request('GET', '/api/health', [], ['origin' => 'https://evil.example']));
$t->assertSame(403, $badOriginRes->statusCode, 'Disallowed origin returns 403');

$goodOriginRes = $router->handle(new Request('GET', '/api/health', [], ['origin' => 'https://tetris.local']));
$t->assertSame(200, $goodOriginRes->statusCode, 'Allowed origin returns 200');
$t->assertSame('https://tetris.local', $goodOriginRes->headers['Access-Control-Allow-Origin'] ?? '', 'CORS header matches origin');

// Create game
$createRes = $router->handle(new Request('POST', '/api/game'));
$t->assertSame(201, $createRes->statusCode, 'POST /api/game returns 201');
$gameId = (string) ($createRes->body['id'] ?? '');
$t->assertTrue($gameId !== '', 'Created game has UUID id');

// Get game
$getRes = $router->handle(new Request('GET', "/api/game/{$gameId}"));
$t->assertSame(200, $getRes->statusCode, 'GET /api/game/{id} returns 200');
$t->assertSame(10, $getRes->body['width'] ?? 0, 'Game state reports width=10');
$t->assertSame(20, $getRes->body['height'] ?? 0, 'Game state reports height=20');

// Move, Rotate, Drop
$moveRes = $router->handle(new Request(
    'POST',
    "/api/game/{$gameId}/move",
    [],
    ['content-type' => 'application/json'],
    json_encode(['direction' => 'left'], JSON_THROW_ON_ERROR),
));
$t->assertSame(200, $moveRes->statusCode, 'POST /api/game/{id}/move returns 200');

$rotRes = $router->handle(new Request(
    'POST',
    "/api/game/{$gameId}/rotate",
    [],
    ['content-type' => 'application/json; charset=utf-8'],
    json_encode(['direction' => 'cw'], JSON_THROW_ON_ERROR),
));
$t->assertSame(200, $rotRes->statusCode, 'POST /api/game/{id}/rotate returns 200');

$dropRes = $router->handle(new Request(
    'POST',
    "/api/game/{$gameId}/drop",
    [],
    ['content-type' => 'application/json'],
    json_encode(['type' => 'hard'], JSON_THROW_ON_ERROR),
));
$t->assertSame(200, $dropRes->statusCode, 'POST /api/game/{id}/drop returns 200');
$t->assertTrue(($dropRes->body['score'] ?? 0) > 0, 'Hard drop increases persisted score');

// Leaderboard POST & GET
$score1 = $router->handle(new Request(
    'POST',
    '/api/scores',
    [],
    ['content-type' => 'application/json'],
    json_encode(['playerName' => 'Alice_1', 'score' => 1200, 'lines' => 12, 'level' => 2, 'gameId' => $gameId], JSON_THROW_ON_ERROR),
));
$t->assertSame(201, $score1->statusCode, 'POST /api/scores returns 201');

$score2 = $router->handle(new Request(
    'POST',
    '/api/scores',
    [],
    ['content-type' => 'application/json'],
    json_encode(['playerName' => 'Bob', 'score' => 4500, 'lines' => 30, 'level' => 4], JSON_THROW_ON_ERROR),
));
$t->assertSame(201, $score2->statusCode, 'Second score saved');

$scoresList = $router->handle(new Request('GET', '/api/scores', ['limit' => '5']));
$t->assertSame(200, $scoresList->statusCode, 'GET /api/scores returns 200');
$t->assertSame('Bob', $scoresList->body['scores'][0]['playerName'] ?? '', 'Top score is Bob');
$t->assertSame('Alice_1', $scoresList->body['scores'][1]['playerName'] ?? '', 'Second score is Alice_1');

// Validation & error cases
$badScore = $router->handle(new Request(
    'POST',
    '/api/scores',
    [],
    ['content-type' => 'application/json'],
    json_encode(['playerName' => '<img src=x onerror=alert(1)>', 'score' => 100, 'lines' => 1, 'level' => 1], JSON_THROW_ON_ERROR),
));
$t->assertSame(422, $badScore->statusCode, 'XSS in playerName rejected with 422');

$badMime = $router->handle(new Request(
    'POST',
    '/api/scores',
    [],
    ['content-type' => 'text/plain'],
    '{"playerName":"Test","score":10,"lines":1,"level":1}',
));
$t->assertSame(415, $badMime->statusCode, 'Non-JSON Content-Type rejected with 415');

$badMethod = $router->handle(new Request('DELETE', '/api/scores'));
$t->assertSame(405, $badMethod->statusCode, 'Unsupported method returns 405');

// Auth & Rate Limiter
$tightLimiter = new RateLimiter($pdo, maxRequests: 2, windowSeconds: 60);
$authRouter = new Router($gameRepo, $scoreRepo, $tightLimiter, [], 'secret-token-123');

$unauth = $authRouter->handle(new Request('GET', '/api/health', [], [], '', '10.0.0.9'));
$t->assertSame(401, $unauth->statusCode, 'Missing API key returns 401');

$authOk1 = $authRouter->handle(new Request('GET', '/api/health', [], ['x-api-key' => 'secret-token-123'], '', '10.0.0.9'));
$t->assertSame(200, $authOk1->statusCode, 'Valid API key request 1 returns 200');

$authOk2 = $authRouter->handle(new Request('GET', '/api/health', [], ['authorization' => 'Bearer secret-token-123'], '', '10.0.0.9'));
$t->assertSame(200, $authOk2->statusCode, 'Bearer API key request 2 returns 200');

$rateLimited = $authRouter->handle(new Request('GET', '/api/health', [], ['x-api-key' => 'secret-token-123'], '', '10.0.0.9'));
$t->assertSame(429, $rateLimited->statusCode, '3rd request exceeds rate limit and returns 429');

exit($t->summary());
