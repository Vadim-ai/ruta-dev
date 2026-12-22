<?php

declare(strict_types=1);

namespace TetrisArena\Security;

use TetrisArena\Engine\MoveDirection;
use TetrisArena\Engine\RotationDirection;
use TetrisArena\Http\ApiException;

/**
 * Strict input validation, JSON parsing, UUID checking, and XSS sanitization.
 */
final class InputValidator
{
    public const MAX_BODY_BYTES = 16384;
    public const MAX_JSON_DEPTH = 16;

    public const MAX_SCORE = 10_000_000;
    public const MAX_LINES = 100_000;
    public const MAX_LEVEL = 1_000;

    private const UUID_V4_PATTERN = '/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i';
    private const PLAYER_NAME_PATTERN = '/^[A-Za-z0-9 _.\-]{1,32}$/';

    public static function validateUuid(string $value, string $field = 'id'): string
    {
        $trimmed = trim($value);
        if (preg_match(self::UUID_V4_PATTERN, $trimmed) !== 1) {
            throw new ApiException(400, 'INVALID_ID', "Invalid {$field} format; expected UUID v4.");
        }

        return strtolower($trimmed);
    }

    public static function generateUuidV4(): string
    {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0F) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3F) | 0x80);

        $hex = bin2hex($bytes);
        return sprintf(
            '%s-%s-%s-%s-%s',
            substr($hex, 0, 8),
            substr($hex, 8, 4),
            substr($hex, 12, 4),
            substr($hex, 16, 4),
            substr($hex, 20, 12),
        );
    }

    /**
     * Parses a JSON object body with strict size, depth, and error handling.
     *
     * @return array<string, mixed>
     */
    public static function decodeJsonBody(string $rawBody, bool $allowEmpty = false): array
    {
        if (strlen($rawBody) > self::MAX_BODY_BYTES) {
            throw new ApiException(413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds maximum allowed size.');
        }

        $trimmed = trim($rawBody);
        if ($trimmed === '') {
            if ($allowEmpty) {
                return [];
            }
            throw new ApiException(400, 'EMPTY_BODY', 'JSON request body is required.');
        }

        try {
            $decoded = json_decode($trimmed, true, self::MAX_JSON_DEPTH, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw new ApiException(400, 'INVALID_JSON', 'Malformed JSON request body.');
        }

        if (!is_array($decoded) || array_is_list($decoded)) {
            throw new ApiException(400, 'INVALID_JSON_OBJECT', 'JSON body must be a key-value object.');
        }

        /** @var array<string, mixed> $decoded */
        return $decoded;
    }

    public static function validatePlayerName(mixed $raw): string
    {
        if (!is_string($raw)) {
            throw new ApiException(422, 'INVALID_PLAYER_NAME', 'playerName must be a string.');
        }

        $trimmed = trim($raw);
        if (preg_match(self::PLAYER_NAME_PATTERN, $trimmed) !== 1) {
            throw new ApiException(
                422,
                'INVALID_PLAYER_NAME',
                'playerName must be 1-32 characters matching [A-Za-z0-9 _.-].',
            );
        }

        return $trimmed;
    }

    /**
     * Escapes text safely for HTML contexts if ever rendered outside JSON.
     */
    public static function escapeHtml(string $value): string
    {
        return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    public static function validateIntRange(mixed $raw, string $field, int $min, int $max): int
    {
        if (!is_int($raw)) {
            throw new ApiException(422, 'INVALID_INTEGER', "{$field} must be an integer.");
        }

        if ($raw < $min || $raw > $max) {
            throw new ApiException(
                422,
                'OUT_OF_RANGE',
                "{$field} must be between {$min} and {$max}.",
            );
        }

        return $raw;
    }

    public static function validateQueryLimit(mixed $raw, int $default = 10, int $max = 100): int
    {
        if ($raw === null || $raw === '') {
            return $default;
        }

        if (is_int($raw)) {
            $value = $raw;
        } elseif (is_string($raw) && ctype_digit($raw)) {
            $value = (int) $raw;
        } else {
            throw new ApiException(400, 'INVALID_LIMIT', 'limit must be a positive integer.');
        }

        if ($value < 1 || $value > $max) {
            throw new ApiException(400, 'INVALID_LIMIT', "limit must be between 1 and {$max}.");
        }

        return $value;
    }

    public static function validateMoveDirection(mixed $raw): MoveDirection
    {
        if (!is_string($raw)) {
            throw new ApiException(422, 'INVALID_DIRECTION', 'direction must be left, right, or down.');
        }

        $dir = MoveDirection::tryFrom(strtolower(trim($raw)));
        if ($dir === null) {
            throw new ApiException(422, 'INVALID_DIRECTION', 'direction must be left, right, or down.');
        }

        return $dir;
    }

    public static function validateRotationDirection(mixed $raw): RotationDirection
    {
        if ($raw === null) {
            return RotationDirection::Clockwise;
        }

        if (!is_string($raw)) {
            throw new ApiException(422, 'INVALID_ROTATION', 'direction must be cw or ccw.');
        }

        $dir = RotationDirection::tryFrom(strtolower(trim($raw)));
        if ($dir === null) {
            throw new ApiException(422, 'INVALID_ROTATION', 'direction must be cw or ccw.');
        }

        return $dir;
    }

    public static function validateDropType(mixed $raw): string
    {
        if ($raw === null) {
            return 'hard';
        }

        if (!is_string($raw)) {
            throw new ApiException(422, 'INVALID_DROP_TYPE', 'type must be hard or soft.');
        }

        $normalized = strtolower(trim($raw));
        if ($normalized !== 'hard' && $normalized !== 'soft') {
            throw new ApiException(422, 'INVALID_DROP_TYPE', 'type must be hard or soft.');
        }

        return $normalized;
    }
}
