package ch.benedict.m321.chatservice.controller;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Prüft GET /messages über HTTP gegen eine echte PostgreSQL: Statuscode,
 * Format und Reihenfolge, so wie die Oberfläche sie sieht. Die Auswahl der
 * neuesten 50 prüft MessageHistoryRepositoryIntegrationTest im Detail.
 *
 * Die Tabelle entsteht einmal pro Klasse aus message-table.sql. Jeder Test
 * benutzt einen eigenen Raum, darum stören sich die Tests nicht.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
@Sql(scripts = "/message-table.sql", executionPhase = Sql.ExecutionPhase.BEFORE_TEST_CLASS)
class MessageHistoryControllerIntegrationTest {

    /** Ein fester Zeitpunkt, damit die Reihenfolge in den Tests klar ist. */
    private static final Instant T0 = Instant.parse("2026-12-11T08:00:00Z");

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    /**
     * Der Verlauf kommt als JSON-Liste mit allen sechs Feldern, die älteste
     * Nachricht zuerst, auch wenn sie später eingefügt wurde.
     */
    @Test
    void returnsHistoryAsJsonOldestFirst() throws Exception {
        UUID roomId = UUID.randomUUID();
        insert(roomId, T0.plusSeconds(2), "zweite");
        insert(roomId, T0.plusSeconds(1), "erste");

        mockMvc.perform(get("/messages").param("roomId", roomId.toString()))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("application/json"))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].content").value("erste"))
                .andExpect(jsonPath("$[1].content").value("zweite"))
                .andExpect(jsonPath("$[0].id").exists())
                .andExpect(jsonPath("$[0].roomId").value(roomId.toString()))
                .andExpect(jsonPath("$[0].senderId").value("anna"))
                .andExpect(jsonPath("$[0].senderName").value("Anna Muster"))
                .andExpect(jsonPath("$[0].sentAt").value("2026-12-11T08:00:01Z"));
    }

    /** Ein Raum ohne Nachrichten ist kein Fehler: 200 mit leerer Liste. */
    @Test
    void returnsEmptyListForEmptyRoom() throws Exception {
        UUID roomId = UUID.randomUUID();

        mockMvc.perform(get("/messages").param("roomId", roomId.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    /** Ohne roomId weiss der Server nicht, welchen Verlauf die Seite will. */
    @Test
    void rejectsMissingRoomId() throws Exception {
        mockMvc.perform(get("/messages"))
                .andExpect(status().isBadRequest());
    }

    /** Eine roomId, die keine UUID ist, kann zu keinem Raum gehören. */
    @Test
    void rejectsRoomIdThatIsNoUuid() throws Exception {
        mockMvc.perform(get("/messages").param("roomId", "raum-a"))
                .andExpect(status().isBadRequest());
    }

    /** Fügt eine Nachricht ein, so wie es der batch-writer tut. */
    private void insert(UUID roomId, Instant sentAt, String content) {
        UUID id = UUID.randomUUID();
        OffsetDateTime sentAtUtc = OffsetDateTime.ofInstant(sentAt, ZoneOffset.UTC);
        jdbcTemplate.update(
                "INSERT INTO message (id, room_id, sender_id, sender_name, content, sent_at) VALUES (?, ?, ?, ?, ?, ?)",
                id, roomId, "anna", "Anna Muster", content, sentAtUtc);
    }
}
