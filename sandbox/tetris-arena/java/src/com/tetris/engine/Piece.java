package com.tetris.engine;

/**
 * Immutable representation of an active Tetromino on the board.
 */
public final class Piece {
    private final TetrominoType type;
    private final int rotation;
    private final int x;
    private final int y;

    public Piece(TetrominoType type, int rotation, int x, int y) {
        if (type == null) {
            throw new IllegalArgumentException("TetrominoType must not be null");
        }
        this.type = type;
        this.rotation = Math.floorMod(rotation, 4);
        this.x = x;
        this.y = y;
    }

    public TetrominoType getType() {
        return type;
    }

    public int getRotation() {
        return rotation;
    }

    public int getX() {
        return x;
    }

    public int getY() {
        return y;
    }

    /**
     * Returns board [x, y] coordinates for each of the 4 blocks of this piece.
     */
    public int[][] getBoardCells() {
        int[][] offsets = type.getOffsets(rotation);
        int[][] cells = new int[offsets.length][2];
        for (int i = 0; i < offsets.length; i++) {
            cells[i][0] = x + offsets[i][0];
            cells[i][1] = y + offsets[i][1];
        }
        return cells;
    }

    public Piece translated(int dx, int dy) {
        return new Piece(type, rotation, x + dx, y + dy);
    }

    public Piece rotated(int newRotation, int dx, int dy) {
        return new Piece(type, newRotation, x + dx, y + dy);
    }
}
