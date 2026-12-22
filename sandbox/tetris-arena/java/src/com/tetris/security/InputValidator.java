package com.tetris.security;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Strict input validation and XSS/injection defense helpers.
 */
public final class InputValidator {
    public static final int MAX_PLAYER_NAME_LENGTH = 24;
    public static final long MAX_SCORE = 100_000_000L;
    public static final int MAX_LINES = 100_000;
    public static final int MAX_LEVEL = 1_000;
    public static final int DEFAULT_LEADERBOARD_LIMIT = 10;
    public static final int MAX_LEADERBOARD_LIMIT = 100;

    private static final Pattern UUID_PATTERN = Pattern.compile(
        "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
    );

    // Allow alphanumeric, space, underscore, hyphen, dot; reject HTML/script/SQL metacharacters.
    private static final Pattern PLAYER_NAME_PATTERN = Pattern.compile(
        "^[a-zA-Z0-9 _.-]{1,24}$"
    );

    private static final Pattern HTML_OR_SCRIPT_PATTERN = Pattern.compile(
        "(?i)(<|>|&lt;|&gt;|javascript:|on\\w+\\s*=|<\\s*/?\\s*script)"
    );

    private InputValidator() {
    }

    public static String validateGameId(String gameId) {
        if (gameId == null) {
            throw new ValidationException("gameId is required");
        }
        String trimmed = gameId.trim();
        if (!UUID_PATTERN.matcher(trimmed).matches()) {
            throw new ValidationException("Invalid gameId format");
        }
        return trimmed.toLowerCase(Locale.ROOT);
    }

    public static String validatePlayerName(String rawName) {
        if (rawName == null) {
            throw new ValidationException("playerName is required");
        }
        String trimmed = rawName.trim();
        if (trimmed.isEmpty() || trimmed.length() > MAX_PLAYER_NAME_LENGTH) {
            throw new ValidationException("playerName must be between 1 and 24 characters");
        }
        if (HTML_OR_SCRIPT_PATTERN.matcher(trimmed).find()) {
            throw new ValidationException("playerName contains disallowed characters");
        }
        if (!PLAYER_NAME_PATTERN.matcher(trimmed).matches()) {
            throw new ValidationException("playerName contains invalid characters");
        }
        return trimmed;
    }

    public static void validateScoreFields(long score, int lines, int level) {
        if (score < 0 || score > MAX_SCORE) {
            throw new ValidationException("score out of allowed range");
        }
        if (lines < 0 || lines > MAX_LINES) {
            throw new ValidationException("lines out of allowed range");
        }
        if (level < 1 || level > MAX_LEVEL) {
            throw new ValidationException("level out of allowed range");
        }
    }

    public static String validateMoveDirection(String direction) {
        if (direction == null) {
            throw new ValidationException("direction is required");
        }
        String normalized = direction.trim().toLowerCase(Locale.ROOT);
        switch (normalized) {
            case "left":
            case "right":
            case "down":
            case "soft_drop":
                return normalized;
            default:
                throw new ValidationException("Unsupported move direction");
        }
    }

    public static String validateRotateDirection(String direction) {
        if (direction == null || direction.trim().isEmpty()) {
            return "cw";
        }
        String normalized = direction.trim().toLowerCase(Locale.ROOT);
        switch (normalized) {
            case "cw":
            case "clockwise":
                return "cw";
            case "ccw":
            case "counterclockwise":
            case "counter_clockwise":
                return "ccw";
            default:
                throw new ValidationException("Unsupported rotate direction");
        }
    }

    public static int validateLeaderboardLimit(String rawLimit) {
        if (rawLimit == null || rawLimit.trim().isEmpty()) {
            return DEFAULT_LEADERBOARD_LIMIT;
        }
        try {
            int parsed = Integer.parseInt(rawLimit.trim());
            if (parsed < 1 || parsed > MAX_LEADERBOARD_LIMIT) {
                throw new ValidationException("limit must be between 1 and 100");
            }
            return parsed;
        } catch (NumberFormatException ex) {
            throw new ValidationException("limit must be an integer");
        }
    }
}
