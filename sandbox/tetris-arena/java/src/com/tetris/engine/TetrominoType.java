package com.tetris.engine;

/**
 * Standard 7 Tetrominoes with SRS-style rotation matrices (4 states each)
 * and wall-kick offset tables.
 */
public enum TetrominoType {
    I(1, new int[][][]{
        {{0, 1}, {1, 1}, {2, 1}, {3, 1}},
        {{2, 0}, {2, 1}, {2, 2}, {2, 3}},
        {{0, 2}, {1, 2}, {2, 2}, {3, 2}},
        {{1, 0}, {1, 1}, {1, 2}, {1, 3}}
    }),
    O(2, new int[][][]{
        {{1, 0}, {2, 0}, {1, 1}, {2, 1}},
        {{1, 0}, {2, 0}, {1, 1}, {2, 1}},
        {{1, 0}, {2, 0}, {1, 1}, {2, 1}},
        {{1, 0}, {2, 0}, {1, 1}, {2, 1}}
    }),
    T(3, new int[][][]{
        {{1, 0}, {0, 1}, {1, 1}, {2, 1}},
        {{1, 0}, {1, 1}, {2, 1}, {1, 2}},
        {{0, 1}, {1, 1}, {2, 1}, {1, 2}},
        {{1, 0}, {0, 1}, {1, 1}, {1, 2}}
    }),
    S(4, new int[][][]{
        {{1, 0}, {2, 0}, {0, 1}, {1, 1}},
        {{1, 0}, {1, 1}, {2, 1}, {2, 2}},
        {{1, 1}, {2, 1}, {0, 2}, {1, 2}},
        {{0, 0}, {0, 1}, {1, 1}, {1, 2}}
    }),
    Z(5, new int[][][]{
        {{0, 0}, {1, 0}, {1, 1}, {2, 1}},
        {{2, 0}, {1, 1}, {2, 1}, {1, 2}},
        {{0, 1}, {1, 1}, {1, 2}, {2, 2}},
        {{1, 0}, {0, 1}, {1, 1}, {0, 2}}
    }),
    J(6, new int[][][]{
        {{0, 0}, {0, 1}, {1, 1}, {2, 1}},
        {{1, 0}, {2, 0}, {1, 1}, {1, 2}},
        {{0, 1}, {1, 1}, {2, 1}, {2, 2}},
        {{1, 0}, {1, 1}, {0, 2}, {1, 2}}
    }),
    L(7, new int[][][]{
        {{2, 0}, {0, 1}, {1, 1}, {2, 1}},
        {{1, 0}, {1, 1}, {1, 2}, {2, 2}},
        {{0, 1}, {1, 1}, {2, 1}, {0, 2}},
        {{0, 0}, {1, 0}, {1, 1}, {1, 2}}
    });

    // SRS wall kick tests (dx, dy) in screen coordinates (y increases downward).
    private static final int[][][] JLSTZ_CW_KICKS = {
        {{0, 0}, {-1, 0}, {-1, -1}, {0, 2}, {-1, 2}}, // 0 -> 1
        {{0, 0}, {1, 0}, {1, 1}, {0, -2}, {1, -2}},   // 1 -> 2
        {{0, 0}, {1, 0}, {1, -1}, {0, 2}, {1, 2}},    // 2 -> 3
        {{0, 0}, {-1, 0}, {-1, 1}, {0, -2}, {-1, -2}} // 3 -> 0
    };

    private static final int[][][] I_CW_KICKS = {
        {{0, 0}, {-2, 0}, {1, 0}, {-2, 1}, {1, -2}},  // 0 -> 1
        {{0, 0}, {-1, 0}, {2, 0}, {-1, -2}, {2, 1}},  // 1 -> 2
        {{0, 0}, {2, 0}, {-1, 0}, {2, -1}, {-1, 2}},  // 2 -> 3
        {{0, 0}, {1, 0}, {-2, 0}, {1, 2}, {-2, -1}}   // 3 -> 0
    };

    private static final int[][][] O_KICKS = {
        {{0, 0}}, {{0, 0}}, {{0, 0}}, {{0, 0}}
    };

    private final int cellId;
    private final int[][][] rotations;

    TetrominoType(int cellId, int[][][] rotations) {
        this.cellId = cellId;
        this.rotations = rotations;
    }

    public int getCellId() {
        return cellId;
    }

    /**
     * Returns defensive copy of the 4 [x, y] local cell offsets for a rotation state (0..3).
     */
    public int[][] getOffsets(int rotation) {
        int r = Math.floorMod(rotation, 4);
        int[][] src = rotations[r];
        int[][] copy = new int[src.length][2];
        for (int i = 0; i < src.length; i++) {
            copy[i][0] = src[i][0];
            copy[i][1] = src[i][1];
        }
        return copy;
    }

    /**
     * Returns SRS wall kick (dx, dy) candidates when rotating from {@code fromRotation}
     * either clockwise or counter-clockwise.
     */
    public int[][] getWallKicks(int fromRotation, boolean clockwise) {
        int from = Math.floorMod(fromRotation, 4);
        if (this == O) {
            return copyPairs(O_KICKS[from]);
        }
        int[][][] table = (this == I) ? I_CW_KICKS : JLSTZ_CW_KICKS;
        if (clockwise) {
            return copyPairs(table[from]);
        }
        // Reverse of (to -> from) CW kicks gives (from -> to) CCW kicks negated.
        int to = Math.floorMod(from - 1, 4);
        int[][] cwReverse = table[to];
        int[][] ccw = new int[cwReverse.length][2];
        for (int i = 0; i < cwReverse.length; i++) {
            ccw[i][0] = -cwReverse[i][0];
            ccw[i][1] = -cwReverse[i][1];
        }
        return ccw;
    }

    private static int[][] copyPairs(int[][] src) {
        int[][] copy = new int[src.length][2];
        for (int i = 0; i < src.length; i++) {
            copy[i][0] = src[i][0];
            copy[i][1] = src[i][1];
        }
        return copy;
    }
}
