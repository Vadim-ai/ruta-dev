<?php

declare(strict_types=1);

namespace TetrisArena\Engine;

/**
 * Standard 7-bag tetromino randomizer with optional deterministic seed for tests.
 */
final class PieceBag
{
    /** @var list<TetrominoType> */
    private array $queue;

    private ?int $seedState;

    /**
     * @param list<TetrominoType>|null $initialQueue
     */
    public function __construct(?array $initialQueue = null, ?int $seed = null)
    {
        $this->seedState = $seed;
        $this->queue = $initialQueue ?? [];
        if ($this->queue === []) {
            $this->refill();
        }
    }

    public function next(): TetrominoType
    {
        if (count($this->queue) <= 1) {
            $this->refill();
        }

        $piece = array_shift($this->queue);
        if ($piece === null) {
            $this->refill();
            $piece = array_shift($this->queue);
        }

        assert($piece instanceof TetrominoType);
        return $piece;
    }

    public function peek(): TetrominoType
    {
        if ($this->queue === []) {
            $this->refill();
        }

        return $this->queue[0];
    }

    /**
     * @return array{queue: list<string>, seedState: int|null}
     */
    public function toArray(): array
    {
        return [
            'queue' => array_map(static fn (TetrominoType $t): string => $t->value, $this->queue),
            'seedState' => $this->seedState,
        ];
    }

    /**
     * @param array<string, mixed> $data
     */
    public static function fromArray(array $data): self
    {
        $queue = [];
        if (is_array($data['queue'] ?? null)) {
            foreach ($data['queue'] as $item) {
                $queue[] = TetrominoType::from((string) $item);
            }
        }

        $seedState = isset($data['seedState']) && is_int($data['seedState']) ? $data['seedState'] : null;

        return new self($queue === [] ? null : $queue, $seedState);
    }

    private function refill(): void
    {
        $bag = TetrominoType::cases();
        $count = count($bag);

        for ($i = $count - 1; $i > 0; $i--) {
            $j = $this->nextInt(0, $i);
            [$bag[$i], $bag[$j]] = [$bag[$j], $bag[$i]];
        }

        foreach ($bag as $piece) {
            $this->queue[] = $piece;
        }
    }

    private function nextInt(int $min, int $max): int
    {
        if ($this->seedState === null) {
            return random_int($min, $max);
        }

        // Deterministic LCG (31-bit) when an explicit test seed is provided.
        $this->seedState = ($this->seedState * 1103515245 + 12345) & 0x7FFFFFFF;
        $range = $max - $min + 1;

        return $min + ($this->seedState % $range);
    }
}
