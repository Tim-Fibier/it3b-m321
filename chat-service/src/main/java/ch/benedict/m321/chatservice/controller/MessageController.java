package ch.benedict.m321.chatservice.controller;

import ch.benedict.m321.chatservice.dto.AcceptedResponse;
import ch.benedict.m321.chatservice.dto.ChatMessage;
import ch.benedict.m321.chatservice.dto.SendMessageRequest;
import ch.benedict.m321.chatservice.history.MessageHistoryRepository;
import ch.benedict.m321.chatservice.service.MessageService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

/**
 * Die interne REST-Schnittstelle des chat-service für Nachrichten.
 *
 * Erreichbar ist sie nur aus dem Docker-Netz: Der Browser kommt über den
 * gateway, der /api/messages hierher weiterleitet. Deshalb prüft dieser
 * Dienst kein Token und braucht kein CORS.
 */
@RestController
@RequiredArgsConstructor
@Slf4j
public class MessageController {

    private final MessageService messageService;
    private final MessageHistoryRepository messageHistoryRepository;

    /**
     * Nimmt eine Nachricht entgegen.
     *
     * Antwort ist 202 und nicht 201, weil die Nachricht angenommen, aber
     * noch nirgends gespeichert ist. Der Statuscode sagt genau das aus,
     * was das System tut.
     */
    @PostMapping("/messages")
    public ResponseEntity<AcceptedResponse> send(@Valid @RequestBody SendMessageRequest request) {
        AcceptedResponse response = messageService.accept(request);
        return ResponseEntity.accepted().body(response);
    }

    /**
     * Liefert den Verlauf eines Raums: die neuesten 50 Nachrichten, älteste
     * zuerst. Die Oberfläche ruft das beim Betreten eines Raums auf (S2).
     *
     * Fehlt roomId oder ist es keine UUID, antwortet Spring selbst mit 400.
     * Ist die Datenbank weg, kommt 503 statt 500: Der Aufrufer soll wissen,
     * dass sich ein späterer Versuch lohnt.
     */
    @GetMapping("/messages")
    public List<ChatMessage> history(@RequestParam("roomId") UUID roomId) {
        try {
            return messageHistoryRepository.findLatest(roomId);
        } catch (DataAccessException exception) {
            log.warn("History for room {} not available: {}", roomId, exception.getMessage());
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Verlauf nicht erreichbar");
        }
    }
}
