package com.tetris;

import com.tetris.api.GameManager;
import com.tetris.api.RateLimiter;
import com.tetris.api.TetrisHttpServer;
import com.tetris.repo.InMemoryScoreRepository;
import com.tetris.repo.JdbcScoreRepository;
import com.tetris.repo.ScoreRepository;

import java.sql.DriverManager;

/**
 * Entry point for the Tetris Arena Java HTTP API server.
 */
public final class Main {
    private static final String DEFAULT_HOST = "127.0.0.1";
    private static final int DEFAULT_PORT = 8080;
    private static final int DB_QUERY_TIMEOUT_SECONDS = 5;

    private Main() {
    }

    public static void main(String[] args) throws Exception {
        String host = System.getenv("TETRIS_HOST");
        if (host == null || host.trim().isEmpty()) {
            host = DEFAULT_HOST;
        }

        int port = DEFAULT_PORT;
        String portEnv = System.getenv("TETRIS_PORT");
        if (portEnv != null && !portEnv.trim().isEmpty()) {
            port = Integer.parseInt(portEnv.trim());
        }

        ScoreRepository repository = createRepository();
        GameManager gameManager = new GameManager();
        RateLimiter rateLimiter = new RateLimiter(120, 60_000L);

        TetrisHttpServer server = new TetrisHttpServer(
            host,
            port,
            gameManager,
            repository,
            rateLimiter
        );

        Runtime.getRuntime().addShutdownHook(new Thread(() -> server.stop(1)));
        server.start();
        System.out.println("Tetris Arena Java server listening on http://" + host + ":" + server.getPort());
    }

    private static ScoreRepository createRepository() {
        String jdbcUrl = System.getenv("TETRIS_JDBC_URL");
        if (jdbcUrl != null && !jdbcUrl.trim().isEmpty()) {
            String trimmedUrl = jdbcUrl.trim();
            JdbcScoreRepository jdbcRepo = new JdbcScoreRepository(
                () -> DriverManager.getConnection(trimmedUrl),
                DB_QUERY_TIMEOUT_SECONDS
            );
            jdbcRepo.initializeSchema();
            return jdbcRepo;
        }
        return new InMemoryScoreRepository();
    }
}
