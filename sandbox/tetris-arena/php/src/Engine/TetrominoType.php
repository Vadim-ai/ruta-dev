<?php

declare(strict_types=1);

namespace TetrisArena\Engine;

/**
 * Standard 7 Tetris tetrominoes with SRS rotation matrices and wall-kick tables.
 */
enum TetrominoType: string
{
    case I = 'I';
    case O = 'O';
    case T = 'T';
    case S = 'S';
    case Z = 'Z';
    case J = 'J';
    case L = 'L';

    /**
     * Returns the 4 local cell offsets [x, y] for a given rotation state (0..3).
     *
     * @return list<array{int, int}>
     */
    public function cells(int $rotation): array
    {
        $rot = (($rotation % 4) + 4) % 4;

        return match ($this) {
            self::I => match ($rot) {
                0 => [[0, 1], [1, 1], [2, 1], [3, 1]],
                1 => [[2, 0], [2, 1], [2, 2], [2, 3]],
                2 => [[0, 2], [1, 2], [2, 2], [3, 2]],
                3 => [[1, 0], [1, 1], [1, 2], [1, 3]],
            },
            self::O => [[1, 0], [2, 0], [1, 1], [2, 1]],
            self::T => match ($rot) {
                0 => [[1, 0], [0, 1], [1, 1], [2, 1]],
                1 => [[1, 0], [1, 1], [2, 1], [1, 2]],
                2 => [[0, 1], [1, 1], [2, 1], [1, 2]],
                3 => [[1, 0], [0, 1], [1, 1], [1, 2]],
            },
            self::S => match ($rot) {
                0 => [[1, 0], [2, 0], [0, 1], [1, 1]],
                1 => [[1, 0], [1, 1], [2, 1], [2, 2]],
                2 => [[1, 1], [2, 1], [0, 2], [1, 2]],
                3 => [[0, 0], [0, 1], [1, 1], [1, 2]],
            },
            self::Z => match ($rot) {
                0 => [[0, 0], [1, 0], [1, 1], [2, 1]],
                1 => [[2, 0], [1, 1], [2, 1], [1, 2]],
                2 => [[0, 1], [1, 1], [1, 2], [2, 2]],
                3 => [[1, 0], [0, 1], [1, 1], [0, 2]],
            },
            self::J => match ($rot) {
                0 => [[0, 0], [0, 1], [1, 1], [2, 1]],
                1 => [[1, 0], [2, 0], [1, 1], [1, 2]],
                2 => [[0, 1], [1, 1], [2, 1], [2, 2]],
                3 => [[1, 0], [1, 1], [0, 2], [1, 2]],
            },
            self::L => match ($rot) {
                0 => [[2, 0], [0, 1], [1, 1], [2, 1]],
                1 => [[1, 0], [1, 1], [1, 2], [2, 2]],
                2 => [[0, 1], [1, 1], [2, 1], [0, 2]],
                3 => [[0, 0], [1, 0], [1, 1], [1, 2]],
            },
        };
    }

    /**
     * Returns SRS wall-kick [dx, dy] offsets in board coordinates (+y down).
     *
     * @return list<array{int, int}>
     */
    public function wallKicks(int $fromRotation, RotationDirection $direction): array
    {
        if ($this === self::O) {
            return [[0, 0]];
        }

        $from = (($fromRotation % 4) + 4) % 4;
        $to = $direction === RotationDirection::Clockwise
            ? ($from + 1) % 4
            : ($from + 3) % 4;

        $cwTable = $this === self::I
            ? [
                '0>1' => [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
                '1>2' => [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
                '2>3' => [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
                '3>0' => [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
            ]
            : [
                '0>1' => [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
                '1>2' => [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
                '2>3' => [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
                '3>0' => [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
            ];

        if ($direction === RotationDirection::Clockwise) {
            return $cwTable["{$from}>{$to}"];
        }

        // Counter-clockwise kicks are the negation of the reverse clockwise transition.
        $reverse = $cwTable["{$to}>{$from}"];
        $kicks = [];
        foreach ($reverse as [$dx, $dy]) {
            $kicks[] = [-$dx, -$dy];
        }

        return $kicks;
    }
}
