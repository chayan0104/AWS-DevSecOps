package lab.catalog;

import java.util.Map;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@SpringBootApplication
@RestController
public class CatalogApplication {
    public record Product(String sku, int priceCents) {}
    private final Map<String, Integer> prices = Map.of("STANDARD", 49900, "PREMIUM", 64900);

    public static void main(String[] args) {
        SpringApplication.run(CatalogApplication.class, args);
    }

    @GetMapping("/plans")
    public java.util.List<Product> plans() {
        return java.util.List.of(product("STANDARD"), product("PREMIUM"));
    }

    @GetMapping("/products/{sku}")
    public Product product(@PathVariable String sku) {
        Integer price = prices.get(sku);
        if (price == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return new Product(sku, price);
    }
}
