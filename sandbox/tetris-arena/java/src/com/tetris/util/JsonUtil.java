package com.tetris.util;

import com.tetris.engine.Piece;
import com.tetris.engine.TetrisGame;
import com.tetris.repo.ScoreRecord;
import com.tetris.security.ValidationException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Dependency-free, bounded JSON parser and XSS-safe JSON serializer.
 */
public final class JsonUtil {
    private static final int MAX_DEPTH = 16;
    private static final int MAX_KEYS = 64;
    private static final int MAX_STRING_LEN = 4096;

    private JsonUtil() {
    }

    public static String escapeString(String s) {
        if (s == null) {
            return "null";
        }
        StringBuilder sb = new StringBuilder(s.length() + 8);
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"':
                    sb.append("\\\"");
                    break;
                case '\\':
                    sb.append("\\\\");
                    break;
                case '\b':
                    sb.append("\\b");
                    break;
                case '\f':
                    sb.append("\\f");
                    break;
                case '\n':
                    sb.append("\\n");
                    break;
                case '\r':
                    sb.append("\\r");
                    break;
                case '\t':
                    sb.append("\\t");
                    break;
                // Escape HTML-sensitive characters for XSS defense-in-depth
                case '<':
                    sb.append("\\u003c");
                    break;
                case '>':
                    sb.append("\\u003e");
                    break;
                case '&':
                    sb.append("\\u0026");
                    break;
                case '/':
                    sb.append("\\/");
                    break;
                default:
                    if (c < 0x20 || c == '\u2028' || c == '\u2029') {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
                    break;
            }
        }
        sb.append('"');
        return sb.toString();
    }

    public static String errorJson(String message) {
        return "{\"error\":" + escapeString(message) + "}";
    }

    public static String gameSnapshotToJson(TetrisGame.GameSnapshot snap) {
        StringBuilder sb = new StringBuilder(1024);
        sb.append('{');
        sb.append("\"id\":").append(escapeString(snap.getId())).append(',');
        sb.append("\"width\":").append(TetrisGame.WIDTH).append(',');
        sb.append("\"height\":").append(TetrisGame.HEIGHT).append(',');
        sb.append("\"score\":").append(snap.getScore()).append(',');
        sb.append("\"lines\":").append(snap.getLines()).append(',');
        sb.append("\"level\":").append(snap.getLevel()).append(',');
        sb.append("\"gameOver\":").append(snap.isGameOver()).append(',');
        sb.append("\"nextPiece\":").append(
            snap.getNextPiece() == null ? "null" : escapeString(snap.getNextPiece().name())
        ).append(',');
        sb.append("\"ghostY\":").append(snap.getGhostY()).append(',');
        sb.append("\"activePiece\":");
        Piece active = snap.getActivePiece();
        if (active == null) {
            sb.append("null");
        } else {
            sb.append('{');
            sb.append("\"type\":").append(escapeString(active.getType().name())).append(',');
            sb.append("\"rotation\":").append(active.getRotation()).append(',');
            sb.append("\"x\":").append(active.getX()).append(',');
            sb.append("\"y\":").append(active.getY()).append(',');
            sb.append("\"cells\":[");
            int[][] cells = active.getBoardCells();
            for (int i = 0; i < cells.length; i++) {
                if (i > 0) {
                    sb.append(',');
                }
                sb.append('[').append(cells[i][0]).append(',').append(cells[i][1]).append(']');
            }
            sb.append("]}");
        }
        sb.append(",\"board\":[");
        int[][] board = snap.getBoard();
        for (int r = 0; r < board.length; r++) {
            if (r > 0) {
                sb.append(',');
            }
            sb.append('[');
            for (int c = 0; c < board[r].length; c++) {
                if (c > 0) {
                    sb.append(',');
                }
                sb.append(board[r][c]);
            }
            sb.append(']');
        }
        sb.append("],");
        sb.append("\"createdAt\":").append(escapeString(snap.getCreatedAt().toString())).append(',');
        sb.append("\"updatedAt\":").append(escapeString(snap.getUpdatedAt().toString()));
        sb.append('}');
        return sb.toString();
    }

    public static String scoreRecordToJson(ScoreRecord rec) {
        StringBuilder sb = new StringBuilder(192);
        sb.append('{');
        sb.append("\"id\":").append(rec.getId()).append(',');
        sb.append("\"playerName\":").append(escapeString(rec.getPlayerName())).append(',');
        sb.append("\"score\":").append(rec.getScore()).append(',');
        sb.append("\"lines\":").append(rec.getLines()).append(',');
        sb.append("\"level\":").append(rec.getLevel()).append(',');
        sb.append("\"createdAt\":").append(escapeString(rec.getCreatedAt().toString()));
        sb.append('}');
        return sb.toString();
    }

    public static String scoreListToJson(List<ScoreRecord> records) {
        StringBuilder sb = new StringBuilder(256);
        sb.append("{\"scores\":[");
        for (int i = 0; i < records.size(); i++) {
            if (i > 0) {
                sb.append(',');
            }
            sb.append(scoreRecordToJson(records.get(i)));
        }
        sb.append("]}");
        return sb.toString();
    }

    public static Map<String, Object> parseObject(String json) {
        if (json == null || json.trim().isEmpty()) {
            throw new ValidationException("Request body must be a JSON object");
        }
        Parser parser = new Parser(json);
        Object value = parser.parseRoot();
        if (!(value instanceof Map)) {
            throw new ValidationException("Request body must be a JSON object");
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> map = (Map<String, Object>) value;
        return map;
    }

    public static String getOptionalString(Map<String, Object> map, String key) {
        Object val = map.get(key);
        if (val == null) {
            return null;
        }
        if (!(val instanceof String)) {
            throw new ValidationException(key + " must be a string");
        }
        return (String) val;
    }

    public static long getRequiredLong(Map<String, Object> map, String key) {
        Object val = map.get(key);
        if (val == null) {
            throw new ValidationException(key + " is required");
        }
        if (val instanceof Long) {
            return (Long) val;
        }
        if (val instanceof Integer) {
            return ((Integer) val).longValue();
        }
        throw new ValidationException(key + " must be an integer");
    }

    public static int getRequiredInt(Map<String, Object> map, String key) {
        long val = getRequiredLong(map, key);
        if (val < Integer.MIN_VALUE || val > Integer.MAX_VALUE) {
            throw new ValidationException(key + " out of integer range");
        }
        return (int) val;
    }

    private static final class Parser {
        private final String src;
        private int pos;

        Parser(String src) {
            this.src = src;
        }

        Object parseRoot() {
            skipWhitespace();
            Object val = parseValue(0);
            skipWhitespace();
            if (pos < src.length()) {
                throw new ValidationException("Unexpected trailing characters in JSON");
            }
            return val;
        }

        private Object parseValue(int depth) {
            if (depth > MAX_DEPTH) {
                throw new ValidationException("JSON nesting exceeds maximum depth");
            }
            skipWhitespace();
            if (pos >= src.length()) {
                throw new ValidationException("Unexpected end of JSON input");
            }
            char c = src.charAt(pos);
            switch (c) {
                case '{':
                    return parseObject(depth + 1);
                case '[':
                    return parseArray(depth + 1);
                case '"':
                    return parseString();
                case 't':
                    return parseLiteral("true", Boolean.TRUE);
                case 'f':
                    return parseLiteral("false", Boolean.FALSE);
                case 'n':
                    return parseLiteral("null", null);
                default:
                    if (c == '-' || (c >= '0' && c <= '9')) {
                        return parseNumber();
                    }
                    throw new ValidationException("Malformed JSON value");
            }
        }

        private Map<String, Object> parseObject(int depth) {
            pos++; // '{'
            skipWhitespace();
            Map<String, Object> map = new LinkedHashMap<>();
            if (pos < src.length() && src.charAt(pos) == '}') {
                pos++;
                return map;
            }
            while (true) {
                if (map.size() >= MAX_KEYS) {
                    throw new ValidationException("JSON object exceeds maximum key count");
                }
                skipWhitespace();
                if (pos >= src.length() || src.charAt(pos) != '"') {
                    throw new ValidationException("Expected string key in JSON object");
                }
                String key = parseString();
                skipWhitespace();
                if (pos >= src.length() || src.charAt(pos) != ':') {
                    throw new ValidationException("Expected ':' in JSON object");
                }
                pos++;
                Object val = parseValue(depth);
                map.put(key, val);
                skipWhitespace();
                if (pos >= src.length()) {
                    throw new ValidationException("Unterminated JSON object");
                }
                char next = src.charAt(pos++);
                if (next == '}') {
                    return map;
                }
                if (next != ',') {
                    throw new ValidationException("Expected ',' or '}' in JSON object");
                }
            }
        }

        private List<Object> parseArray(int depth) {
            pos++; // '['
            skipWhitespace();
            List<Object> list = new ArrayList<>();
            if (pos < src.length() && src.charAt(pos) == ']') {
                pos++;
                return list;
            }
            while (true) {
                if (list.size() >= MAX_KEYS) {
                    throw new ValidationException("JSON array exceeds maximum element count");
                }
                list.add(parseValue(depth));
                skipWhitespace();
                if (pos >= src.length()) {
                    throw new ValidationException("Unterminated JSON array");
                }
                char next = src.charAt(pos++);
                if (next == ']') {
                    return list;
                }
                if (next != ',') {
                    throw new ValidationException("Expected ',' or ']' in JSON array");
                }
            }
        }

        private String parseString() {
            pos++; // '"'
            StringBuilder sb = new StringBuilder();
            while (pos < src.length()) {
                if (sb.length() >= MAX_STRING_LEN) {
                    throw new ValidationException("JSON string exceeds maximum length");
                }
                char c = src.charAt(pos++);
                if (c == '"') {
                    return sb.toString();
                }
                if (c < 0x20) {
                    throw new ValidationException("Unescaped control character in JSON string");
                }
                if (c == '\\') {
                    if (pos >= src.length()) {
                        throw new ValidationException("Unterminated escape in JSON string");
                    }
                    char esc = src.charAt(pos++);
                    switch (esc) {
                        case '"':
                        case '\\':
                        case '/':
                            sb.append(esc);
                            break;
                        case 'b':
                            sb.append('\b');
                            break;
                        case 'f':
                            sb.append('\f');
                            break;
                        case 'n':
                            sb.append('\n');
                            break;
                        case 'r':
                            sb.append('\r');
                            break;
                        case 't':
                            sb.append('\t');
                            break;
                        case 'u':
                            if (pos + 4 > src.length()) {
                                throw new ValidationException("Invalid unicode escape in JSON string");
                            }
                            String hex = src.substring(pos, pos + 4);
                            pos += 4;
                            try {
                                sb.append((char) Integer.parseInt(hex, 16));
                            } catch (NumberFormatException ex) {
                                throw new ValidationException("Invalid unicode escape in JSON string");
                            }
                            break;
                        default:
                            throw new ValidationException("Invalid escape sequence in JSON string");
                    }
                } else {
                    sb.append(c);
                }
            }
            throw new ValidationException("Unterminated JSON string");
        }

        private Object parseLiteral(String literal, Object result) {
            if (!src.startsWith(literal, pos)) {
                throw new ValidationException("Invalid JSON literal");
            }
            pos += literal.length();
            return result;
        }

        private Number parseNumber() {
            int start = pos;
            if (src.charAt(pos) == '-') {
                pos++;
            }
            if (pos >= src.length() || !Character.isDigit(src.charAt(pos))) {
                throw new ValidationException("Invalid JSON number");
            }
            if (src.charAt(pos) == '0') {
                pos++;
            } else {
                while (pos < src.length() && Character.isDigit(src.charAt(pos))) {
                    pos++;
                }
            }
            boolean isFloat = false;
            if (pos < src.length() && src.charAt(pos) == '.') {
                isFloat = true;
                pos++;
                if (pos >= src.length() || !Character.isDigit(src.charAt(pos))) {
                    throw new ValidationException("Invalid JSON fraction");
                }
                while (pos < src.length() && Character.isDigit(src.charAt(pos))) {
                    pos++;
                }
            }
            if (pos < src.length() && (src.charAt(pos) == 'e' || src.charAt(pos) == 'E')) {
                isFloat = true;
                pos++;
                if (pos < src.length() && (src.charAt(pos) == '+' || src.charAt(pos) == '-')) {
                    pos++;
                }
                if (pos >= src.length() || !Character.isDigit(src.charAt(pos))) {
                    throw new ValidationException("Invalid JSON exponent");
                }
                while (pos < src.length() && Character.isDigit(src.charAt(pos))) {
                    pos++;
                }
            }
            String numStr = src.substring(start, pos);
            try {
                if (isFloat) {
                    return Double.parseDouble(numStr);
                }
                return Long.parseLong(numStr);
            } catch (NumberFormatException ex) {
                throw new ValidationException("Numeric value out of range");
            }
        }

        private void skipWhitespace() {
            while (pos < src.length()) {
                char c = src.charAt(pos);
                if (c == ' ' || c == '\t' || c == '\n' || c == '\r') {
                    pos++;
                } else {
                    break;
                }
            }
        }
    }
}
