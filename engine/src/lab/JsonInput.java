package lab;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** JSON reader for market data responses. Prices and sizes remain numbers throughout decoding. */
final class JsonInput {
    private final String source;
    private int cursor;

    private JsonInput(String source) {
        this.source = source;
    }

    static Object parse(String source) {
        var reader = new JsonInput(source);
        Object value = reader.value(0);
        reader.whitespace();
        if (reader.cursor != source.length()) throw invalid();
        return value;
    }

    static Map<?, ?> object(Object value) {
        if (value instanceof Map<?, ?> object) return object;
        throw invalid();
    }

    static List<?> array(Object value) {
        if (value instanceof List<?> array) return array;
        throw invalid();
    }

    static String string(Object value) {
        if (value instanceof String string) return string;
        throw invalid();
    }

    static double number(Object value) {
        if (value instanceof Number number && Double.isFinite(number.doubleValue())) return number.doubleValue();
        throw invalid();
    }

    private Object value(int depth) {
        whitespace();
        if (cursor >= source.length() || depth > 64) throw invalid();
        return switch (source.charAt(cursor)) {
            case '{' -> object(depth + 1);
            case '[' -> array(depth + 1);
            case '"' -> quoted();
            case 't' -> literal("true", true);
            case 'f' -> literal("false", false);
            case 'n' -> literal("null", null);
            default -> numeric();
        };
    }

    private Map<String, Object> object(int depth) {
        cursor++;
        var fields = new LinkedHashMap<String, Object>();
        if (take('}')) return fields;
        do {
            whitespace();
            String key = quoted();
            if (!take(':') || fields.containsKey(key)) throw invalid();
            fields.put(key, value(depth));
        } while (take(','));
        if (!take('}')) throw invalid();
        return fields;
    }

    private List<Object> array(int depth) {
        cursor++;
        var items = new ArrayList<>();
        if (take(']')) return items;
        do {
            items.add(value(depth));
        } while (take(','));
        if (!take(']')) throw invalid();
        return items;
    }

    private String quoted() {
        if (cursor >= source.length() || source.charAt(cursor++) != '"') throw invalid();
        var result = new StringBuilder();
        while (cursor < source.length()) {
            char character = source.charAt(cursor++);
            if (character == '"') return result.toString();
            if (character < 0x20) throw invalid();
            if (character != '\\') {
                result.append(character);
                continue;
            }
            if (cursor >= source.length()) throw invalid();
            result.append(switch (source.charAt(cursor++)) {
                case '"', '/', '\\' -> source.charAt(cursor - 1);
                case 'b' -> '\b';
                case 'f' -> '\f';
                case 'n' -> '\n';
                case 'r' -> '\r';
                case 't' -> '\t';
                case 'u' -> unicode();
                default -> throw invalid();
            });
        }
        throw invalid();
    }

    private char unicode() {
        if (source.length() - cursor < 4) throw invalid();
        int codePoint = 0;
        for (int i = 0; i < 4; i++) {
            int digit = Character.digit(source.charAt(cursor++), 16);
            if (digit < 0) throw invalid();
            codePoint = codePoint * 16 + digit;
        }
        return (char) codePoint;
    }

    private Object literal(String spelling, Object value) {
        if (!source.startsWith(spelling, cursor)) throw invalid();
        cursor += spelling.length();
        return value;
    }

    private double numeric() {
        int start = cursor;
        if (peek('-')) cursor++;
        if (peek('0')) cursor++;
        else digits();
        if (peek('.')) {
            cursor++;
            digits();
        }
        if (peek('e') || peek('E')) {
            cursor++;
            if (peek('+') || peek('-')) cursor++;
            digits();
        }
        return number(Double.parseDouble(source.substring(start, cursor)));
    }

    private void digits() {
        int start = cursor;
        while (cursor < source.length() && source.charAt(cursor) >= '0' && source.charAt(cursor) <= '9') cursor++;
        if (cursor == start) throw invalid();
    }

    private boolean take(char character) {
        whitespace();
        if (!peek(character)) return false;
        cursor++;
        return true;
    }

    private boolean peek(char character) {
        return cursor < source.length() && source.charAt(cursor) == character;
    }

    private void whitespace() {
        while (cursor < source.length() && " \t\r\n".indexOf(source.charAt(cursor)) >= 0) cursor++;
    }

    private static IllegalArgumentException invalid() {
        return new IllegalArgumentException("Invalid market data JSON");
    }
}
