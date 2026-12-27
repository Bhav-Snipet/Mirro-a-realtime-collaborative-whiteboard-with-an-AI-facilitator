package com.mirro.api.common;

public enum BoardRole {
    VIEWER(1),
    COMMENTER(2),
    EDITOR(3),
    OWNER(4);

    private final int level;

    BoardRole(int level) {
        this.level = level;
    }

    public int level() {
        return level;
    }

    public boolean canView() {
        return this.level >= VIEWER.level;
    }

    public boolean canComment() {
        return this.level >= COMMENTER.level;
    }

    public boolean canEdit() {
        return this.level >= EDITOR.level;
    }

    public boolean isOwner() {
        return this == OWNER;
    }

    public static BoardRole max(BoardRole a, BoardRole b) {
        if (a == null) return b;
        if (b == null) return a;
        return a.level >= b.level ? a : b;
    }

    public static BoardRole parse(String raw) {
        if (raw == null || raw.isBlank()) {
            throw ApiException.badRequest("Role is required");
        }
        try {
            return BoardRole.valueOf(raw.trim().toUpperCase());
        } catch (IllegalArgumentException ex) {
            throw ApiException.badRequest("Invalid role: " + raw);
        }
    }
}

