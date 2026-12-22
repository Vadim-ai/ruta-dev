package com.tetris;

import com.tetris.api.GameManager;
import com.tetris.api.RateLimiter;
import com.tetris.api.TetrisHttpServer;
import com.tetris.engine.TetrisEngineTests;
import com.tetris.repo.InMemoryScoreRepository;
import com.tetris.repo.JdbcScoreRepository;
import com.tetris.repo.ScoreRecord;
import com.tetris.security.InputValidator;
import com.tetris.security.ValidationException;
import com.tetris.util.JsonUtil;

import java.lang.reflect.Proxy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Dependency-free test runner for engine, security, JDBC parameterization, and HTTP API.
 */
public final class TetrisTestRunner {
    private TetrisTestRunner() {
    }

    public static void main(String[] args) throws Exception {
        TetrisEngineTests.runAll();
        System.out.println("[PASS] TetrisEngineTests");

        testInputValidationAndSecurity();
        System.out.println("[PASS] testInputValidationAndSecurity");

        testJsonUtilSafety();
        System.out.println("[PASS] testJsonUtilSafety");

        testJdbcPreparedStatementAndTimeouts();
        System.out.println("[PASS] testJdbcPreparedStatementAndTimeouts");

        testInMemoryLeaderboard();
        System.out.println("[PASS] testInMemoryLeaderboard");

        testHttpApiEndToEnd();
        System.out.println("[PASS] testHttpApiEndToEnd");

        System.out.println("ALL TESTS PASSED");
    }

    private static void testInputValidationAndSecurity() {
        String validUuid = InputValidator.validateGameId("550E8400-E29B-41D4-A716-446655440000");
        assertEqual("550e8400-e29b-41d4-a716-446655440000", validUuid, "UUID normalized lowercase");

        assertThrows(ValidationException.class, () -> InputValidator.validateGameId("not-a-uuid"), "Invalid UUID");
        assertThrows(ValidationException.class, () -> InputValidator.validateGameId("../etc/passwd"), "Path traversal");

        assertEqual("Player_1", InputValidator.validatePlayerName("  Player_1  "), "Player name trimmed");
        assertThrows(ValidationException.class, () -> InputValidator.validatePlayerName("<script>alert(1)</script>"), "XSS tag");
        assertThrows(ValidationException.class, () -> InputValidator.validatePlayerName("bob' OR '1'='1"), "SQLi payload");
        assertThrows(ValidationException.class, () -> InputValidator.validatePlayerName("a".repeat(25)), "Too long name");
        assertThrows(ValidationException.class, () -> InputValidator.validatePlayerName("   "), "Blank name");

        InputValidator.validateScoreFields(1000L, 10, 2);
        assertThrows(ValidationException.class, () -> InputValidator.validateScoreFields(-1L, 0, 1), "Negative score");
        assertThrows(ValidationException.class, () -> InputValidator.validateScoreFields(1000L, -1, 1), "Negative lines");
        assertThrows(ValidationException.class, () -> InputValidator.validateScoreFields(1000L, 0, 0), "Zero level");

        assertEqual(10, InputValidator.validateLeaderboardLimit(null), "Default limit");
        assertEqual(25, InputValidator.validateLeaderboardLimit("25"), "Explicit limit");
        assertThrows(ValidationException.class, () -> InputValidator.validateLeaderboardLimit("101"), "Limit > 100");
        assertThrows(ValidationException.class, () -> InputValidator.validateLeaderboardLimit("abc"), "Non-numeric limit");
    }

    private static void testJsonUtilSafety() {
        String escaped = JsonUtil.escapeString("<script>\"a&b\"</script>");
        assertTrue(!escaped.contains("<") && !escaped.contains(">") && !escaped.contains("&"),
            "JSON string escaping must neutralize HTML characters");

        Map<String, Object> parsed = JsonUtil.parseObject("{\"direction\":\"left\",\"count\":3}");
        assertEqual("left", JsonUtil.getOptionalString(parsed, "direction"), "Parsed string");
        assertEqual(3L, JsonUtil.getRequiredLong(parsed, "count"), "Parsed integer");

        assertThrows(ValidationException.class, () -> JsonUtil.parseObject("{\"a\":1} trailing"), "Trailing garbage");
        assertThrows(ValidationException.class, () -> JsonUtil.parseObject("[]"), "Non-object root");

        StringBuilder deep = new StringBuilder();
        for (int i = 0; i < 20; i++) {
            deep.append("{\"a\":");
        }
        deep.append("1");
        for (int i = 0; i < 20; i++) {
            deep.append("}");
        }
        assertThrows(ValidationException.class, () -> JsonUtil.parseObject(deep.toString()), "Deep JSON rejected");
    }

    private static void testJdbcPreparedStatementAndTimeouts() {
        List<String> capturedSql = new ArrayList<>();
        Map<Integer, Object> boundParams = new HashMap<>();
        List<Integer> timeouts = new ArrayList<>();

        ResultSet fakeRs = (ResultSet) Proxy.newProxyInstance(
            TetrisTestRunner.class.getClassLoader(),
            new Class<?>[]{ResultSet.class},
            (proxy, method, args) -> {
                String name = method.getName();
                if ("next".equals(name)) {
                    return Boolean.FALSE;
                }
                if ("getLong".equals(name)) {
                    return 0L;
                }
                if ("getInt".equals(name)) {
                    return 0;
                }
                return null;
            }
        );

        PreparedStatement fakeStmt = (PreparedStatement) Proxy.newProxyInstance(
            TetrisTestRunner.class.getClassLoader(),
            new Class<?>[]{PreparedStatement.class},
            (proxy, method, args) -> {
                String name = method.getName();
                if ("setQueryTimeout".equals(name)) {
                    timeouts.add((Integer) args[0]);
                    return null;
                }
                if (("setString".equals(name) || "setLong".equals(name) || "setInt".equals(name)) && args.length == 2) {
                    boundParams.put((Integer) args[0], args[1]);
                    return null;
                }
                if ("executeUpdate".equals(name)) {
                    return 1;
                }
                if ("execute".equals(name)) {
                    return Boolean.TRUE;
                }
                if ("executeQuery".equals(name) || "getGeneratedKeys".equals(name)) {
                    return fakeRs;
                }
                return null;
            }
        );

        Connection fakeConn = (Connection) Proxy.newProxyInstance(
            TetrisTestRunner.class.getClassLoader(),
            new Class<?>[]{Connection.class},
            (proxy, method, args) -> {
                if ("prepareStatement".equals(method.getName())) {
                    capturedSql.add((String) args[0]);
                    return fakeStmt;
                }
                return null;
            }
        );

        JdbcScoreRepository repo = new JdbcScoreRepository(() -> fakeConn, 5);
        repo.saveScore("Alice_99", 1200L, 6, 2);

        assertEqual(1, capturedSql.size(), "One prepared SQL statement executed");
        String insertSql = capturedSql.get(0);
        assertTrue(insertSql.contains("VALUES (?, ?, ?, ?, ?)"), "INSERT must use ? placeholders");
        assertTrue(!insertSql.contains("Alice_99"), "Player name must never be concatenated into SQL");
        assertEqual(5, timeouts.get(0), "Query timeout must be applied");
        assertEqual("Alice_99", boundParams.get(1), "Bound param 1");
        assertEqual(1200L, boundParams.get(2), "Bound param 2");

        boundParams.clear();
        repo.getTopScores(500); // should clamp to 100
        String selectSql = capturedSql.get(1);
        assertTrue(selectSql.contains("LIMIT ?"), "SELECT must use LIMIT ?");
        assertEqual(100, boundParams.get(1), "Limit parameter clamped to 100");
    }

    private static void testInMemoryLeaderboard() {
        InMemoryScoreRepository repo = new InMemoryScoreRepository();
        repo.saveScore("Bob", 500L, 3, 1);
        repo.saveScore("Alice", 2000L, 12, 2);
        repo.saveScore("Carol", 1500L, 8, 1);

        List<ScoreRecord> top2 = repo.getTopScores(2);
        assertEqual(2, top2.size(), "Top 2 size");
        assertEqual("Alice", top2.get(0).getPlayerName(), "Highest score first");
        assertEqual("Carol", top2.get(1).getPlayerName(), "Second highest score second");
    }

    private static void testHttpApiEndToEnd() throws Exception {
        InMemoryScoreRepository repo = new InMemoryScoreRepository();
        GameManager gm = new GameManager();
        RateLimiter rl = new RateLimiter(50, 60_000L);
        TetrisHttpServer server = new TetrisHttpServer("127.0.0.1", 0, gm, repo, rl);
        server.start();

        try {
            int port = server.getPort();
            String base = "http://127.0.0.1:" + port;
            HttpClient client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(3))
                .build();

            // 1. Health check & security headers
            HttpResponse<String> health = client.send(
                HttpRequest.newBuilder(URI.create(base + "/health")).GET().build(),
                HttpResponse.BodyHandlers.ofString()
            );
            assertEqual(200, health.statusCode(), "Health check 200");
            assertEqual("nosniff", health.headers().firstValue("X-Content-Type-Options").orElse(""), "nosniff header");
            assertTrue(health.headers().firstValue("Content-Type").orElse("").startsWith("application/json"),
                "JSON Content-Type");

            // 2. Create game
            HttpResponse<String> created = client.send(
                HttpRequest.newBuilder(URI.create(base + "/api/game"))
                    .POST(HttpRequest.BodyPublishers.noBody())
                    .build(),
                HttpResponse.BodyHandlers.ofString()
            );
            assertEqual(201, created.statusCode(), "Create game 201");
            Map<String, Object> createdMap = JsonUtil.parseObject(created.body());
            String gameId = JsonUtil.getOptionalString(createdMap, "id");
            InputValidator.validateGameId(gameId);

            // 3. Get game
            HttpResponse<String> fetched = client.send(
                HttpRequest.newBuilder(URI.create(base + "/api/game/" + gameId)).GET().build(),
                HttpResponse.BodyHandlers.ofString()
            );
            assertEqual(200, fetched.statusCode(), "Get game 200");

            // 4. Move & rotate & drop
            HttpResponse<String> moved = postJson(client, base + "/api/game/" + gameId + "/move", "{\"direction\":\"left\"}");
            assertEqual(200, moved.statusCode(), "Move left 200");

            HttpResponse<String> rotated = postJson(client, base + "/api/game/" + gameId + "/rotate", "{\"direction\":\"cw\"}");
            assertEqual(200, rotated.statusCode(), "Rotate cw 200");

            HttpResponse<String> dropped = client.send(
                HttpRequest.newBuilder(URI.create(base + "/api/game/" + gameId + "/drop"))
                    .POST(HttpRequest.BodyPublishers.noBody())
                    .build(),
                HttpResponse.BodyHandlers.ofString()
            );
            assertEqual(200, dropped.statusCode(), "Hard drop 200");
            Map<String, Object> dropMap = JsonUtil.parseObject(dropped.body());
            assertTrue(JsonUtil.getRequiredLong(dropMap, "score") > 0L, "Hard drop increases score");

            // 5. Save and fetch leaderboard scores
            HttpResponse<String> savedScore = postJson(
                client,
                base + "/api/scores",
                "{\"playerName\":\"Ada_Lovelace\",\"score\":2400,\"lines\":14,\"level\":2}"
            );
            assertEqual(201, savedScore.statusCode(), "Save score 201");

            HttpResponse<String> topScores = client.send(
                HttpRequest.newBuilder(URI.create(base + "/api/scores?limit=5")).GET().build(),
                HttpResponse.BodyHandlers.ofString()
            );
            assertEqual(200, topScores.statusCode(), "Get scores 200");
            assertTrue(topScores.body().contains("Ada_Lovelace"), "Leaderboard contains saved player");

            // 6. Negative security checks
            HttpResponse<String> badUuid = client.send(
                HttpRequest.newBuilder(URI.create(base + "/api/game/not-a-uuid")).GET().build(),
                HttpResponse.BodyHandlers.ofString()
            );
            assertEqual(400, badUuid.statusCode(), "Invalid UUID returns 400");

            HttpResponse<String> xssScore = postJson(
                client,
                base + "/api/scores",
                "{\"playerName\":\"<script>alert(1)</script>\",\"score\":100,\"lines\":1,\"level\":1}"
            );
            assertEqual(400, xssScore.statusCode(), "XSS playerName rejected with 400");

            String oversized = "{\"playerName\":\"" + "A".repeat(9000) + "\",\"score\":1,\"lines\":0,\"level\":1}";
            HttpResponse<String> tooLarge = postJson(client, base + "/api/scores", oversized);
            assertEqual(413, tooLarge.statusCode(), "Oversized body rejected with 413");

            HttpResponse<String> wrongMedia = client.send(
                HttpRequest.newBuilder(URI.create(base + "/api/scores"))
                    .header("Content-Type", "text/plain")
                    .POST(HttpRequest.BodyPublishers.ofString("{\"playerName\":\"Bob\",\"score\":1,\"lines\":0,\"level\":1}"))
                    .build(),
                HttpResponse.BodyHandlers.ofString()
            );
            assertEqual(415, wrongMedia.statusCode(), "Unsupported Content-Type returns 415");

            HttpResponse<String> notFound = client.send(
                HttpRequest.newBuilder(URI.create(base + "/api/unknown")).GET().build(),
                HttpResponse.BodyHandlers.ofString()
            );
            assertEqual(404, notFound.statusCode(), "Unknown route returns 404");

            HttpResponse<String> methodNotAllowed = client.send(
                HttpRequest.newBuilder(URI.create(base + "/api/scores")).DELETE().build(),
                HttpResponse.BodyHandlers.ofString()
            );
            assertEqual(405, methodNotAllowed.statusCode(), "Unsupported method returns 405");
        } finally {
            server.stop(0);
        }
    }

    private static HttpResponse<String> postJson(HttpClient client, String url, String json) throws Exception {
        HttpRequest req = HttpRequest.newBuilder(URI.create(url))
            .header("Content-Type", "application/json")
            .timeout(Duration.ofSeconds(3))
            .POST(HttpRequest.BodyPublishers.ofString(json))
            .build();
        return client.send(req, HttpResponse.BodyHandlers.ofString());
    }

    private static void assertTrue(boolean condition, String msg) {
        if (!condition) {
            throw new AssertionError(msg);
        }
    }

    private static void assertEqual(Object expected, Object actual, String msg) {
        if (expected == null ? actual != null : !expected.equals(actual)) {
            throw new AssertionError(msg + " (expected=" + expected + ", actual=" + actual + ")");
        }
    }

    private static void assertThrows(Class<? extends Throwable> expected, Runnable action, String msg) {
        try {
            action.run();
        } catch (Throwable t) {
            if (expected.isInstance(t)) {
                return;
            }
            throw new AssertionError(msg + " (wrong exception: " + t.getClass().getName() + ")");
        }
        throw new AssertionError(msg + " (expected " + expected.getName() + " but nothing thrown)");
    }
}
