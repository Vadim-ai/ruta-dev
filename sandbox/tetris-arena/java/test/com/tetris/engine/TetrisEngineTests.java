package com.tetris.engine;

import java.util.EnumMap;
import java.util.Map;
import java.util.Random;

/**
 * Plain-Java unit tests for the TetrisGame engine (package-private test hooks).
 */
public final class TetrisEngineTests {
    private TetrisEngineTests() {
    }

    public static void runAll() {
        testBoardDimensionsAndInitialState();
        testAllSevenTetrominoesAndSevenBag();
        testMovementAndBoundaries();
        testWallKickRotation();
        testSoftDropAndHardDropScoring();
        testLineClearingAndLevelProgression();
        testGameOverDetection();
    }

    private static void testBoardDimensionsAndInitialState() {
        TetrisGame game = new TetrisGame("00000000-0000-0000-0000-000000000001", new Random(42));
        TetrisGame.GameSnapshot snap = game.getSnapshot();
        assertEqual(10, TetrisGame.WIDTH, "Board width must be 10");
        assertEqual(20, TetrisGame.HEIGHT, "Board height must be 20");
        assertEqual(20, snap.getBoard().length, "Snapshot rows must be 20");
        assertEqual(10, snap.getBoard()[0].length, "Snapshot cols must be 10");
        assertEqual(0L, snap.getScore(), "Initial score must be 0");
        assertEqual(0, snap.getLines(), "Initial lines must be 0");
        assertEqual(1, snap.getLevel(), "Initial level must be 1");
        assertTrue(!snap.isGameOver(), "New game must not be over");
        assertTrue(snap.getActivePiece() != null, "Active piece must spawn");
        assertTrue(snap.getNextPiece() != null, "Next piece must be queued");
    }

    private static void testAllSevenTetrominoesAndSevenBag() {
        for (TetrominoType type : TetrominoType.values()) {
            for (int r = 0; r < 4; r++) {
                int[][] offsets = type.getOffsets(r);
                assertEqual(4, offsets.length, "Tetromino " + type + " rot " + r + " must have 4 cells");
            }
        }

        TetrisGame game = new TetrisGame("00000000-0000-0000-0000-000000000002", new Random(7));
        Map<TetrominoType, Integer> counts = new EnumMap<>(TetrominoType.class);
        for (TetrominoType t : TetrominoType.values()) {
            counts.put(t, 0);
        }
        // 14 pieces = 2 full 7-bags
        for (int i = 0; i < 14; i++) {
            TetrominoType current = game.getSnapshot().getActivePiece().getType();
            counts.put(current, counts.get(current) + 1);
            game.hardDrop();
        }
        for (TetrominoType t : TetrominoType.values()) {
            assertEqual(2, counts.get(t), "Two 7-bags should yield exactly 2 of " + t);
        }
    }

    private static void testMovementAndBoundaries() {
        TetrisGame game = new TetrisGame("00000000-0000-0000-0000-000000000003", new Random(1));
        game.setActivePieceForTest(new Piece(TetrominoType.O, 0, 4, 0));

        // O piece offsets have x in {1, 2}, so at x = 4 cells are at 5, 6.
        // Moving left 5 times reaches x = -1 (cells at 0, 1); 6th move fails.
        for (int i = 0; i < 5; i++) {
            assertTrue(game.moveLeft(), "Move left #" + i + " should succeed");
        }
        assertTrue(!game.moveLeft(), "Move left past x=0 boundary must fail");
        assertEqual(-1, game.getSnapshot().getActivePiece().getX(), "O piece x at left wall");

        // Moving right 8 times reaches x = 7 (cells at 8, 9); 9th move fails.
        for (int i = 0; i < 8; i++) {
            assertTrue(game.moveRight(), "Move right #" + i + " should succeed");
        }
        assertTrue(!game.moveRight(), "Move right past x=9 boundary must fail");
        assertEqual(7, game.getSnapshot().getActivePiece().getX(), "O piece x at right wall");
    }

    private static void testWallKickRotation() {
        TetrisGame game = new TetrisGame("00000000-0000-0000-0000-000000000004", new Random(1));
        // Place vertical T-piece (rotation 3: cells (1,0), (0,1), (1,1), (1,2)) against right wall?
        // Actually rotation 1 has cells (1,0), (1,1), (2,1), (1,2). At x = -1, cell x=0,1,0.
        // Even better: rotation 3 at x = 8 -> cells at x=9, 8, 9, 9. Rotating CW to 0 wants (1,0),(0,1),(1,1),(2,1)
        // which at x=8 would put (2,1) at x=10 (out of bounds), so SRS wall kick shifts x by -1 to x=7!
        game.setActivePieceForTest(new Piece(TetrominoType.T, 3, 8, 5));
        assertTrue(game.rotateClockwise(), "T-piece at right wall must wall-kick on CW rotation");
        Piece rotated = game.getSnapshot().getActivePiece();
        assertEqual(0, rotated.getRotation(), "Rotation should advance to 0");
        assertEqual(7, rotated.getX(), "Wall kick should shift piece left to x=7");

        // Rotate CCW back
        assertTrue(game.rotateCounterClockwise(), "CCW rotation should succeed");
        assertEqual(3, game.getSnapshot().getActivePiece().getRotation(), "Rotation should return to 3");
    }

    private static void testSoftDropAndHardDropScoring() {
        TetrisGame game = new TetrisGame("00000000-0000-0000-0000-000000000005", new Random(1));
        game.setActivePieceForTest(new Piece(TetrominoType.O, 0, 4, 0));

        assertTrue(game.softDrop(), "Soft drop from y=0 should succeed");
        assertEqual(1L, game.getSnapshot().getScore(), "Soft drop awards +1 point");
        assertEqual(1, game.getSnapshot().getActivePiece().getY(), "Soft drop moves piece down 1");

        // O piece at y=1 has bottom cells at y=2; bottom of 20-row board is y=19, so max y is 18 -> drops 17 rows
        int dropped = game.hardDrop();
        assertEqual(17, dropped, "Hard drop distance should be 17");
        assertEqual(1L + 34L, game.getSnapshot().getScore(), "Hard drop awards +2 per row");

        int[][] board = game.getSnapshot().getBoard();
        assertEqual(TetrominoType.O.getCellId(), board[18][5], "Locked O piece at row 18 col 5");
        assertEqual(TetrominoType.O.getCellId(), board[19][6], "Locked O piece at row 19 col 6");
    }

    private static void testLineClearingAndLevelProgression() {
        TetrisGame game = new TetrisGame("00000000-0000-0000-0000-000000000006", new Random(1));
        // Fill rows 16..19 except column 0 (4 rows) to trigger a 4-line Tetris clear with vertical I-piece
        int[] partialRow = {0, 3, 3, 3, 3, 3, 3, 3, 3, 3};
        for (int r = 16; r <= 19; r++) {
            game.setBoardRowForTest(r, partialRow);
        }
        // Put a marker block on row 15 col 5 to verify row shifting
        int[] markerRow = {0, 0, 0, 0, 0, 7, 0, 0, 0, 0};
        game.setBoardRowForTest(15, markerRow);

        // I-piece rotation 1 has cells at local x=2, y=0..3. At x=-2, cells are at board x=0!
        game.setActivePieceForTest(new Piece(TetrominoType.I, 1, -2, 0));
        int dropped = game.hardDrop(); // drops from y=0 to y=16 (16 rows * 2 = 32)
        assertEqual(16, dropped, "Vertical I-piece should drop 16 rows");

        TetrisGame.GameSnapshot snap = game.getSnapshot();
        assertEqual(4, snap.getLines(), "4 lines should be cleared");
        assertEqual(32L + 800L, snap.getScore(), "Tetris clear awards 800 * level(1) + drop points");
        assertEqual(7, snap.getBoard()[19][5], "Marker row 15 should shift down 4 rows to row 19");

        // Clear 6 more single lines to reach 10 lines -> level 2
        int[] oneGapRow = {0, 2, 2, 2, 2, 2, 2, 2, 2, 2};
        for (int i = 0; i < 6; i++) {
            game.setBoardRowForTest(19, oneGapRow);
            game.setActivePieceForTest(new Piece(TetrominoType.I, 1, -2, 16));
            game.hardDrop();
        }
        snap = game.getSnapshot();
        assertEqual(10, snap.getLines(), "Total lines should be 10");
        assertEqual(2, snap.getLevel(), "Level should advance to 2 at 10 lines");
    }

    private static void testGameOverDetection() {
        TetrisGame game = new TetrisGame("00000000-0000-0000-0000-000000000007", new Random(1));
        int[] fullBlock = {1, 1, 1, 1, 1, 1, 1, 1, 1, 1};
        game.setBoardRowForTest(0, fullBlock);
        game.setBoardRowForTest(1, fullBlock);
        // Force a lock at row 2..3 so next spawn at y=0..1 collides
        game.setActivePieceForTest(new Piece(TetrominoType.O, 0, 4, 2));
        game.hardDrop();

        assertTrue(game.getSnapshot().isGameOver(), "Game over must be detected when spawn area is blocked");
        assertTrue(!game.moveLeft(), "Moves must be rejected after game over");
        assertTrue(!game.rotateClockwise(), "Rotations must be rejected after game over");
        assertEqual(0, game.hardDrop(), "Hard drop must do nothing after game over");
    }

    private static void assertTrue(boolean condition, String msg) {
        if (!condition) {
            throw new AssertionError(msg);
        }
    }

    private static void assertEqual(long expected, long actual, String msg) {
        if (expected != actual) {
            throw new AssertionError(msg + " (expected=" + expected + ", actual=" + actual + ")");
        }
    }
}
