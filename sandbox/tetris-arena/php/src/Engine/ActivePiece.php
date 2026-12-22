<?php

declare(strict_types=1);

namespace TetrisArena\Engine;

/**
 * Immutable representation of the currently falling tetromino.
 */
final class ActivePiece
{
    public readonly int $rotation;

    public function __construct(
        public readonly TetrominoType $type,
        public readonly int $x,
        public readonly int $y,
        int $rotation = 0,
    ) {
        $this->rotation = (($rotation % 4) + 4) % 4;
    }

    public static function spawn(TetrominoType $type): self
    {
        return new self($type, 3, 0, 0);
    }

    /**
     * Returns absolute board [x, y] coordinates occupied by this piece.
     *
     * @return list<array{int, int}>
     */
    public function boardCells(): array
    {
        $cells = [];
        foreach ($this->type->cells($this->rotation) as [$cx, $cy]) {
            $cells[] = [$this->x + $cx, $this->y + $cy];
        }

        return $cells;
    }

    public function translated(int $dx, int $dy): self
    {
        return new self($this->type, $this->x + $dx, $this->y + $dy, $this->rotation);
    }

    public function rotated(RotationDirection $direction, int $dx = 0, int $dy = 0): self
    {
        $nextRotation = $direction === RotationDirection::Clockwise
            ? ($this->rotation + 1) % 4
            : ($this->rotation + 3) % 4;

        return new self($this->type, $this->x + $dx, $this->y + $dy, $nextRotation);
    }

    /**
     * @return array{type: string, x: int, y: int, rotation: int, cells: list<array{int, int}>}
     */
    public function toArray(): array
    {
        return [
            'type' => $this->type->value,
            'x' => $this->x,
            'y' => $this->y,
            'rotation' => $this->rotation,
            'cells' => $this->boardCells(),
        ];
    }

    /**
     * @param array<string, mixed> $data
     */
    public static function fromArray(array $data): self
    {
        return new self(
            TetrominoType::from((string) ($data['type'] ?? '')),
            (int) ($data['x'] ?? 0),
            (int) ($data['y'] ?? 0),
            (int) ($data['rotation'] ?? 0),
        );
    }
}
