package com.mirro.worker;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class OfflineAiEngineTests {
    private final OfflineAiEngine engine = new OfflineAiEngine();

    @Test
    void clustersStickiesIntoThemedFrames() {
        List<BoardObj> stickies = List.of(
                new BoardObj("s1", "sticky", 0, 0, 200, 150, "Fix slow Redis latency", "#FEF08A", null, null),
                new BoardObj("s2", "sticky", 220, 0, 200, 150, "Scale API load speed", "#FEF08A", null, null),
                new BoardObj("s3", "sticky", 0, 200, 200, 150, "Add RBAC JWT auth check", "#BBF7D0", null, null)
        );
        var res = engine.clusterStickies(stickies, 50, 50);
        assertThat(res.engine()).isEqualTo("offline-keywords");
        assertThat(res.themes().size()).isGreaterThanOrEqualTo(2);
        assertThat(res.ops()).hasSizeGreaterThanOrEqualTo(5);
    }

    @Test
    void plansUrlShortenerDiagramWithNodesAndConnectors() {
        var res = engine.planDiagram("draw the architecture of a URL shortener", 100, 100);
        assertThat(res.nodeCount()).isGreaterThanOrEqualTo(6);
        assertThat(res.edgeCount()).isGreaterThanOrEqualTo(6);
        assertThat(res.title()).contains("URL Shortener");
    }

    @Test
    void summarizesBoardAndDetectsActionItems() {
        List<BoardObj> objs = List.of(
                new BoardObj("s1", "sticky", 0, 0, 200, 150, "Need to fix mobile button UI", "#FEF08A", null, null),
                new BoardObj("r1", "rect", 300, 0, 180, 90, "Postgres DB", "#1E293B", null, null)
        );
        var res = engine.summarizeBoard(objs, 500, 0);
        assertThat(res.summary()).contains("2 items");
        assertThat(res.actionItems()).isNotEmpty();
        assertThat(res.ops()).hasSize(3);
    }

    @Test
    void critiquesSingleDatabaseWithoutReplicaOrCache() {
        List<BoardObj> objs = List.of(
                new BoardObj("n1", "rect", 0, 0, 180, 80, "API Service", "#4F46E5", null, null),
                new BoardObj("n2", "rect", 300, 0, 180, 80, "Postgres Database", "#047857", null, null),
                new BoardObj("c1", "connector", 180, 40, 120, 10, "", "#818CF8", "n1", "n2")
        );
        var res = engine.critiqueDesign(objs, "reliability");
        assertThat(res.findings()).isNotEmpty();
        assertThat(String.valueOf(res.findings().get(0).get("severity"))).isEqualTo("HIGH");
        assertThat(String.valueOf(res.findings().get(0).get("body"))).contains("Single point of failure");
    }
}

