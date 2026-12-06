-- Modelo de datos ZËO / JB  (versión 1)
-- SQL estándar: corre igual en SQLite (pruebas) y en PostgreSQL (nube).
-- Montos en pesos colombianos, sin decimales de centavos (NUMERIC(14,2) por si acaso).
-- Fechas en formato ISO 'AAAA-MM-DD'.

-- Empresa dueña del registro: 'ZEO' (persona jurídica, con IVA) o 'JB' (persona natural, sin IVA).
-- Se guarda como texto con CHECK en cada tabla para que el filtro ZËO/JB sea un simple WHERE.

CREATE TABLE cuentas (                 -- a dónde entra el dinero
    id          INTEGER PRIMARY KEY,
    codigo      TEXT NOT NULL UNIQUE,  -- 'BC', 'RAPPI'
    nombre      TEXT NOT NULL          -- nombre para mostrar
);

CREATE TABLE clientes (
    id          INTEGER PRIMARY KEY,
    nombre      TEXT NOT NULL UNIQUE,  -- nombre limpio, en mayúsculas
    nit_cc      TEXT,                  -- se llena después en la web
    dias_pago   INTEGER,               -- plazo habitual (60-90 días) para alertas de cartera
    notas       TEXT
);

CREATE TABLE proveedores (
    id          INTEGER PRIMARY KEY,
    nombre      TEXT NOT NULL UNIQUE,
    dias_credito INTEGER,              -- se llena a mano por ahora
    notas       TEXT
    -- los datos bancarios / ARL / EPS de Proveedores.xlsx van en una tabla aparte más adelante
);

CREATE TABLE trabajos (
    id              INTEGER PRIMARY KEY,
    empresa         TEXT NOT NULL CHECK (empresa IN ('ZEO','JB')),
    anio            INTEGER NOT NULL,
    mes             INTEGER NOT NULL CHECK (mes BETWEEN 1 AND 12),
    fecha_trabajo   DATE,              -- primer día del trabajo; NULL si el Excel solo dice "5 DIAS"
    dias_texto      TEXT,              -- lo que decía el Excel: '29,30', '5 DIAS'...
    num_dias        INTEGER,
    cliente_id      INTEGER NOT NULL REFERENCES clientes(id),
    referencia      TEXT,              -- proyecto / marca: 'KOAJ', 'ARTURO CALLE'...
    descripcion_original TEXT NOT NULL,-- texto completo de CLIENTE/REFERENCIA
    conceptos       TEXT,              -- 'ASIST, EQPO, TRANSP'
    valor_neto      NUMERIC(14,2) NOT NULL DEFAULT 0,  -- VT NETO (ZËO) / VALOR TOTAL (JB)
    iva             NUMERIC(14,2) NOT NULL DEFAULT 0,  -- 0 para JB
    valor_facturado NUMERIC(14,2) NOT NULL DEFAULT 0,  -- V FAC = neto + IVA
    tipo_documento  TEXT CHECK (tipo_documento IN ('FACTURA','CUENTA_COBRO')),
    numero_documento TEXT,             -- 'ZEO124', 'CC005'
    fecha_radicado  DATE,
    notas           TEXT,
    origen          TEXT               -- 'archivo|hoja|fila' para rastrear al Excel
);

-- Desglose del valor del trabajo por categoría (TRANSP, ASIST, EQPO, POST PRO, FOTOS, VIDEO...)
CREATE TABLE trabajo_desglose (
    trabajo_id  INTEGER NOT NULL REFERENCES trabajos(id),
    categoria   TEXT NOT NULL,
    valor       NUMERIC(14,2) NOT NULL,
    PRIMARY KEY (trabajo_id, categoria)
);

-- Pagos que hace el cliente (permite abonos parciales). Al registrar uno, la cartera se recalcula.
CREATE TABLE pagos_cliente (
    id          INTEGER PRIMARY KEY,
    trabajo_id  INTEGER NOT NULL REFERENCES trabajos(id),
    fecha       DATE,
    valor       NUMERIC(14,2) NOT NULL, -- lo que llegó al banco (ya con retenciones descontadas)
    retenciones NUMERIC(14,2) NOT NULL DEFAULT 0, -- RTE FTE 4% + RTE ICA 0.966% que el cliente descontó
    cuenta_id   INTEGER REFERENCES cuentas(id),
    notas       TEXT
);

-- Lo que se le debe / se le pagó a cada proveedor por trabajo (hoja PROV).
CREATE TABLE pagos_proveedor (
    id              INTEGER PRIMARY KEY,
    empresa         TEXT NOT NULL CHECK (empresa IN ('ZEO','JB')),
    anio            INTEGER NOT NULL,
    mes             INTEGER NOT NULL,
    fecha_trabajo   DATE,
    dias_texto      TEXT,
    trabajo_id      INTEGER REFERENCES trabajos(id), -- NULL si no se pudo emparejar
    proveedor_id    INTEGER NOT NULL REFERENCES proveedores(id),
    cliente_texto   TEXT,              -- CLIENTE/REFERENCIA como venía en PROV
    conceptos       TEXT,
    valor           NUMERIC(14,2) NOT NULL DEFAULT 0,
    numero_documento TEXT,
    fecha_pago      DATE,              -- NULL = pendiente por pagar
    marca_p         INTEGER NOT NULL DEFAULT 0, -- 1 si la fecha venía con "P" delante (ver supuestos)
    notas           TEXT,
    origen          TEXT
);

CREATE TABLE pago_proveedor_desglose (
    pago_proveedor_id INTEGER NOT NULL REFERENCES pagos_proveedor(id),
    categoria   TEXT NOT NULL,
    valor       NUMERIC(14,2) NOT NULL,
    PRIMARY KEY (pago_proveedor_id, categoria)
);

-- Cosas que el importador no pudo resolver solo; se revisan a mano.
CREATE TABLE alertas_importacion (
    id          INTEGER PRIMARY KEY,
    origen      TEXT NOT NULL,
    tipo        TEXT NOT NULL,
    detalle     TEXT NOT NULL
);

-- Vista de cartera: lo que falta por cobrar de cada trabajo.
CREATE VIEW cartera AS
SELECT t.id AS trabajo_id, t.empresa, t.anio, t.mes, c.nombre AS cliente, t.referencia,
       t.numero_documento, t.fecha_radicado, t.valor_facturado,
       COALESCE(SUM(p.valor), 0) AS recibido,
       COALESCE(SUM(p.retenciones), 0) AS retenciones,
       t.valor_facturado - COALESCE(SUM(p.valor + p.retenciones), 0) AS saldo,
       MAX(p.fecha) AS ultima_fecha_pago
FROM trabajos t
JOIN clientes c ON c.id = t.cliente_id
LEFT JOIN pagos_cliente p ON p.trabajo_id = t.id
GROUP BY t.id, t.empresa, t.anio, t.mes, c.nombre, t.referencia,
         t.numero_documento, t.fecha_radicado, t.valor_facturado;

-- Vista de cuentas por pagar a proveedores.
CREATE VIEW cuentas_por_pagar AS
SELECT pp.id, pp.empresa, pp.anio, pp.mes, pr.nombre AS proveedor, pp.cliente_texto,
       pp.valor, pp.fecha_pago, pp.marca_p
FROM pagos_proveedor pp
JOIN proveedores pr ON pr.id = pp.proveedor_id
WHERE pp.fecha_pago IS NULL AND pp.valor > 0;
