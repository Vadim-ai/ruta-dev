<?php

declare(strict_types=1);

namespace TetrisArena;

/**
 * Minimal PSR-4 autoloader for the TetrisArena namespace.
 */
final class Autoloader
{
    private static bool $registered = false;

    public static function register(?string $baseDir = null): void
    {
        if (self::$registered) {
            return;
        }

        $root = $baseDir ?? __DIR__;
        $prefix = 'TetrisArena\\';
        $prefixLen = strlen($prefix);

        spl_autoload_register(static function (string $class) use ($root, $prefix, $prefixLen): void {
            if (strncmp($class, $prefix, $prefixLen) !== 0) {
                return;
            }

            $relative = substr($class, $prefixLen);
            $file = $root . DIRECTORY_SEPARATOR . str_replace('\\', DIRECTORY_SEPARATOR, $relative) . '.php';

            if (is_file($file)) {
                require_once $file;
            }
        });

        self::$registered = true;
    }
}
