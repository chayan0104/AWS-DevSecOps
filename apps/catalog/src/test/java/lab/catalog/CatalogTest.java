package lab.catalog;
import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class CatalogTest {
    @Test void knownSkuHasStablePrice() {
        assertEquals(49900, new CatalogApplication().product("STANDARD").priceCents());
    }
    @Test void advertisedPlansMatchCheckout() {
        var catalog = new CatalogApplication();
        assertEquals(2, catalog.plans().size());
        catalog.plans().forEach(plan -> assertEquals(plan, catalog.product(plan.sku())));
    }
    @Test void missingSkuIs404() {
        var error = assertThrows(ResponseStatusException.class, () -> new CatalogApplication().product("MISSING"));
        assertEquals(404, error.getStatusCode().value());
    }
}
