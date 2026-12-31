-- +goose Up
-- What a kitchen remembers for its market lists: what was bought and when, how long food lasts there, how often it buys
-- salt and sugar, and things people added. The lists are worked out from the plan each time. One JSON document, because
-- it is always read and changed as a whole. Its shape is State in internal/market.
CREATE TABLE kitchen_markets (
    kitchen_id TEXT PRIMARY KEY REFERENCES kitchens (id) ON DELETE CASCADE,
    state      TEXT NOT NULL CHECK (json_valid(state))
) STRICT, WITHOUT ROWID;

-- +goose Down
DROP TABLE kitchen_markets;
