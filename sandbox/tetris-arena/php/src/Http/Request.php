<?php

declare(strict_types=1);

namespace TetrisArena\Http;

use TetrisArena\Security\InputValidator;

/**
 * Immutable HTTP request value object.
 */
final class Request
{
    /**
     * @param array<string, string> $headers Lowercased header names
     * @param array<string, string> $query
     */
    public function __construct(
        public readonly string $method,
        public readonly string $path,
        public readonly array $query = [],
        public readonly array $headers = [],
        public readonly string $rawBody = '',
        public readonly string $clientIp = '127.0.0.1',
    ) {
    }

    public static function fromGlobals(): self
    {
        $method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
        $uri = (string) ($_SERVER['REQUEST_URI'] ?? '/');
        $parsedPath = parse_url($uri, PHP_URL_PATH);
        $path = is_string($parsedPath) && $parsedPath !== '' ? $parsedPath : '/';

        $headers = [];
        foreach ($_SERVER as $key => $value) {
            if (!is_string($value)) {
                continue;
            }
            if (str_starts_with($key, 'HTTP_')) {
                $name = strtolower(str_replace('_', '-', substr($key, 5)));
                $headers[$name] = $value;
            } elseif ($key === 'CONTENT_TYPE') {
                $headers['content-type'] = $value;
            } elseif ($key === 'CONTENT_LENGTH') {
                $headers['content-length'] = $value;
            }
        }

        $query = [];
        foreach ($_GET as $k => $v) {
            if (is_string($k) && is_scalar($v)) {
                $query[$k] = (string) $v;
            }
        }

        // Read bounded body (+1 byte to detect oversized payloads cleanly).
        $stream = fopen('php://input', 'rb');
        $rawBody = '';
        if ($stream !== false) {
            $chunk = stream_get_contents($stream, InputValidator::MAX_BODY_BYTES + 1);
            fclose($stream);
            $rawBody = is_string($chunk) ? $chunk : '';
        }

        $clientIp = (string) ($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1');

        return new self($method, $path, $query, $headers, $rawBody, $clientIp);
    }

    public function header(string $name): ?string
    {
        return $this->headers[strtolower($name)] ?? null;
    }
}
