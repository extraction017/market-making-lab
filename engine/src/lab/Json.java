package lab;

import java.lang.reflect.RecordComponent;

final class Json {
    private static final ClassValue<RecordComponent[]> RECORD_FIELDS = new ClassValue<>() {
        @Override
        protected RecordComponent[] computeValue(Class<?> type) {
            return type.getRecordComponents();
        }
    };

    private Json() {}

    static String encode(Object value) {
        var out = new StringBuilder();
        write(value, out);
        return out.toString();
    }

    private static void write(Object value, StringBuilder out) {
        switch (value) {
            case null -> out.append("null");
            case Number number -> out.append(number);
            case Boolean bool -> out.append(bool);
            case String string -> quote(string, out);
            case Enum<?> constant -> quote(constant.name(), out);
            case Iterable<?> items -> {
                out.append('[');
                boolean first = true;
                for (Object item : items) {
                    if (!first) {
                        out.append(',');
                    }
                    write(item, out);
                    first = false;
                }
                out.append(']');
            }
            case Record record -> writeRecord(record, out);
            default -> throw new IllegalArgumentException("Unsupported JSON type " + value.getClass().getName());
        }
    }

    private static void writeRecord(Record value, StringBuilder out) {
        out.append('{');
        RecordComponent[] fields = RECORD_FIELDS.get(value.getClass());
        for (int i = 0; i < fields.length; i++) {
            if (i > 0) {
                out.append(',');
            }
            var field = fields[i];
            quote(field.getName(), out);
            out.append(':');
            try {
                write(field.getAccessor().invoke(value), out);
            } catch (ReflectiveOperationException e) {
                throw new IllegalStateException("Cannot serialize " + field.getName(), e);
            }
        }
        out.append('}');
    }

    private static void quote(String value, StringBuilder out) {
        out.append('"');
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            switch (ch) {
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                default -> {
                    if (ch < 32) {
                        out.append("\\u%04x".formatted((int) ch));
                    } else {
                        out.append(ch);
                    }
                }
            }
        }
        out.append('"');
    }
}
