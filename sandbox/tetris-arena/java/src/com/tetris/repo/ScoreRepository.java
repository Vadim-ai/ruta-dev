package com.tetris.repo;

import java.util.List;

/**
 * Persistence contract for Tetris leaderboard scores.
 */
public interface ScoreRepository {
    ScoreRecord saveScore(String playerName, long score, int lines, int level);

    List<ScoreRecord> getTopScores(int limit);
}
