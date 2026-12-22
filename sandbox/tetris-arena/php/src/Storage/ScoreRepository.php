<?php

declare(strict_types=1);

namespace TetrisArena\Storage;

use PDO;

/**
 * Persistence repository for leaderboard scores using strictly parameterized queries.
 */
final class ScoreRepository
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    /**
     * @return array{id: string, playerName: string, score: int, lines: int, level: int, gameId: string|null, createdAt: string}
     */
    public function create(
        string $id,
        string $playerName,
        int $score,
        int $lines,
        int $level,
        ?string $gameId = null,
    ): array {
        $createdAt = gmdate('c');

        $stmt = $this->pdo->prepare(
            'INSERT INTO scores (id, player_name, score, lines, level, game_id, created_at)
             VALUES (:id, :player_name, :score, :lines, :level, :game_id, :created_at)'
        );
        $stmt->bindValue(':id', $id, PDO::PARAM_STR);
        $stmt->bindValue(':player_name', $playerName, PDO::PARAM_STR);
        $stmt->bindValue(':score', $score, PDO::PARAM_INT);
        $stmt->bindValue(':lines', $lines, PDO::PARAM_INT);
        $stmt->bindValue(':level', $level, PDO::PARAM_INT);
        $stmt->bindValue(':game_id', $gameId, $gameId === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
        $stmt->bindValue(':created_at', $createdAt, PDO::PARAM_STR);
        $stmt->execute();

        return [
            'id' => $id,
            'playerName' => $playerName,
            'score' => $score,
            'lines' => $lines,
            'level' => $level,
            'gameId' => $gameId,
            'createdAt' => $createdAt,
        ];
    }

    /**
     * @return list<array{id: string, playerName: string, score: int, lines: int, level: int, gameId: string|null, createdAt: string}>
     */
    public function top(int $limit = 10): array
    {
        $boundedLimit = max(1, min(100, $limit));

        $stmt = $this->pdo->prepare(
            'SELECT id, player_name, score, lines, level, game_id, created_at
             FROM scores
             ORDER BY score DESC, lines DESC, created_at ASC
             LIMIT :limit'
        );
        $stmt->bindValue(':limit', $boundedLimit, PDO::PARAM_INT);
        $stmt->execute();

        $rows = $stmt->fetchAll();
        $result = [];
        foreach ($rows as $row) {
            $result[] = [
                'id' => (string) $row['id'],
                'playerName' => (string) $row['player_name'],
                'score' => (int) $row['score'],
                'lines' => (int) $row['lines'],
                'level' => (int) $row['level'],
                'gameId' => $row['game_id'] !== null ? (string) $row['game_id'] : null,
                'createdAt' => (string) $row['created_at'],
            ];
        }

        return $result;
    }
}
