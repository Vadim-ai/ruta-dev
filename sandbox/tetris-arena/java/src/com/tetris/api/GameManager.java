package com.tetris.api;

import com.tetris.engine.TetrisGame;
import com.tetris.security.InputValidator;

import java.time.Duration;
import java.time.Instant;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Bounded, thread-safe registry of active Tetris games with TTL eviction.
 */
public final class GameManager {
    private static final int DEFAULT_MAX_GAMES = 10_000;
    private static final Duration DEFAULT_TTL = Duration.ofHours(2);

    private final ConcurrentHashMap<String, TetrisGame> games = new ConcurrentHashMap<>();
    private final int maxGames;
    private final Duration ttl;

    public GameManager() {
        this(DEFAULT_MAX_GAMES, DEFAULT_TTL);
    }

    public GameManager(int maxGames, Duration ttl) {
        if (maxGames <= 0 || ttl == null || ttl.isNegative() || ttl.isZero()) {
            throw new IllegalArgumentException("Invalid GameManager configuration");
        }
        this.maxGames = maxGames;
        this.ttl = ttl;
    }

    public TetrisGame createGame() {
        if (games.size() >= maxGames) {
            evictExpired();
            if (games.size() >= maxGames) {
                evictOneOldest();
            }
        }
        TetrisGame game = new TetrisGame();
        games.put(game.getId(), game);
        return game;
    }

    public TetrisGame getGame(String rawId) {
        String validId = InputValidator.validateGameId(rawId);
        TetrisGame game = games.get(validId);
        if (game == null) {
            return null;
        }
        Instant cutoff = Instant.now().minus(ttl);
        if (game.getSnapshot().getUpdatedAt().isBefore(cutoff)) {
            games.remove(validId, game);
            return null;
        }
        return game;
    }

    public int activeCount() {
        return games.size();
    }

    private void evictExpired() {
        Instant cutoff = Instant.now().minus(ttl);
        Iterator<Map.Entry<String, TetrisGame>> it = games.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, TetrisGame> entry = it.next();
            if (entry.getValue().getSnapshot().getUpdatedAt().isBefore(cutoff)) {
                it.remove();
            }
        }
    }

    private void evictOneOldest() {
        String oldestId = null;
        Instant oldestTime = null;
        for (Map.Entry<String, TetrisGame> entry : games.entrySet()) {
            Instant updated = entry.getValue().getSnapshot().getUpdatedAt();
            if (oldestTime == null || updated.isBefore(oldestTime)) {
                oldestTime = updated;
                oldestId = entry.getKey();
            }
        }
        if (oldestId != null) {
            games.remove(oldestId);
        }
    }
}
