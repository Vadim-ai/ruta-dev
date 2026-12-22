<?php

declare(strict_types=1);

namespace TetrisArena\Engine;

enum MoveDirection: string
{
    case Left = 'left';
    case Right = 'right';
    case Down = 'down';
}
