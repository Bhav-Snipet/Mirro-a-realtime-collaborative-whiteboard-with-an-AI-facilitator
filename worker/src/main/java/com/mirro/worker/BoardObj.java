package com.mirro.worker;

import java.util.Map;

public record BoardObj(
        String id,
        String type,
        double x,
        double y,
        double w,
        double h,
        String text,
        String color,
        String fromId,
        String toId
) {
    public static BoardObj fromMap(Map<String, Object> m) {
        return new BoardObj(
                str(m.get("id")),
                str(m.get("type")).toLowerCase(),
                num(m.get("x"), 0),
                num(m.get("y"), 0),
                num(m.get("w"), 180),
                num(m.get("h"), 100),
                str(m.get("text")),
                str(m.get("color")),
                m.get("fromId") != null ? str(m.get("fromId")) : null,
                m.get("toId") != null ? str(m.get("toId")) : null
        );
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    private static double num(Object o, double fallback) {
        if (o instanceof Number n) return n.doubleValue();
        try {
            return o == null ? fallback : Double.parseDouble(String.valueOf(o));
        } catch (NumberFormatException ex) {
            return fallback;
        }
    }
}

