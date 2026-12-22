# Tetris Arena — Java Implementation

Zero-dependency Java (JDK 11+) implementation of a 10x20 Tetris game engine and hardened HTTP API server.

## Structure

- `src/com/tetris/engine/`
  - `TetrominoType.java` — All 7 standard Tetrominoes (`I`, `O`, `T`, `S`, `Z`, `J`, `L`) with 4 rotation states and SRS wall-kick offset tables.
  - `Piece.java` — Immutable active piece model.
  - `TetrisGame.java` — Thread-safe 10x20 board, 7-bag randomizer, movement, SRS rotation with wall kicks, soft/hard drop, line clearing, scoring (`100/300/500/800 * level`), level progression, and game-over detection.
- `src/com/tetris/security/`
  - `InputValidator.java` — Strict UUID validation, playerName regex/length validation & HTML/script tag rejection, score/lines/level numeric bounds, leaderboard limit clamping.
  - `ValidationException.java` — Client validation exception mapped to HTTP 400.
- `src/com/tetris/util/`
  - `JsonUtil.java` — Bounded JSON parser (depth/key/string limits) and XSS-safe JSON serializer (escapes `<`, `>`, `&`, `/`, quotes, and control characters).
- `src/com/tetris/repo/`
  - `ScoreRecord.java`, `ScoreRepository.java` — Leaderboard persistence contract and model.
  - `JdbcScoreRepository.java` — JDBC implementation using parameterized `PreparedStatement` (`?`) queries exclusively and explicit query timeouts (`setQueryTimeout`).
  - `InMemoryScoreRepository.java` — Bounded thread-safe in-memory fallback when no JDBC driver JAR is configured.
- `src/com/tetris/api/`
  - `GameManager.java` — Bounded active game registry (`10,000` max, 2-hour TTL).
  - `RateLimiter.java` — Bounded per-IP fixed-window rate limiter.
  - `TetrisHttpServer.java` — `com.sun.net.httpserver.HttpServer` API with 8 KB max payload enforcement, handler timeouts, security headers, and safe error handling.
- `src/com/tetris/Main.java` — Entry point (`TETRIS_HOST`, `TETRIS_PORT`, optional `TETRIS_JDBC_URL`).
- `test/com/tetris/` — Dependency-free test suite (`TetrisEngineTests`, `TetrisTestRunner`).

## Build & Run (JDK 11+)

```bash
mkdir -p out
javac -d out $(find src test -name '*.java')
java -cp out com.tetris.TetrisTestRunner
java -cp out com.tetris.Main
```

## Endpoints

- `GET /health`
- `POST /api/game`
- `GET /api/game/{id}`
- `POST /api/game/{id}/move` — `{"direction":"left"|"right"|"down"}`
- `POST /api/game/{id}/rotate` — `{"direction":"cw"|"ccw"}`
- `POST /api/game/{id}/drop`
- `POST /api/scores` — `{"playerName":"...","score":0,"lines":0,"level":1}`
- `GET /api/scores?limit=10`
