<?php

declare(strict_types=1);

namespace TetrisArena\Engine;

enum RotationDirection: string
{
    case Clockwise = 'cw';
    case CounterClockwise = 'ccw';
}
