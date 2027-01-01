package lab.orders;
import static org.junit.jupiter.api.Assertions.*;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

class OrdersTest {
    @Test void emptySkuRejectedBeforeAnyNetworkOrDatabaseCall() {
        var db = new JdbcTemplate();
        var client = RestClient.create();
        var orders = new OrdersController(db, client);
        var error = assertThrows(ResponseStatusException.class,
            () -> orders.put(UUID.randomUUID(), new OrdersController.Request(" ")));
        assertEquals(400, error.getStatusCode().value());
    }
}
