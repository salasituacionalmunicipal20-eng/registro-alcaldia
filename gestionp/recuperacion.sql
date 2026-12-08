CREATE TABLE IF NOT EXISTS recuperacion_limites (
    clave TEXT PRIMARY KEY,
    usados INTEGER NOT NULL CHECK (usados > 0),
    hasta INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS recuperacion_limites_hasta ON recuperacion_limites (hasta);
