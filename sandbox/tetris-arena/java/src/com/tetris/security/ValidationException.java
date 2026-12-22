package com.tetris.security;

/**
 * Thrown when client input fails security or schema validation.
 */
public final class ValidationException extends RuntimeException {
    private static final long serialVersionUID = 1L;

    public ValidationException(String message) {
        super(message);
    }
}
