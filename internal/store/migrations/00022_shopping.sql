-- +goose Up
-- How often a kitchen shops is one choice for everyone in it now. Whoever is in the middle of a bigger shop stays with it.
UPDATE kitchen_markets SET state = json_set(state, '$.shop', 'two') WHERE json_extract(state, '$.shops.two.start') > date('now', '-14 days');
UPDATE kitchen_markets SET state = json_set(state, '$.shop', 'month') WHERE json_extract(state, '$.shops.month.start') > date('now', '-28 days');

-- +goose Down
UPDATE kitchen_markets SET state = json_remove(state, '$.shop');
