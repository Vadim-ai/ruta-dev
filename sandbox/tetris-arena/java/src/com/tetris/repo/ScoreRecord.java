package com.tetris.repo;

import java.time.Instant;

/**
 * Immutable leaderboard score entry.
 */
public final class ScoreRecord {
    private final long id;
    private final String playerName;
    private final long score;
    private final int lines;
    private final int level;
    private final Instant createdAt;

    public ScoreRecord(long id, String playerName, long score, int lines, int level, Instant createdAt) {
        this.id = id;
        this.playerName = playerName;
        this.score = score;
        this.lines = lines;
        this.level = level;
        this.createdAt = createdAt;
    }

    public long getId() {
        return id;
    }

    public String getPlayerName() {
        return playerName;
    }

    public long getScore() {
        return score;
    }

    public int getLines() {
        return lines;
    }

    public int getLevel() {
        return level;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
