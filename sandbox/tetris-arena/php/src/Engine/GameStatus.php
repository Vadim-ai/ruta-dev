<?php

declare(strict_types=1);

namespace TetrisArena\Engine;

enum GameStatus: string
{
    case Active = 'active';
    case GameOver = 'game_over';
}
