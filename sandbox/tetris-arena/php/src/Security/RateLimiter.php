<?php

declare(strict_types=1);

namespace TetrisArena\Security;

use PDO;

/**
 * SQLite-backed sliding-window rate limiter keyed by client IP/identifier.
 */
final class RateLimiter
{
    public function __construct(
        private readonly PDO $pdo,
        private readonly int $maxRequests = 120,
        private readonly int $windowSeconds = 60,
    ) {
    }

    /**
     * Records a hit for the key and returns whether the request is allowed.
     */
    public function consume(string $clientKey): bool
    {
        $now = time();
        $windowStart = $now - $this->windowSeconds;
        $hash = hash('sha256', $clientKey);

        // Clean expired entries for this key and count current window atomically.
        $this->pdo->beginTransaction();
        try {
            $prune = $this->pdo->prepare(
                'DELETE FROM rate_limits WHERE client_hash = :hash AND ts <= :cutoff'
            );
            $prune->bindValue(':hash', $hash, PDO::PARAM_STR);
            $prune->bindValue(':cutoff', $windowStart, PDO::PARAM_INT);
            $prune->execute();

            $countStmt = $this->pdo->prepare(
                'SELECT COUNT(*) FROM rate_limits WHERE client_hash = :hash'
            );
            $countStmt->bindValue(':hash', $hash, PDO::PARAM_STR);
            $countStmt->execute();
            $count = (int) $countStmt->fetchColumn();

            if ($count >= $this->maxRequests) {
                $this->pdo->commit();
                return false;
            }

            $insert = $this->pdo->prepare(
                'INSERT INTO rate_limits (client_hash, ts) VALUES (:hash, :ts)'
            );
            $insert->bindValue(':hash', $hash, PDO::PARAM_STR);
            $insert->bindValue(':ts', $now, PDO::PARAM_INT);
            $insert->execute();

            $this->pdo->commit();
            return true;
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }
}
