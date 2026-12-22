<?php

declare(strict_types=1);

namespace TetrisArena\Http;

/**
 * Safe, typed HTTP API exception whose message is explicitly safe for client output.
 */
final class ApiException extends \RuntimeException
{
    /**
     * @param array<string, string> $headers
     */
    public function __construct(
        public readonly int $statusCode,
        public readonly string $errorCode,
        string $publicMessage,
        public readonly array $headers = [],
        ?\Throwable $previous = null,
    ) {
        parent::__construct($publicMessage, $statusCode, $previous);
    }
}
