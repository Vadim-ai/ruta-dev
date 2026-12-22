package com.tetris.api;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;
import com.tetris.engine.TetrisGame;
import com.tetris.repo.ScoreRecord;
import com.tetris.repo.ScoreRepository;
import com.tetris.security.InputValidator;
import com.tetris.security.ValidationException;
import com.tetris.util.JsonUtil;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Future;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * Production-hardened HTTP API server built on JDK's {@link HttpServer}.
 */
public final class TetrisHttpServer {
    public static final int MAX_BODY_BYTES = 8 * 1024;
    private static final long HANDLER_TIMEOUT_MS = 5_000L;
    private static final int WORKER_THREADS = 16;
    private static final int WORKER_QUEUE_CAPACITY = 256;

    static {
        // Configure JDK HttpServer socket request/response timeouts (seconds) if not already set.
        if (System.getProperty("sun.net.httpserver.maxReqTime") == null) {
            System.setProperty("sun.net.httpserver.maxReqTime", "10");
        }
        if (System.getProperty("sun.net.httpserver.maxRspTime") == null) {
            System.setProperty("sun.net.httpserver.maxRspTime", "10");
        }
    }

    private final HttpServer server;
    private final ExecutorService httpExecutor;
    private final ExecutorService taskExecutor;
    private final GameManager gameManager;
    private final ScoreRepository scoreRepository;
    private final RateLimiter rateLimiter;

    public TetrisHttpServer(
            String host,
            int port,
            GameManager gameManager,
            ScoreRepository scoreRepository,
            RateLimiter rateLimiter) throws IOException {
        if (gameManager == null || scoreRepository == null || rateLimiter == null) {
            throw new IllegalArgumentException("Dependencies must not be null");
        }
        this.gameManager = gameManager;
        this.scoreRepository = scoreRepository;
        this.rateLimiter = rateLimiter;

        InetSocketAddress addr = new InetSocketAddress(host, port);
        this.server = HttpServer.create(addr, 128);
        this.httpExecutor = new ThreadPoolExecutor(
            4,
            WORKER_THREADS,
            30L,
            TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(WORKER_QUEUE_CAPACITY),
            new ThreadPoolExecutor.AbortPolicy()
        );
        this.taskExecutor = new ThreadPoolExecutor(
            4,
            WORKER_THREADS,
            30L,
            TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(WORKER_QUEUE_CAPACITY),
            new ThreadPoolExecutor.AbortPolicy()
        );

        this.server.setExecutor(httpExecutor);
        this.server.createContext("/api/", new SafeHandler(this::handleApi));
        this.server.createContext("/health", new SafeHandler(this::handleHealth));
    }

    public void start() {
        server.start();
    }

    public void stop(int delaySeconds) {
        server.stop(delaySeconds);
        httpExecutor.shutdownNow();
        taskExecutor.shutdownNow();
    }

    public int getPort() {
        return server.getAddress().getPort();
    }

    private ApiResponse handleHealth(HttpExchange exchange) {
        if (!"GET".equalsIgnoreCase(exchange.getRequestMethod())) {
            throw new MethodNotAllowedException("Method not allowed");
        }
        return new ApiResponse(200, "{\"status\":\"ok\"}");
    }

    private ApiResponse handleApi(HttpExchange exchange) throws IOException {
        String method = exchange.getRequestMethod().toUpperCase(Locale.ROOT);
        String path = exchange.getRequestURI().getPath();

        if ("/api/scores".equals(path)) {
            if ("GET".equals(method)) {
                return handleGetScores(exchange);
            }
            if ("POST".equals(method)) {
                return handlePostScore(exchange);
            }
            throw new MethodNotAllowedException("Method not allowed");
        }

        if ("/api/game".equals(path)) {
            if ("POST".equals(method)) {
                return handleCreateGame();
            }
            throw new MethodNotAllowedException("Method not allowed");
        }

        if (path.startsWith("/api/game/")) {
            String remainder = path.substring("/api/game/".length());
            String[] parts = remainder.split("/", -1);
            if (parts.length == 1 && !parts[0].isEmpty()) {
                if (!"GET".equals(method)) {
                    throw new MethodNotAllowedException("Method not allowed");
                }
                return handleGetGame(parts[0]);
            }
            if (parts.length == 2 && !parts[0].isEmpty()) {
                if (!"POST".equals(method)) {
                    throw new MethodNotAllowedException("Method not allowed");
                }
                String action = parts[1];
                switch (action) {
                    case "move":
                        return handleMove(parts[0], exchange);
                    case "rotate":
                        return handleRotate(parts[0], exchange);
                    case "drop":
                        return handleDrop(parts[0]);
                    default:
                        throw new NotFoundException("Endpoint not found");
                }
            }
        }

        throw new NotFoundException("Endpoint not found");
    }

    private ApiResponse handleCreateGame() {
        TetrisGame game = gameManager.createGame();
        return new ApiResponse(201, JsonUtil.gameSnapshotToJson(game.getSnapshot()));
    }

    private ApiResponse handleGetGame(String rawId) {
        TetrisGame game = requireGame(rawId);
        return new ApiResponse(200, JsonUtil.gameSnapshotToJson(game.getSnapshot()));
    }

    private ApiResponse handleMove(String rawId, HttpExchange exchange) throws IOException {
        TetrisGame game = requireGame(rawId);
        String body = readBoundedJsonBody(exchange, true);
        Map<String, Object> json = JsonUtil.parseObject(body);
        String direction = InputValidator.validateMoveDirection(
            JsonUtil.getOptionalString(json, "direction")
        );
        switch (direction) {
            case "left":
                game.moveLeft();
                break;
            case "right":
                game.moveRight();
                break;
            case "down":
            case "soft_drop":
                game.softDrop();
                break;
            default:
                throw new ValidationException("Unsupported move direction");
        }
        return new ApiResponse(200, JsonUtil.gameSnapshotToJson(game.getSnapshot()));
    }

    private ApiResponse handleRotate(String rawId, HttpExchange exchange) throws IOException {
        TetrisGame game = requireGame(rawId);
        String body = readBoundedJsonBody(exchange, false);
        String direction = "cw";
        if (!body.trim().isEmpty()) {
            Map<String, Object> json = JsonUtil.parseObject(body);
            direction = InputValidator.validateRotateDirection(
                JsonUtil.getOptionalString(json, "direction")
            );
        }
        if ("ccw".equals(direction)) {
            game.rotateCounterClockwise();
        } else {
            game.rotateClockwise();
        }
        return new ApiResponse(200, JsonUtil.gameSnapshotToJson(game.getSnapshot()));
    }

    private ApiResponse handleDrop(String rawId) {
        TetrisGame game = requireGame(rawId);
        game.hardDrop();
        return new ApiResponse(200, JsonUtil.gameSnapshotToJson(game.getSnapshot()));
    }

    private ApiResponse handlePostScore(HttpExchange exchange) throws IOException {
        String body = readBoundedJsonBody(exchange, true);
        Map<String, Object> json = JsonUtil.parseObject(body);
        String playerName = InputValidator.validatePlayerName(
            JsonUtil.getOptionalString(json, "playerName")
        );
        long score = JsonUtil.getRequiredLong(json, "score");
        int lines = JsonUtil.getRequiredInt(json, "lines");
        int level = JsonUtil.getRequiredInt(json, "level");
        InputValidator.validateScoreFields(score, lines, level);

        ScoreRecord saved = scoreRepository.saveScore(playerName, score, lines, level);
        return new ApiResponse(201, JsonUtil.scoreRecordToJson(saved));
    }

    private ApiResponse handleGetScores(HttpExchange exchange) {
        String rawQuery = exchange.getRequestURI().getRawQuery();
        String rawLimit = extractQueryParam(rawQuery, "limit");
        int limit = InputValidator.validateLeaderboardLimit(rawLimit);
        List<ScoreRecord> top = scoreRepository.getTopScores(limit);
        return new ApiResponse(200, JsonUtil.scoreListToJson(top));
    }

    private TetrisGame requireGame(String rawId) {
        TetrisGame game = gameManager.getGame(rawId);
        if (game == null) {
            throw new NotFoundException("Game not found");
        }
        return game;
    }

    private static String readBoundedJsonBody(HttpExchange exchange, boolean required) throws IOException {
        Headers reqHeaders = exchange.getRequestHeaders();
        String contentLengthHeader = reqHeaders.getFirst("Content-Length");
        if (contentLengthHeader != null) {
            try {
                long declaredLen = Long.parseLong(contentLengthHeader.trim());
                if (declaredLen > MAX_BODY_BYTES) {
                    throw new PayloadTooLargeException("Request body exceeds maximum size");
                }
            } catch (NumberFormatException ex) {
                throw new ValidationException("Invalid Content-Length header");
            }
        }

        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] chunk = new byte[1024];
        int total = 0;
        try (InputStream is = exchange.getRequestBody()) {
            int read;
            while ((read = is.read(chunk)) != -1) {
                total += read;
                if (total > MAX_BODY_BYTES) {
                    throw new PayloadTooLargeException("Request body exceeds maximum size");
                }
                buffer.write(chunk, 0, read);
            }
        }

        String body = new String(buffer.toByteArray(), StandardCharsets.UTF_8);
        if (required && body.trim().isEmpty()) {
            throw new ValidationException("Request body is required");
        }

        if (!body.trim().isEmpty()) {
            String contentType = reqHeaders.getFirst("Content-Type");
            if (contentType == null || !contentType.toLowerCase(Locale.ROOT).startsWith("application/json")) {
                throw new UnsupportedMediaTypeException("Content-Type must be application/json");
            }
        }
        return body;
    }

    private static String extractQueryParam(String rawQuery, String key) {
        if (rawQuery == null || rawQuery.isEmpty()) {
            return null;
        }
        String[] pairs = rawQuery.split("&");
        for (String pair : pairs) {
            int eq = pair.indexOf('=');
            if (eq > 0) {
                String k = URLDecoder.decode(pair.substring(0, eq), StandardCharsets.UTF_8);
                if (key.equals(k)) {
                    return URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8);
                }
            }
        }
        return null;
    }

    private static void sendJsonResponse(HttpExchange exchange, int status, String json) throws IOException {
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        Headers headers = exchange.getResponseHeaders();
        headers.set("Content-Type", "application/json; charset=utf-8");
        headers.set("X-Content-Type-Options", "nosniff");
        headers.set("X-Frame-Options", "DENY");
        headers.set("Content-Security-Policy", "default-src 'none'");
        headers.set("Cache-Control", "no-store");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream os = exchange.getResponseBody()) {
            os.write(bytes);
        }
    }

    @FunctionalInterface
    private interface ApiCallable {
        ApiResponse call(HttpExchange exchange) throws Exception;
    }

    private final class SafeHandler implements HttpHandler {
        private final ApiCallable delegate;

        SafeHandler(ApiCallable delegate) {
            this.delegate = delegate;
        }

        @Override
        public void handle(HttpExchange exchange) throws IOException {
            try {
                String clientIp = exchange.getRemoteAddress() != null && exchange.getRemoteAddress().getAddress() != null
                    ? exchange.getRemoteAddress().getAddress().getHostAddress()
                    : "unknown";

                if (!rateLimiter.allow(clientIp)) {
                    sendJsonResponse(exchange, 429, JsonUtil.errorJson("Too many requests"));
                    return;
                }

                Callable<ApiResponse> task = () -> delegate.call(exchange);
                Future<ApiResponse> future = taskExecutor.submit(task);
                ApiResponse response;
                try {
                    response = future.get(HANDLER_TIMEOUT_MS, TimeUnit.MILLISECONDS);
                } catch (TimeoutException tex) {
                    future.cancel(true);
                    sendJsonResponse(exchange, 504, JsonUtil.errorJson("Request timed out"));
                    return;
                } catch (ExecutionException eex) {
                    Throwable cause = eex.getCause();
                    if (cause instanceof Exception) {
                        throw (Exception) cause;
                    }
                    throw new RuntimeException("Internal error");
                } catch (InterruptedException iex) {
                    Thread.currentThread().interrupt();
                    sendJsonResponse(exchange, 503, JsonUtil.errorJson("Service unavailable"));
                    return;
                }

                sendJsonResponse(exchange, response.status, response.body);
            } catch (ValidationException ex) {
                sendJsonResponse(exchange, 400, JsonUtil.errorJson(ex.getMessage()));
            } catch (NotFoundException ex) {
                sendJsonResponse(exchange, 404, JsonUtil.errorJson(ex.getMessage()));
            } catch (MethodNotAllowedException ex) {
                sendJsonResponse(exchange, 405, JsonUtil.errorJson(ex.getMessage()));
            } catch (PayloadTooLargeException ex) {
                sendJsonResponse(exchange, 413, JsonUtil.errorJson(ex.getMessage()));
            } catch (UnsupportedMediaTypeException ex) {
                sendJsonResponse(exchange, 415, JsonUtil.errorJson(ex.getMessage()));
            } catch (Throwable t) {
                // Never leak stack traces or internal exception messages to clients.
                sendJsonResponse(exchange, 500, JsonUtil.errorJson("Internal server error"));
            } finally {
                exchange.close();
            }
        }
    }

    private static final class ApiResponse {
        final int status;
        final String body;

        ApiResponse(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    private static final class NotFoundException extends RuntimeException {
        private static final long serialVersionUID = 1L;
        NotFoundException(String msg) { super(msg); }
    }

    private static final class MethodNotAllowedException extends RuntimeException {
        private static final long serialVersionUID = 1L;
        MethodNotAllowedException(String msg) { super(msg); }
    }

    private static final class PayloadTooLargeException extends RuntimeException {
        private static final long serialVersionUID = 1L;
        PayloadTooLargeException(String msg) { super(msg); }
    }

    private static final class UnsupportedMediaTypeException extends RuntimeException {
        private static final long serialVersionUID = 1L;
        UnsupportedMediaTypeException(String msg) { super(msg); }
    }
}
