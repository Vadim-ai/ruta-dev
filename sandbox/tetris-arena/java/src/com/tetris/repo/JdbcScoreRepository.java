package com.tetris.repo;

import com.tetris.security.InputValidator;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * JDBC leaderboard repository using strictly parameterized PreparedStatements (?)
 * and explicit query timeouts to prevent SQL injection and long-running queries.
 */
public final class JdbcScoreRepository implements ScoreRepository {
    @FunctionalInterface
    public interface ConnectionSupplier {
        Connection getConnection() throws SQLException;
    }

    private static final String CREATE_TABLE_SQL =
        "CREATE TABLE IF NOT EXISTS scores (" +
        "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
        "player_name VARCHAR(24) NOT NULL, " +
        "score BIGINT NOT NULL, " +
        "lines INTEGER NOT NULL, " +
        "level INTEGER NOT NULL, " +
        "created_at VARCHAR(64) NOT NULL" +
        ")";

    private static final String INSERT_SCORE_SQL =
        "INSERT INTO scores (player_name, score, lines, level, created_at) VALUES (?, ?, ?, ?, ?)";

    private static final String SELECT_TOP_SCORES_SQL =
        "SELECT id, player_name, score, lines, level, created_at " +
        "FROM scores ORDER BY score DESC, id ASC LIMIT ?";

    private final ConnectionSupplier connectionSupplier;
    private final int queryTimeoutSeconds;

    public JdbcScoreRepository(ConnectionSupplier connectionSupplier, int queryTimeoutSeconds) {
        if (connectionSupplier == null) {
            throw new IllegalArgumentException("connectionSupplier must not be null");
        }
        if (queryTimeoutSeconds <= 0) {
            throw new IllegalArgumentException("queryTimeoutSeconds must be positive");
        }
        this.connectionSupplier = connectionSupplier;
        this.queryTimeoutSeconds = queryTimeoutSeconds;
    }

    public void initializeSchema() {
        try (Connection conn = connectionSupplier.getConnection();
             PreparedStatement stmt = conn.prepareStatement(CREATE_TABLE_SQL)) {
            stmt.setQueryTimeout(queryTimeoutSeconds);
            stmt.execute();
        } catch (SQLException ex) {
            throw new RepositoryException("Failed to initialize scores schema", ex);
        }
    }

    @Override
    public ScoreRecord saveScore(String playerName, long score, int lines, int level) {
        String validName = InputValidator.validatePlayerName(playerName);
        InputValidator.validateScoreFields(score, lines, level);
        Instant now = Instant.now();

        try (Connection conn = connectionSupplier.getConnection();
             PreparedStatement stmt = conn.prepareStatement(INSERT_SCORE_SQL, Statement.RETURN_GENERATED_KEYS)) {
            stmt.setQueryTimeout(queryTimeoutSeconds);
            stmt.setString(1, validName);
            stmt.setLong(2, score);
            stmt.setInt(3, lines);
            stmt.setInt(4, level);
            stmt.setString(5, now.toString());
            stmt.executeUpdate();

            long id = 0L;
            try (ResultSet keys = stmt.getGeneratedKeys()) {
                if (keys != null && keys.next()) {
                    id = keys.getLong(1);
                }
            }
            return new ScoreRecord(id, validName, score, lines, level, now);
        } catch (SQLException ex) {
            throw new RepositoryException("Failed to save score", ex);
        }
    }

    @Override
    public List<ScoreRecord> getTopScores(int limit) {
        int clampedLimit = Math.max(1, Math.min(limit, InputValidator.MAX_LEADERBOARD_LIMIT));
        List<ScoreRecord> results = new ArrayList<>(clampedLimit);

        try (Connection conn = connectionSupplier.getConnection();
             PreparedStatement stmt = conn.prepareStatement(SELECT_TOP_SCORES_SQL)) {
            stmt.setQueryTimeout(queryTimeoutSeconds);
            stmt.setInt(1, clampedLimit);

            try (ResultSet rs = stmt.executeQuery()) {
                while (rs.next() && results.size() < clampedLimit) {
                    long id = rs.getLong("id");
                    String name = rs.getString("player_name");
                    long score = rs.getLong("score");
                    int lines = rs.getInt("lines");
                    int level = rs.getInt("level");
                    String createdStr = rs.getString("created_at");
                    Instant createdAt = parseInstantSafe(createdStr);
                    results.add(new ScoreRecord(id, name, score, lines, level, createdAt));
                }
            }
            return results;
        } catch (SQLException ex) {
            throw new RepositoryException("Failed to query top scores", ex);
        }
    }

    private static Instant parseInstantSafe(String value) {
        if (value == null || value.isEmpty()) {
            return Instant.EPOCH;
        }
        try {
            return Instant.parse(value);
        } catch (RuntimeException ex) {
            return Instant.EPOCH;
        }
    }

    public static final class RepositoryException extends RuntimeException {
        private static final long serialVersionUID = 1L;

        public RepositoryException(String message, Throwable cause) {
            super(message, cause);
        }
    }
}
