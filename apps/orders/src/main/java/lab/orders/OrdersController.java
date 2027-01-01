package lab.orders;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/orders")
public class OrdersController {
    public record Order(UUID id, String sku, int priceCents) {}
    public record Product(String sku, int priceCents) {}
    public record Request(String sku) {}
    private final JdbcTemplate db;
    private final RestClient catalog;

    OrdersController(JdbcTemplate db, RestClient catalog) {
        this.db = db;
        this.catalog = catalog;
    }

    private List<Order> find(UUID id) {
        return db.query("SELECT id, sku, price_cents FROM orders WHERE id = ?",
            (row, i) -> new Order(row.getObject(1, UUID.class), row.getString(2), row.getInt(3)), id);
    }

    @GetMapping("/{id}")
    public Order get(@PathVariable UUID id) {
        return find(id).stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    @PutMapping("/{id}")
    public Order put(@PathVariable UUID id, @RequestBody Request request) {
        if (request.sku() == null || !request.sku().matches("[A-Z]{1,32}"))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var existing = find(id);
        if (!existing.isEmpty()) return checkSku(existing.get(0), request.sku());
        Product product;
        try {
            product = catalog.get().uri("/products/{sku}", request.sku()).retrieve().body(Product.class);
        } catch (HttpClientErrorException.NotFound e) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Unknown SKU");
        } catch (RestClientException e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Catalog unavailable");
        }
        if (product == null) throw new ResponseStatusException(HttpStatus.BAD_GATEWAY);
        db.update("INSERT INTO orders(id,sku,price_cents) VALUES (?,?,?) ON CONFLICT(id) DO NOTHING",
            id, product.sku(), product.priceCents());
        return checkSku(get(id), request.sku());
    }

    private Order checkSku(Order order, String sku) {
        if (!order.sku().equals(sku)) throw new ResponseStatusException(HttpStatus.CONFLICT);
        return order;
    }
}
