package com.tetris.repo;

import com.tetris.security.InputValidator;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Thread-safe, bounded in-memory leaderboard repository used when no external
 * JDBC driver is configured on the classpath.
 */
public final class InMemoryScoreRepository implements ScoreRepository {
    private static final int MAX_STORED_SCORES = 10_000;
    private static final Comparator<ScoreRecord> LEADERBOARD_ORDER =
        Comparator.comparingLong(ScoreRecord::getScore)
            .reversed()
            .thenComparingLong(ScoreRecord::getId);

    private final List<ScoreRecord> records = new ArrayList<>();
    private final AtomicLong idSeq = new AtomicLong(1L);

    @Override
    public synchronized ScoreRecord saveScore(String playerName, long score, int lines, int level) {
        String validName = InputValidator.validatePlayerName(playerName);
        InputValidator.validateScoreFields(score, lines, level);
        ScoreRecord rec = new ScoreRecord(
            idSeq.getAndIncrement(),
            validName,
            score,
            lines,
            level,
            Instant.now()
        );
        records.add(rec);
        records.sort(LEADERBOARD_ORDER);
        if (records.size() > MAX_STORED_SCORES) {
            records.subList(MAX_STORED_SCORES, records.size()).clear();
        }
        return rec;
    }

    @Override
    public synchronized List<ScoreRecord> getTopScores(int limit) {
        int clamped = Math.max(1, Math.min(limit, InputValidator.MAX_LEADERBOARD_LIMIT));
        int count = Math.min(clamped, records.size());
        return Collections.unmodifiableList(new ArrayList<>(records.subList(0, count)));
    }
}
