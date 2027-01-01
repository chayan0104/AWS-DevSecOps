CREATE TABLE IF NOT EXISTS public.orders (
    id uuid PRIMARY KEY,
    sku text NOT NULL,
    price_cents integer NOT NULL CHECK (price_cents >= 0)
);
