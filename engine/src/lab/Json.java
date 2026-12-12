package lab;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.lang.reflect.RecordComponent;

final class Json {
    @Retention(RetentionPolicy.RUNTIME)
    @Target(ElementType.RECORD_COMPONENT)
    @interface OmitIfNull {}

    private record Field(RecordComponent component, boolean omitIfNull) {}

    private static final ClassValue<Field[]> RECORD_FIELDS = new ClassValue<>() {
        @Override
        protected Field[] computeValue(Class<?> type) {
            return java.util.Arrays.stream(type.getRecordComponents())
                    .map(component -> new Field(component, component.isAnnotationPresent(OmitIfNull.class)))
                    .toArray(Field[]::new);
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
        boolean first = true;
        for (var field : RECORD_FIELDS.get(value.getClass())) {
            try {
                var member = field.component().getAccessor().invoke(value);
                if (member == null && field.omitIfNull()) continue;
                if (!first) out.append(',');
                first = false;
                quote(field.component().getName(), out);
                out.append(':');
                write(member, out);
            } catch (ReflectiveOperationException e) {
                throw new IllegalStateException("Cannot serialize " + field.component().getName(), e);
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
