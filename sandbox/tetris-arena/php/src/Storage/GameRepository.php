<?php

declare(strict_types=1);

namespace TetrisArena\Storage;

use PDO;
use TetrisArena\Engine\TetrisGame;

/**
 * Persistence repository for active and finished Tetris games using prepared statements.
 */
final class GameRepository
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    public function create(string $id, TetrisGame $game): void
    {
        $now = gmdate('c');
        $stateJson = json_encode($game->toStorageArray(), JSON_THROW_ON_ERROR);

        $stmt = $this->pdo->prepare(
            'INSERT INTO games (id, state_json, status, score, lines, level, created_at, updated_at)
             VALUES (:id, :state_json, :status, :score, :lines, :level, :created_at, :updated_at)'
        );
        $stmt->bindValue(':id', $id, PDO::PARAM_STR);
        $stmt->bindValue(':state_json', $stateJson, PDO::PARAM_STR);
        $stmt->bindValue(':status', $game->getStatus()->value, PDO::PARAM_STR);
        $stmt->bindValue(':score', $game->getScore(), PDO::PARAM_INT);
        $stmt->bindValue(':lines', $game->getLines(), PDO::PARAM_INT);
        $stmt->bindValue(':level', $game->getLevel(), PDO::PARAM_INT);
        $stmt->bindValue(':created_at', $now, PDO::PARAM_STR);
        $stmt->bindValue(':updated_at', $now, PDO::PARAM_STR);
        $stmt->execute();
    }

    public function find(string $id): ?TetrisGame
    {
        $stmt = $this->pdo->prepare(
            'SELECT state_json FROM games WHERE id = :id LIMIT 1'
        );
        $stmt->bindValue(':id', $id, PDO::PARAM_STR);
        $stmt->execute();

        $row = $stmt->fetch();
        if (!is_array($row) || !is_string($row['state_json'] ?? null)) {
            return null;
        }

        $decoded = json_decode($row['state_json'], true, 32, JSON_THROW_ON_ERROR);
        if (!is_array($decoded)) {
            throw new \RuntimeException('Corrupted game state JSON.');
        }

        /** @var array<string, mixed> $decoded */
        return TetrisGame::fromStorageArray($decoded);
    }

    public function save(string $id, TetrisGame $game): void
    {
        $now = gmdate('c');
        $stateJson = json_encode($game->toStorageArray(), JSON_THROW_ON_ERROR);

        $stmt = $this->pdo->prepare(
            'UPDATE games
             SET state_json = :state_json,
                 status = :status,
                 score = :score,
                 lines = :lines,
                 level = :level,
                 updated_at = :updated_at
             WHERE id = :id'
        );
        $stmt->bindValue(':id', $id, PDO::PARAM_STR);
        $stmt->bindValue(':state_json', $stateJson, PDO::PARAM_STR);
        $stmt->bindValue(':status', $game->getStatus()->value, PDO::PARAM_STR);
        $stmt->bindValue(':score', $game->getScore(), PDO::PARAM_INT);
        $stmt->bindValue(':lines', $game->getLines(), PDO::PARAM_INT);
        $stmt->bindValue(':level', $game->getLevel(), PDO::PARAM_INT);
        $stmt->bindValue(':updated_at', $now, PDO::PARAM_STR);
        $stmt->execute();
    }
}
