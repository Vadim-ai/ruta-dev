package com.tetris.engine;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.List;
import java.util.Random;
import java.util.UUID;

/**
 * Thread-safe 10x20 Tetris game engine with 7-bag randomizer, SRS wall-kick rotation,
 * soft/hard drop, line clearing, scoring, and level progression.
 */
public final class TetrisGame {
    public static final int WIDTH = 10;
    public static final int HEIGHT = 20;

    private static final int[] LINE_SCORES = {0, 100, 300, 500, 800};

    private final String id;
    private final int[][] board = new int[HEIGHT][WIDTH];
    private final Random random;
    private final Deque<TetrominoType> bag = new ArrayDeque<>();
    private final Instant createdAt;

    private Piece activePiece;
    private TetrominoType nextPiece;
    private long score;
    private int lines;
    private int level = 1;
    private boolean gameOver;
    private Instant updatedAt;

    public TetrisGame() {
        this(UUID.randomUUID().toString(), new SecureRandom());
    }

    public TetrisGame(String id, Random random) {
        if (id == null || id.isEmpty()) {
            throw new IllegalArgumentException("Game id must not be empty");
        }
        if (random == null) {
            throw new IllegalArgumentException("Random must not be null");
        }
        this.id = id;
        this.random = random;
        this.createdAt = Instant.now();
        this.updatedAt = this.createdAt;
        this.nextPiece = drawFromBag();
        spawnNextPiece();
    }

    public synchronized String getId() {
        return id;
    }

    public synchronized boolean moveLeft() {
        return tryMove(-1, 0);
    }

    public synchronized boolean moveRight() {
        return tryMove(1, 0);
    }

    /**
     * Soft drop moves the active piece down by 1 row (+1 score if moved).
     * If blocked below, locks the piece, clears lines, and spawns the next piece.
     */
    public synchronized boolean softDrop() {
        if (gameOver || activePiece == null) {
            return false;
        }
        Piece candidate = activePiece.translated(0, 1);
        if (isValidPosition(candidate)) {
            activePiece = candidate;
            score += 1;
            updatedAt = Instant.now();
            return true;
        }
        lockActivePiece();
        return false;
    }

    /**
     * Hard drop drops the active piece to the lowest valid row (+2 score per cell),
     * locks it, clears lines, and spawns the next piece.
     */
    public synchronized int hardDrop() {
        if (gameOver || activePiece == null) {
            return 0;
        }
        int dropped = 0;
        while (true) {
            Piece candidate = activePiece.translated(0, 1);
            if (!isValidPosition(candidate)) {
                break;
            }
            activePiece = candidate;
            dropped++;
        }
        score += (long) dropped * 2L;
        lockActivePiece();
        return dropped;
    }

    public synchronized boolean rotateClockwise() {
        return tryRotate(true);
    }

    public synchronized boolean rotateCounterClockwise() {
        return tryRotate(false);
    }

    /**
     * Advances gravity by one step without awarding soft-drop points.
     */
    public synchronized boolean tick() {
        if (gameOver || activePiece == null) {
            return false;
        }
        Piece candidate = activePiece.translated(0, 1);
        if (isValidPosition(candidate)) {
            activePiece = candidate;
            updatedAt = Instant.now();
            return true;
        }
        lockActivePiece();
        return false;
    }

    public synchronized GameSnapshot getSnapshot() {
        int[][] boardCopy = new int[HEIGHT][WIDTH];
        for (int r = 0; r < HEIGHT; r++) {
            System.arraycopy(board[r], 0, boardCopy[r], 0, WIDTH);
        }
        int ghostY = computeGhostY();
        return new GameSnapshot(
            id,
            boardCopy,
            activePiece,
            ghostY,
            nextPiece,
            score,
            lines,
            level,
            gameOver,
            createdAt,
            updatedAt
        );
    }

    /**
     * Package-private helper for unit tests that need deterministic board setups.
     */
    synchronized void setBoardRowForTest(int row, int[] values) {
        if (row < 0 || row >= HEIGHT || values == null || values.length != WIDTH) {
            throw new IllegalArgumentException("Invalid test board row");
        }
        System.arraycopy(values, 0, board[row], 0, WIDTH);
    }

    /**
     * Package-private helper for unit tests that need deterministic piece positioning.
     */
    synchronized void setActivePieceForTest(Piece piece) {
        this.activePiece = piece;
    }

    private boolean tryMove(int dx, int dy) {
        if (gameOver || activePiece == null) {
            return false;
        }
        Piece candidate = activePiece.translated(dx, dy);
        if (!isValidPosition(candidate)) {
            return false;
        }
        activePiece = candidate;
        updatedAt = Instant.now();
        return true;
    }

    private boolean tryRotate(boolean clockwise) {
        if (gameOver || activePiece == null) {
            return false;
        }
        int fromRot = activePiece.getRotation();
        int toRot = Math.floorMod(fromRot + (clockwise ? 1 : -1), 4);
        int[][] kicks = activePiece.getType().getWallKicks(fromRot, clockwise);
        for (int[] kick : kicks) {
            Piece candidate = activePiece.rotated(toRot, kick[0], kick[1]);
            if (isValidPosition(candidate)) {
                activePiece = candidate;
                updatedAt = Instant.now();
                return true;
            }
        }
        return false;
    }

    private void lockActivePiece() {
        if (activePiece == null) {
            return;
        }
        int cellId = activePiece.getType().getCellId();
        for (int[] cell : activePiece.getBoardCells()) {
            int cx = cell[0];
            int cy = cell[1];
            if (cy >= 0 && cy < HEIGHT && cx >= 0 && cx < WIDTH) {
                board[cy][cx] = cellId;
            }
        }
        int cleared = clearFullLines();
        if (cleared > 0) {
            int capped = Math.min(cleared, 4);
            score += (long) LINE_SCORES[capped] * (long) level;
            lines += cleared;
            level = 1 + (lines / 10);
        }
        spawnNextPiece();
        updatedAt = Instant.now();
    }

    private int clearFullLines() {
        int cleared = 0;
        int writeRow = HEIGHT - 1;
        for (int readRow = HEIGHT - 1; readRow >= 0; readRow--) {
            if (isRowFull(board[readRow])) {
                cleared++;
            } else {
                if (writeRow != readRow) {
                    System.arraycopy(board[readRow], 0, board[writeRow], 0, WIDTH);
                }
                writeRow--;
            }
        }
        for (int r = writeRow; r >= 0; r--) {
            for (int c = 0; c < WIDTH; c++) {
                board[r][c] = 0;
            }
        }
        return cleared;
    }

    private static boolean isRowFull(int[] row) {
        for (int cell : row) {
            if (cell == 0) {
                return false;
            }
        }
        return true;
    }

    private void spawnNextPiece() {
        TetrominoType spawnType = nextPiece;
        nextPiece = drawFromBag();
        // Standard spawn: horizontally centered in 4-wide bounding box (x = 3, y = 0).
        Piece spawned = new Piece(spawnType, 0, 3, 0);
        if (!isValidPosition(spawned)) {
            activePiece = null;
            gameOver = true;
        } else {
            activePiece = spawned;
        }
    }

    private TetrominoType drawFromBag() {
        if (bag.isEmpty()) {
            List<TetrominoType> all = new ArrayList<>(7);
            Collections.addAll(all, TetrominoType.values());
            Collections.shuffle(all, random);
            bag.addAll(all);
        }
        return bag.removeFirst();
    }

    private boolean isValidPosition(Piece piece) {
        for (int[] cell : piece.getBoardCells()) {
            int cx = cell[0];
            int cy = cell[1];
            if (cx < 0 || cx >= WIDTH || cy < 0 || cy >= HEIGHT) {
                return false;
            }
            if (board[cy][cx] != 0) {
                return false;
            }
        }
        return true;
    }

    private int computeGhostY() {
        if (activePiece == null) {
            return -1;
        }
        Piece ghost = activePiece;
        while (true) {
            Piece next = ghost.translated(0, 1);
            if (!isValidPosition(next)) {
                return ghost.getY();
            }
            ghost = next;
        }
    }

    /**
     * Immutable view of the game state for serialization and inspection.
     */
    public static final class GameSnapshot {
        private final String id;
        private final int[][] board;
        private final Piece activePiece;
        private final int ghostY;
        private final TetrominoType nextPiece;
        private final long score;
        private final int lines;
        private final int level;
        private final boolean gameOver;
        private final Instant createdAt;
        private final Instant updatedAt;

        public GameSnapshot(
                String id,
                int[][] board,
                Piece activePiece,
                int ghostY,
                TetrominoType nextPiece,
                long score,
                int lines,
                int level,
                boolean gameOver,
                Instant createdAt,
                Instant updatedAt) {
            this.id = id;
            this.board = board;
            this.activePiece = activePiece;
            this.ghostY = ghostY;
            this.nextPiece = nextPiece;
            this.score = score;
            this.lines = lines;
            this.level = level;
            this.gameOver = gameOver;
            this.createdAt = createdAt;
            this.updatedAt = updatedAt;
        }

        public String getId() {
            return id;
        }

        public int[][] getBoard() {
            int[][] copy = new int[board.length][];
            for (int i = 0; i < board.length; i++) {
                copy[i] = board[i].clone();
            }
            return copy;
        }

        public Piece getActivePiece() {
            return activePiece;
        }

        public int getGhostY() {
            return ghostY;
        }

        public TetrominoType getNextPiece() {
            return nextPiece;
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

        public boolean isGameOver() {
            return gameOver;
        }

        public Instant getCreatedAt() {
            return createdAt;
        }

        public Instant getUpdatedAt() {
            return updatedAt;
        }
    }
}
