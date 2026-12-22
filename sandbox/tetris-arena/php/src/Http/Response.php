<?php

declare(strict_types=1);

namespace TetrisArena\Http;

/**
 * JSON HTTP response with hardened security headers.
 */
final class Response
{
    /** @var array<string, string> */
    public readonly array $headers;

    /**
     * @param array<string, mixed> $body
     * @param array<string, string> $extraHeaders
     */
    public function __construct(
        public readonly int $statusCode,
        public readonly array $body,
        array $extraHeaders = [],
    ) {
        $defaults = [
            'Content-Type' => 'application/json; charset=utf-8',
            'X-Content-Type-Options' => 'nosniff',
            'X-Frame-Options' => 'DENY',
            'Content-Security-Policy' => "default-src 'none'",
            'Cache-Control' => 'no-store',
            'Referrer-Policy' => 'no-referrer',
        ];

        $this->headers = array_merge($defaults, $extraHeaders);
    }

    /**
     * @param array<string, mixed> $data
     * @param array<string, string> $headers
     */
    public static function json(int $statusCode, array $data, array $headers = []): self
    {
        return new self($statusCode, $data, $headers);
    }

    /**
     * @param array<string, string> $headers
     */
    public static function error(int $statusCode, string $code, string $message, array $headers = []): self
    {
        return new self($statusCode, [
            'error' => [
                'code' => $code,
                'message' => $message,
            ],
        ], $headers);
    }

    public function encodedBody(): string
    {
        if ($this->statusCode === 204) {
            return '';
        }

        return json_encode(
            $this->body,
            JSON_THROW_ON_ERROR | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT,
        );
    }

    public function send(): void
    {
        http_response_code($this->statusCode);
        foreach ($this->headers as $name => $value) {
            header("{$name}: {$value}");
        }
        $payload = $this->encodedBody();
        if ($payload !== '') {
            echo $payload;
        }
    }
}
