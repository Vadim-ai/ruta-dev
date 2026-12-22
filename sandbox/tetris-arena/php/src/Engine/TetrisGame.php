<?php

declare(strict_types=1);

namespace TetrisArena\Engine;

/**
 * Core 10x20 Tetris game engine implementing SRS rotation, wall kicks,
 * line clearing, scoring, level progression, and game-over detection.
 */
final class TetrisGame
{
    public const BOARD_WIDTH = 10;
    public const BOARD_HEIGHT = 20;

    private const SOFT_DROP_POINTS = 1;
    private const HARD_DROP_POINTS = 2;

    /** @var array<int, array<int, string|null>> */
    private array $board;

    private ?ActivePiece $activePiece;
    private PieceBag $bag;
    private int $score;
    private int $lines;
    private int $level;
    private GameStatus $status;
    private int $lastLinesCleared = 0;

    /**
     * @param array<int, array<int, string|null>>|null $board
     */
    public function __construct(
        ?PieceBag $bag = null,
        ?array $board = null,
        ?ActivePiece $activePiece = null,
        int $score = 0,
        int $lines = 0,
        int $level = 1,
        GameStatus $status = GameStatus::Active,
    ) {
        $this->bag = $bag ?? new PieceBag();
        $this->board = $board ?? self::createEmptyBoard();
        $this->score = max(0, $score);
        $this->lines = max(0, $lines);
        $this->level = max(1, $level);
        $this->status = $status;

        if ($activePiece !== null) {
            $this->activePiece = $activePiece;
        } elseif ($this->status === GameStatus::Active) {
            $this->spawnNextPiece();
        } else {
            $this->activePiece = null;
        }
    }

    public static function newSeeded(int $seed): self
    {
        return new self(new PieceBag(null, $seed));
    }

    /**
     * @return array<int, array<int, string|null>>
     */
    public static function createEmptyBoard(): array
    {
        $row = array_fill(0, self::BOARD_WIDTH, null);
        return array_fill(0, self::BOARD_HEIGHT, $row);
    }

    /**
     * Moves the active piece left, right, or down (soft drop).
     * Soft drop awards 1 point per cell descended and locks when blocked.
     */
    public function move(MoveDirection $direction): bool
    {
        if ($this->status !== GameStatus::Active || $this->activePiece === null) {
            return false;
        }

        $this->lastLinesCleared = 0;

        [$dx, $dy] = match ($direction) {
            MoveDirection::Left => [-1, 0],
            MoveDirection::Right => [1, 0],
            MoveDirection::Down => [0, 1],
        };

        $candidate = $this->activePiece->translated($dx, $dy);
        if ($this->canPlace($candidate)) {
            $this->activePiece = $candidate;
            if ($direction === MoveDirection::Down) {
                $this->score += self::SOFT_DROP_POINTS;
            }
            return true;
        }

        if ($direction === MoveDirection::Down) {
            $this->lockAndAdvance();
            return true;
        }

        return false;
    }

    /**
     * Advances gravity by 1 row without soft-drop points; locks if blocked.
     */
    public function tick(): bool
    {
        if ($this->status !== GameStatus::Active || $this->activePiece === null) {
            return false;
        }

        $this->lastLinesCleared = 0;
        $candidate = $this->activePiece->translated(0, 1);

        if ($this->canPlace($candidate)) {
            $this->activePiece = $candidate;
            return true;
        }

        $this->lockAndAdvance();
        return true;
    }

    /**
     * Drops the active piece straight down until collision, awarding 2 pts/cell, and locks it.
     */
    public function hardDrop(): int
    {
        if ($this->status !== GameStatus::Active || $this->activePiece === null) {
            return 0;
        }

        $this->lastLinesCleared = 0;
        $dropped = 0;

        while ($dropped < self::BOARD_HEIGHT) {
            $candidate = $this->activePiece->translated(0, 1);
            if (!$this->canPlace($candidate)) {
                break;
            }
            $this->activePiece = $candidate;
            $dropped++;
        }

        $this->score += $dropped * self::HARD_DROP_POINTS;
        $this->lockAndAdvance();

        return $dropped;
    }

    /**
     * Rotates the active piece clockwise or counter-clockwise using SRS wall kicks.
     */
    public function rotate(RotationDirection $direction = RotationDirection::Clockwise): bool
    {
        if ($this->status !== GameStatus::Active || $this->activePiece === null) {
            return false;
        }

        $this->lastLinesCleared = 0;
        $kicks = $this->activePiece->type->wallKicks($this->activePiece->rotation, $direction);

        foreach ($kicks as [$dx, $dy]) {
            $candidate = $this->activePiece->rotated($direction, $dx, $dy);
            if ($this->canPlace($candidate)) {
                $this->activePiece = $candidate;
                return true;
            }
        }

        return false;
    }

    public function getGhostY(): ?int
    {
        if ($this->status !== GameStatus::Active || $this->activePiece === null) {
            return null;
        }

        $probe = $this->activePiece;
        $steps = 0;
        while ($steps < self::BOARD_HEIGHT) {
            $next = $probe->translated(0, 1);
            if (!$this->canPlace($next)) {
                break;
            }
            $probe = $next;
            $steps++;
        }

        return $probe->y;
    }

    public function getScore(): int
    {
        return $this->score;
    }

    public function getLines(): int
    {
        return $this->lines;
    }

    public function getLevel(): int
    {
        return $this->level;
    }

    public function getStatus(): GameStatus
    {
        return $this->status;
    }

    public function getActivePiece(): ?ActivePiece
    {
        return $this->activePiece;
    }

    public function getNextPiece(): TetrominoType
    {
        return $this->bag->peek();
    }

    public function getLastLinesCleared(): int
    {
        return $this->lastLinesCleared;
    }

    /**
     * @return array<int, array<int, string|null>>
     */
    public function getBoard(): array
    {
        return $this->board;
    }

    /**
     * Returns board with the active piece overlaid for rendering.
     *
     * @return array<int, array<int, string|null>>
     */
    public function getRenderedBoard(): array
    {
        $grid = $this->board;
        if ($this->activePiece !== null) {
            foreach ($this->activePiece->boardCells() as [$x, $y]) {
                if ($x >= 0 && $x < self::BOARD_WIDTH && $y >= 0 && $y < self::BOARD_HEIGHT) {
                    $grid[$y][$x] = $this->activePiece->type->value;
                }
            }
        }

        return $grid;
    }

    /**
     * Serializes public game state for API responses.
     *
     * @return array<string, mixed>
     */
    public function toPublicArray(string $id): array
    {
        return [
            'id' => $id,
            'status' => $this->status->value,
            'width' => self::BOARD_WIDTH,
            'height' => self::BOARD_HEIGHT,
            'score' => $this->score,
            'lines' => $this->lines,
            'level' => $this->level,
            'lastLinesCleared' => $this->lastLinesCleared,
            'activePiece' => $this->activePiece?->toArray(),
            'ghostY' => $this->getGhostY(),
            'nextPiece' => $this->bag->peek()->value,
            'board' => $this->board,
            'renderedBoard' => $this->getRenderedBoard(),
        ];
    }

    /**
     * Full internal serialization for persistence.
     *
     * @return array<string, mixed>
     */
    public function toStorageArray(): array
    {
        return [
            'board' => $this->board,
            'activePiece' => $this->activePiece?->toArray(),
            'bag' => $this->bag->toArray(),
            'score' => $this->score,
            'lines' => $this->lines,
            'level' => $this->level,
            'status' => $this->status->value,
        ];
    }

    /**
     * Restores a game from persisted storage array.
     *
     * @param array<string, mixed> $data
     */
    public static function fromStorageArray(array $data): self
    {
        $rawBoard = $data['board'] ?? null;
        if (!is_array($rawBoard) || count($rawBoard) !== self::BOARD_HEIGHT) {
            throw new \InvalidArgumentException('Invalid persisted board height.');
        }

        $board = [];
        for ($y = 0; $y < self::BOARD_HEIGHT; $y++) {
            $rawRow = $rawBoard[$y] ?? null;
            if (!is_array($rawRow) || count($rawRow) !== self::BOARD_WIDTH) {
                throw new \InvalidArgumentException('Invalid persisted board width.');
            }
            $row = [];
            for ($x = 0; $x < self::BOARD_WIDTH; $x++) {
                $cell = $rawRow[$x] ?? null;
                if ($cell === null) {
                    $row[] = null;
                } else {
                    $row[] = TetrominoType::from((string) $cell)->value;
                }
            }
            $board[] = $row;
        }

        $bag = is_array($data['bag'] ?? null)
            ? PieceBag::fromArray($data['bag'])
            : new PieceBag();

        $activePiece = is_array($data['activePiece'] ?? null)
            ? ActivePiece::fromArray($data['activePiece'])
            : null;

        $status = GameStatus::from((string) ($data['status'] ?? GameStatus::Active->value));

        return new self(
            bag: $bag,
            board: $board,
            activePiece: $activePiece,
            score: (int) ($data['score'] ?? 0),
            lines: (int) ($data['lines'] ?? 0),
            level: (int) ($data['level'] ?? 1),
            status: $status,
        );
    }

    private function canPlace(ActivePiece $piece): bool
    {
        foreach ($piece->boardCells() as [$x, $y]) {
            if ($x < 0 || $x >= self::BOARD_WIDTH || $y < 0 || $y >= self::BOARD_HEIGHT) {
                return false;
            }
            if ($this->board[$y][$x] !== null) {
                return false;
            }
        }

        return true;
    }

    private function lockAndAdvance(): void
    {
        if ($this->activePiece === null) {
            return;
        }

        foreach ($this->activePiece->boardCells() as [$x, $y]) {
            if ($x >= 0 && $x < self::BOARD_WIDTH && $y >= 0 && $y < self::BOARD_HEIGHT) {
                $this->board[$y][$x] = $this->activePiece->type->value;
            }
        }

        $cleared = $this->clearFullLines();
        $this->lastLinesCleared = $cleared;

        if ($cleared > 0) {
            $basePoints = match ($cleared) {
                1 => 100,
                2 => 300,
                3 => 500,
                4 => 800,
                default => 800 + (($cleared - 4) * 200),
            };
            $this->score += $basePoints * $this->level;
            $this->lines += $cleared;
            $this->level = intdiv($this->lines, 10) + 1;
        }

        $this->spawnNextPiece();
    }

    private function clearFullLines(): int
    {
        $remaining = [];
        $cleared = 0;

        for ($y = 0; $y < self::BOARD_HEIGHT; $y++) {
            $isFull = true;
            for ($x = 0; $x < self::BOARD_WIDTH; $x++) {
                if ($this->board[$y][$x] === null) {
                    $isFull = false;
                    break;
                }
            }

            if ($isFull) {
                $cleared++;
            } else {
                $remaining[] = $this->board[$y];
            }
        }

        if ($cleared > 0) {
            $emptyRow = array_fill(0, self::BOARD_WIDTH, null);
            $newTop = array_fill(0, $cleared, $emptyRow);
            $this->board = array_merge($newTop, $remaining);
        }

        return $cleared;
    }

    private function spawnNextPiece(): void
    {
        $nextType = $this->bag->next();
        $spawned = ActivePiece::spawn($nextType);

        if (!$this->canPlace($spawned)) {
            $this->activePiece = null;
            $this->status = GameStatus::GameOver;
            return;
        }

        $this->activePiece = $spawned;
    }
}
