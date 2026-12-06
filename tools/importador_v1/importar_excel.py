#!/usr/bin/env python3
"""Importa los Excel de control general de ZËO y JB a la base de datos (versión 1).

Uso:
    python3 importar_excel.py --zeo "CONTROL GENERAL  ZËO ... .xlsx" --jb "CONTROL GENERAL JB ... .xlsx" \
        --salida zeo.db [--reporte reporte_importacion.md]

Solo LEE los Excel; nunca los modifica. Crea una base SQLite nueva usando schema.sql
(el mismo esquema sirve para PostgreSQL en la nube).
"""
import argparse
import csv
import datetime as dt
import os
import re
import sqlite3
import unicodedata
from collections import Counter, defaultdict

import openpyxl

ANIO = 2026
MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO",
         "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"]

# Categorías del desglose: encabezado en Excel -> nombre en la base
CATEGORIAS = {"TRANSP": "TRANSPORTE", "ASIST": "ASISTENCIA", "EQPO": "EQUIPO", "EQUIPO": "EQUIPO",
              "POST PRO": "POSTPRODUCCION", "FOTOS": "FOTOS", "VIDEO": "VIDEO"}

CUENTAS = {"BC": "Bancolombia (supuesto)", "RAPPI": "RappiPay (supuesto)"}

# Clientes que aparecen escritos de varias formas. Se compara contra el texto ya en mayúsculas
# y sin tildes; el prefijo más largo gana. Lo que sobra queda como "referencia".
ALIAS_CLIENTES = [
    (r"N[O0]\.?\s*30", "NO 30"),
    (r"LIS+A PALOM[IO]NO", "LISA PALOMINO"),
    (r"STUDIO\s*33", "STUDIO 33"),
    (r"P8 STUDI\w*", "P8 STUDIO"),
    (r"LET+AT+( SAS)?", "LETATT SAS"),
    (r"FALB?ELLA", "FALABELLA"),
    (r"EL HOPE|HOPE", "EL HOPE"),
    (r"RIO\.?", "RIO"),
    (r"NTR", "NTR"),
    (r"KP", "KP"),
    (r"JUAN MOORE", "JUAN MOORE"),
    (r"SANTIAGO ZAPATA", "SANTIAGO ZAPATA"),
    (r"JULIAN\s+CARVAJAL", "JULIAN CARVAJAL"),
    (r"JULIAN RODRIGUEZ", "JULIAN RODRIGUEZ"),
    (r"UTOPICO", "UTOPICO"),
    (r"DELVECCHIO", "DELVECCHIO"),
    (r"CASA TESSUTA", "CASA TESSUTA"),
    (r"INTERNATIONAL FOOTWEAR CORPORATION SA", "INTERNATIONAL FOOTWEAR CORPORATION SA"),
    (r"DANILO", "DANILO"),
    (r"GIO", "GIO"),
]

ALIAS_PROVEEDORES = [
    (r"(ZEO\s*[/-]\s*GIO|GIO\s*[/-]\s*ZEO)", "GIO / ZEO (EQUIPO PROPIO)"),
    (r"JANN?SON( RINCON)?", "JANNSON RINCON"),
    (r"SEBAS(TIAN)? BELTRAN", "SEBAS BELTRAN"),
]


# ---------------------------------------------------------------- utilidades
def sin_tildes(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s)
                   if not unicodedata.combining(c) or c == "̃")  # conserva Ñ


def limpiar_texto(v):
    if v is None:
        return None
    s = str(v).replace(" ", " ").strip().strip('"').strip()
    s = re.sub(r"\s+", " ", s)
    return s or None


def norm(s):
    s = sin_tildes(s.upper())
    s = unicodedata.normalize("NFC", s)
    return re.sub(r"\s+", " ", s).strip()


def numero(v):
    if v is None or isinstance(v, (dt.datetime, dt.date)):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().replace("$", "").replace(".", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


class Alertas:
    def __init__(self):
        self.items = []

    def add(self, origen, tipo, detalle):
        self.items.append((origen, tipo, detalle))


def parse_dias(v):
    """Columna FECHA TRABAJO: '12', '29,30', '7,8,9', '5 DIAS', 'DIAS'.
    Devuelve (primer_dia o None, num_dias o None, texto)."""
    if v is None:
        return None, None, None
    if isinstance(v, (dt.datetime, dt.date)):
        return v.day, 1, v.strftime("%d")
    texto = str(v).strip()
    if isinstance(v, (int, float)):
        return int(v), 1, texto
    m = re.fullmatch(r"(\d+)?\s*DIAS?", norm(texto))
    if m:
        return None, (int(m.group(1)) if m.group(1) else None), texto
    dias = [int(x) for x in re.findall(r"\d+", texto)]
    if dias:
        return dias[0], len(dias), texto
    return None, None, texto


def parse_fecha(v, alertas, origen, campo):
    """Fechas que vienen como fecha real o como texto ('15/04/26', 'P06/03/26').
    Devuelve (date o None, marca_p, texto_no_reconocido)."""
    if v is None:
        return None, 0, None
    if isinstance(v, dt.datetime):
        return v.date(), 0, None
    if isinstance(v, dt.date):
        return v, 0, None
    if isinstance(v, (int, float)):
        alertas.add(origen, "fecha_no_reconocida", f"{campo}: número {v!r} en vez de fecha")
        return None, 0, str(v)
    s = str(v).strip()
    if not s:
        return None, 0, None
    marca = 0
    if s[:1].upper() == "P":
        marca, s = 1, s[1:].strip()
    m = re.fullmatch(r"(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2}|\d{4})", s)
    if m:
        d, mth, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if y < 100:
            y += 2000
        try:
            return dt.date(y, mth, d), marca, None
        except ValueError:
            pass
    alertas.add(origen, "fecha_no_reconocida", f"{campo}: texto {v!r} no es una fecha válida; se dejó vacía")
    return None, 0, str(v)


def normalizar_cuenta(v, alertas, origen):
    if v is None:
        return None
    if isinstance(v, (dt.datetime, dt.date)):
        alertas.add(origen, "cuenta_no_reconocida",
                    f"ING PAGO tiene una fecha ({v:%Y-%m-%d}) en vez de banco: posible columna corrida")
        return None
    s = norm(str(v)).replace(" ", "").replace(".", "")
    if s in ("BC", "B/C", "B-C", "BANCOLOMBIA"):
        return "BC"
    if s in ("RAPPI", "RAPPY", "RAPI", "RAPPIPAY"):
        return "RAPPI"
    alertas.add(origen, "cuenta_no_reconocida", f"ING PAGO {v!r} no se pudo asignar a BC ni RAPPI")
    return None


def separar_cliente(texto, alias=ALIAS_CLIENTES):
    """'JUAN MOORE (KOAJ)' -> ('JUAN MOORE', 'KOAJ')."""
    t = norm(texto)
    for patron, canonico in alias:
        m = re.match(rf"(?:{patron})(?=$|[\s/(\-+.,])", t)
        if m:
            resto = t[m.end():]
            break
    else:
        m = re.search(r"\s*(/|\(|\s-\s|\+)", t)
        if m:
            canonico, resto = t[:m.start()].strip(), t[m.start():]
        else:
            canonico, resto = t, ""
    ref = re.sub(r"^[\s/\-+.,]+", "", resto)
    ref = re.sub(r"[()]", " ", ref)
    ref = re.sub(r"\s+", " ", ref).strip(" /-") or None
    return canonico.strip(" .-/"), ref


def normalizar_documento(v):
    s = limpiar_texto(v)
    if not s:
        return None, None
    s = norm(s).replace(" ", "")
    m = re.fullmatch(r"(CC|C)([0O\d]+)", s)
    if m:
        return "CC" + m.group(2).replace("O", "0"), "CUENTA_COBRO"
    m = re.fullmatch(r"(ZEO|ZO)(\d+)", s)
    if m:
        return "ZEO" + m.group(2), "FACTURA"
    return s, None


def leer_encabezados(ws, fila=2):
    cols = {}
    for c in ws[fila]:
        if c.value is not None:
            cols[norm(str(c.value))] = c.column
    return cols


# ---------------------------------------------------------------- importación
class Importador:
    def __init__(self, con):
        self.con = con
        self.alertas = Alertas()
        self.clientes = {}
        self.proveedores = {}
        self.cuentas = {}
        self.ids = Counter()
        self.trabajos = []   # para emparejar pagos a proveedores
        for i, (cod, nombre) in enumerate(CUENTAS.items(), 1):
            con.execute("INSERT INTO cuentas (id, codigo, nombre) VALUES (?,?,?)", (i, cod, nombre))
            self.cuentas[cod] = i

    def nuevo_id(self, tabla):
        self.ids[tabla] += 1
        return self.ids[tabla]

    def cliente_id(self, nombre):
        if nombre not in self.clientes:
            i = self.nuevo_id("clientes")
            self.con.execute("INSERT INTO clientes (id, nombre) VALUES (?,?)", (i, nombre))
            self.clientes[nombre] = i
        return self.clientes[nombre]

    def proveedor_id(self, texto):
        t = norm(texto)
        nombre = None
        for patron, canonico in ALIAS_PROVEEDORES:
            if re.fullmatch(patron, t):
                nombre = canonico
        if nombre is None:
            nombre = re.sub(r"\s*\(.*$", "", t).strip() or t   # 'DANILO (HOPE)' -> 'DANILO'
        if nombre not in self.proveedores:
            i = self.nuevo_id("proveedores")
            self.con.execute("INSERT INTO proveedores (id, nombre) VALUES (?,?)", (i, nombre))
            self.proveedores[nombre] = i
        return self.proveedores[nombre]

    # ------------------------------------------------------------ hoja 2026 GENERAL
    def importar_general(self, ruta, empresa):
        wb = openpyxl.load_workbook(ruta, data_only=True)
        ws = wb["2026 GENERAL"]
        h = leer_encabezados(ws)
        archivo = os.path.basename(ruta)
        col = {
            "dia": h["FECHA TRABAJO"], "cliente": h["CLIENTE/REFERENCIA"], "concepto": h["CONCEPTO"],
            "neto": h.get("VT NETO") or h.get("VALOR TOTAL"),
            "doc": h.get("NO FAC") or h.get("NO CC"),
            "fac": h.get("V FAC"), "iva": h.get("IVA"),
            "recibido": h.get("V RECIBIDO") or h.get("VALOR RECIBIDO"),
            "cuenta": h.get("ING PAGO"),
            "rad": h["FECHA RAD"], "pago": h["FECHA PAG"], "notas": h["NOTAS"],
        }
        cat_cols = {CATEGORIAS[k]: c for k, c in h.items() if k in CATEGORIAS}
        ultima_col = max(h.values())
        mes = None
        n = 0
        for fila in ws.iter_rows(min_row=3):
            r = fila[0].row
            val = lambda c: fila[c - 1].value if c and c - 1 < len(fila) else None
            origen = f"{archivo}|2026 GENERAL|fila {r}"
            textos = [norm(str(c.value)) for c in fila if isinstance(c.value, str)]
            if any("TOTAL ANO" in t or "TOTAL AÑO" in t for t in textos):
                break                                   # debajo hay copias viejas: se ignoran
            a = val(col["dia"])
            if isinstance(a, str) and norm(a) in MESES:
                mes = MESES.index(norm(a)) + 1
                continue
            if any(t == "TOTAL MES" for t in textos) or mes is None:
                continue
            cliente_txt = limpiar_texto(val(col["cliente"]))
            neto = numero(val(col["neto"])) or 0
            desglose = {cat: numero(val(c)) for cat, c in cat_cols.items()}
            desglose = {k: v for k, v in desglose.items() if v}
            extras = [(fila[i].column_letter, fila[i].value) for i in range(ultima_col, len(fila))
                      if fila[i].value not in (None, "", " ")]
            if not cliente_txt:
                if neto or desglose or val(col["doc"]) or extras:
                    self.alertas.add(origen, "fila_sin_cliente",
                                     f"tiene valores pero no cliente (valor {neto:,.0f}, doc {val(col['doc'])}); no se importó")
                continue

            dia, num_dias, dias_texto = parse_dias(a)
            fecha_trabajo = None
            if dia:
                try:
                    fecha_trabajo = dt.date(ANIO, mes, dia)
                except ValueError:
                    self.alertas.add(origen, "fecha_no_reconocida", f"día {a!r} no existe en el mes {mes}")
            elif a is None:
                self.alertas.add(origen, "sin_dia", "no tiene día de trabajo; se guarda solo el mes")

            nombre, referencia = separar_cliente(cliente_txt)
            doc, tipo_doc = normalizar_documento(val(col["doc"]))
            if doc and not tipo_doc:
                self.alertas.add(origen, "documento_raro", f"número de documento {val(col['doc'])!r} no tiene forma ZEOnnn ni CCnnn")
            if empresa == "JB":
                iva, fac = 0.0, neto
                tipo_doc = tipo_doc or ("CUENTA_COBRO" if doc else None)
            else:
                iva = numero(val(col["iva"])) or 0
                fac = numero(val(col["fac"]))
                if not fac and neto:
                    if not iva:
                        iva = round(neto * 0.19, 2)
                    fac = neto + iva
                    self.alertas.add(origen, "sin_valor_factura",
                                     f"V FAC vacío o en 0; se calculó neto + IVA 19% = {fac:,.0f} (¿falta facturar?)")
                fac = fac or 0
                if tipo_doc == "CUENTA_COBRO" and iva:
                    self.alertas.add(origen, "iva_en_cuenta_cobro",
                                     f"{doc} es cuenta de cobro pero tiene IVA {iva:,.0f}")
            if not neto:
                self.alertas.add(origen, "sin_valor", f"'{cliente_txt}' tiene valor 0 o vacío")

            notas = [limpiar_texto(val(col["notas"]))] if val(col["notas"]) is not None else []
            if numero(val(col["notas"])) is not None:
                self.alertas.add(origen, "valor_en_notas", f"NOTAS tiene un número ({val(col['notas'])}): posible desglose corrido")
            if extras:
                notas.append("Columnas sin encabezado: " + ", ".join(f"{l}={v}" for l, v in extras))
                self.alertas.add(origen, "columna_sin_encabezado",
                                 "valores fuera de la tabla: " + ", ".join(f"{l}={v}" for l, v in extras))

            fecha_rad, _, txt_rad = parse_fecha(val(col["rad"]), self.alertas, origen, "FECHA RAD")
            fecha_pago, _, txt_pago = parse_fecha(val(col["pago"]), self.alertas, origen, "FECHA PAG")
            for nombre_campo, f in (("FECHA RAD", fecha_rad), ("FECHA PAG", fecha_pago)):
                if f and f.year != ANIO and not (f.year == ANIO + 1 and mes >= 10):
                    self.alertas.add(origen, "fecha_sospechosa", f"{nombre_campo} {f} es de otro año que el trabajo ({ANIO}-{mes:02d})")
                elif f and fecha_trabajo and f < fecha_trabajo:
                    self.alertas.add(origen, "fecha_sospechosa", f"{nombre_campo} {f} es anterior al trabajo ({fecha_trabajo})")
            for t in (txt_rad, txt_pago):
                if t:
                    notas.append(f"Fecha original: {t}")

            suma = sum(desglose.values())
            # En ZËO el valor neto suele ser el desglose / 0.95 (se sube ~5% para cubrir retenciones): no es error.
            sube_5 = empresa == "ZEO" and neto and 0.945 <= suma / neto <= 0.955
            if desglose and abs(suma - neto) > 1 and not sube_5:
                self.alertas.add(origen, "desglose_no_cuadra", f"desglose suma {suma:,.0f} y el valor es {neto:,.0f}")

            tid = self.nuevo_id("trabajos")
            self.con.execute(
                """INSERT INTO trabajos (id, empresa, anio, mes, fecha_trabajo, dias_texto, num_dias, cliente_id,
                   referencia, descripcion_original, conceptos, valor_neto, iva, valor_facturado, tipo_documento,
                   numero_documento, fecha_radicado, notas, origen) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (tid, empresa, ANIO, mes, fecha_trabajo and fecha_trabajo.isoformat(), dias_texto, num_dias,
                 self.cliente_id(nombre), referencia, cliente_txt, limpiar_texto(val(col["concepto"])),
                 neto, iva, fac, tipo_doc, doc, fecha_rad and fecha_rad.isoformat(),
                 " | ".join(x for x in notas if x) or None, origen))
            for cat, v in desglose.items():
                self.con.execute("INSERT INTO trabajo_desglose VALUES (?,?,?)", (tid, cat, v))

            # ----- pago del cliente
            recibido = numero(val(col["recibido"]))
            cuenta = normalizar_cuenta(val(col["cuenta"]), self.alertas, origen) if col["cuenta"] else None
            if recibido or fecha_pago:
                retenciones = 0.0
                if not recibido:
                    recibido = fac
                    self.alertas.add(origen, "pago_sin_valor",
                                     f"tiene FECHA PAG {fecha_pago} pero no valor recibido; se asumió pagado completo ({fac:,.0f})")
                elif recibido > fac + 1:
                    self.alertas.add(origen, "recibido_mayor", f"recibido {recibido:,.0f} es mayor que lo facturado {fac:,.0f}")
                elif recibido < fac - 1:
                    dif = fac - recibido
                    if dif <= neto * 0.11 + 1:
                        retenciones = dif   # diferencia normal por RTE FTE / RTE ICA
                    else:
                        self.alertas.add(origen, "pago_parcial",
                                         f"recibido {recibido:,.0f} de {fac:,.0f}: queda saldo {dif:,.0f} en cartera")
                self.con.execute(
                    "INSERT INTO pagos_cliente (id, trabajo_id, fecha, valor, retenciones, cuenta_id) VALUES (?,?,?,?,?,?)",
                    (self.nuevo_id("pagos_cliente"), tid, fecha_pago and fecha_pago.isoformat(), recibido,
                     retenciones, self.cuentas.get(cuenta)))
            self.trabajos.append(dict(id=tid, empresa=empresa, mes=mes, cliente=nombre, ref=referencia,
                                      dia=dia, num_dias=num_dias, texto=norm(cliente_txt), neto=neto))
            n += 1
        return n

    # ------------------------------------------------------------ hoja PROV
    def importar_prov(self, ruta, empresa):
        wb = openpyxl.load_workbook(ruta, data_only=True)
        if "PROV" not in wb.sheetnames:
            return 0
        ws = wb["PROV"]
        h = leer_encabezados(ws)
        archivo = os.path.basename(ruta)
        cat_cols = {CATEGORIAS[k]: c for k, c in h.items() if k in CATEGORIAS}
        mes, n, fin = None, 0, False
        for fila in ws.iter_rows(min_row=3, max_col=max(h.values())):
            r = fila[0].row
            v = lambda nombre: fila[h[nombre] - 1].value
            origen = f"{archivo}|PROV|fila {r}"
            a = fila[0].value
            if isinstance(a, str) and norm(a) in MESES:
                mes = MESES.index(norm(a)) + 1
                continue
            if any(isinstance(c.value, str) and norm(c.value).startswith("TOTAL") for c in fila):
                if mes == 12:
                    break                 # debajo están las cuentas de cobro por proveedor: no se importan
                continue
            prov_txt = limpiar_texto(v("PROVEEDOR"))
            cliente_txt = limpiar_texto(v("CLIENTE/REFERENCIA"))
            valor = numero(v("V/TOTAL")) or 0
            if not prov_txt:
                if cliente_txt or valor:
                    self.alertas.add(origen, "fila_sin_proveedor", f"'{cliente_txt}' valor {valor:,.0f} sin proveedor; no se importó")
                continue
            dia, num_dias, dias_texto = parse_dias(a)
            fecha_trabajo = None
            if dia:
                try:
                    fecha_trabajo = dt.date(ANIO, mes, dia)
                except ValueError:
                    pass
            fecha_pago, marca_p, txt = parse_fecha(v("FECHA PAGO"), self.alertas, origen, "FECHA PAGO")
            notas = [limpiar_texto(v("NOTAS"))] if v("NOTAS") is not None else []
            if txt:
                notas.append(f"Fecha original: {txt}")
            if fecha_pago and fecha_trabajo and fecha_pago < fecha_trabajo:
                self.alertas.add(origen, "fecha_sospechosa", f"FECHA PAGO {fecha_pago} es anterior al trabajo ({fecha_trabajo})")
            desglose = {cat: numero(fila[c - 1].value) for cat, c in cat_cols.items()}
            desglose = {k: x for k, x in desglose.items() if x}
            if desglose and abs(sum(desglose.values()) - valor) > 1:
                self.alertas.add(origen, "desglose_no_cuadra", f"desglose suma {sum(desglose.values()):,.0f} y el valor es {valor:,.0f}")
            trabajo_id, empresa_trabajo = self.emparejar(empresa, mes, cliente_txt, dia, origen) if cliente_txt else (None, None)
            if empresa_trabajo and empresa_trabajo != empresa:
                notas.append(f"Registrado en la hoja PROV de {empresa}; el trabajo es de {empresa_trabajo}")
            doc = limpiar_texto(v("NO CC/FAC"))
            pid = self.nuevo_id("pagos_proveedor")
            self.con.execute(
                """INSERT INTO pagos_proveedor (id, empresa, anio, mes, fecha_trabajo, dias_texto, trabajo_id, proveedor_id,
                   cliente_texto, conceptos, valor, numero_documento, fecha_pago, marca_p, notas, origen)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (pid, empresa_trabajo or empresa, ANIO, mes, fecha_trabajo and fecha_trabajo.isoformat(), dias_texto, trabajo_id,
                 self.proveedor_id(prov_txt), cliente_txt, limpiar_texto(v("CONCEPTO")), valor, doc,
                 fecha_pago and fecha_pago.isoformat(), marca_p, " | ".join(x for x in notas if x) or None, origen))
            for cat, x in desglose.items():
                self.con.execute("INSERT INTO pago_proveedor_desglose VALUES (?,?,?)", (pid, cat, x))
            n += 1
        return n

    def emparejar(self, empresa, mes, cliente_txt, dia, origen):
        """Busca el trabajo de un pago a proveedor. La hoja PROV de ZËO también trae
        proveedores de trabajos de JB, así que primero busca en la misma empresa y luego en la otra.
        Devuelve (trabajo_id, empresa_del_trabajo)."""
        nombre, ref = separar_cliente(cliente_txt)
        for misma in (True, False):
            cands = [t for t in self.trabajos if (t["empresa"] == empresa) == misma
                     and t["mes"] == mes and t["cliente"] == nombre]
            if dia:
                mismos = [t for t in cands if t["dia"] and t["dia"] <= dia < t["dia"] + (t["num_dias"] or 1) + 1]
                if not mismos:
                    mismos = [t for t in cands if t["dia"] and abs(t["dia"] - dia) <= 2]
            else:
                mismos = [t for t in cands if not t["dia"]]
            if len(mismos) > 1 and ref:
                con_ref = [t for t in mismos if t["ref"] and (t["ref"] in norm(ref) or norm(ref) in t["ref"])]
                mismos = con_ref or mismos
            if mismos:
                if len(mismos) > 1:
                    self.alertas.add(origen, "proveedor_trabajo_ambiguo",
                                     f"'{cliente_txt}' coincide con {len(mismos)} trabajos; se asignó al primero")
                return mismos[0]["id"], mismos[0]["empresa"]
        self.alertas.add(origen, "proveedor_sin_trabajo", f"no se encontró el trabajo '{cliente_txt}' del mes {mes}")
        return None, None

    # ------------------------------------------------------------ cruces
    def buscar_duplicados(self):
        idx = defaultdict(list)
        for t in self.trabajos:
            idx[(t["mes"], t["dia"], t["cliente"], round(t["neto"]))].append(t)
        for clave, ts in idx.items():
            empresas = {t["empresa"] for t in ts}
            if len(empresas) > 1 and clave[3]:
                ids = ", ".join(f"{t['empresa']}#{t['id']}" for t in ts)
                self.alertas.add("ZEO+JB", "posible_duplicado",
                                 f"{clave[2]} {ANIO}-{clave[0]:02d}-{clave[1] or '?'} por {clave[3]:,.0f} está en las dos empresas ({ids})")

    def guardar_alertas(self):
        for i, (o, t, d) in enumerate(self.alertas.items, 1):
            self.con.execute("INSERT INTO alertas_importacion VALUES (?,?,?,?)", (i, o, t, d))


def escribir_reporte(con, ruta, conteos):
    q = lambda sql: con.execute(sql).fetchall()
    L = ["# Reporte de importación", "", f"Generado: {dt.datetime.now():%Y-%m-%d %H:%M}", ""]
    L += ["## Cuántos registros entraron", "", "| Tabla | Registros |", "|---|---|"]
    for k, v in conteos.items():
        L.append(f"| {k} | {v} |")
    L += ["", "## Totales por empresa (para cuadrar con el Excel)", "",
          "| Empresa | Trabajos | Valor neto | Facturado | Recibido | Saldo en cartera |", "|---|---|---|---|---|---|"]
    for e, n, neto, fac in q("SELECT empresa, COUNT(*), SUM(valor_neto), SUM(valor_facturado) FROM trabajos GROUP BY empresa"):
        rec, sal = con.execute("SELECT SUM(recibido), SUM(saldo) FROM cartera WHERE empresa=?", (e,)).fetchone()
        L.append(f"| {e} | {n} | {neto:,.0f} | {fac:,.0f} | {rec or 0:,.0f} | {sal or 0:,.0f} |")
    L += ["", "## Clientes resultantes (revisar que no haya repetidos)", "", "| Cliente | Trabajos ZËO | Trabajos JB |", "|---|---|---|"]
    for nombre, z, j in q("""SELECT c.nombre, SUM(t.empresa='ZEO'), SUM(t.empresa='JB') FROM clientes c
                             JOIN trabajos t ON t.cliente_id=c.id GROUP BY c.nombre ORDER BY c.nombre"""):
        L.append(f"| {nombre} | {z} | {j} |")
    L += ["", "## Proveedores resultantes", "", "| Proveedor | Registros | Total |", "|---|---|---|"]
    for nombre, n, tot in q("""SELECT p.nombre, COUNT(*), SUM(pp.valor) FROM proveedores p
                               JOIN pagos_proveedor pp ON pp.proveedor_id=p.id GROUP BY p.nombre ORDER BY p.nombre"""):
        L.append(f"| {nombre} | {n} | {tot:,.0f} |")
    L += ["", "## Alertas por tipo", "", "| Tipo | Cantidad |", "|---|---|"]
    for t, n in q("SELECT tipo, COUNT(*) FROM alertas_importacion GROUP BY tipo ORDER BY COUNT(*) DESC"):
        L.append(f"| {t} | {n} |")
    L += ["", "## Detalle de alertas", ""]
    tipo_actual = None
    for o, t, d in q("SELECT origen, tipo, detalle FROM alertas_importacion ORDER BY tipo, id"):
        if t != tipo_actual:
            L += ["", f"### {t}", ""]
            tipo_actual = t
        L.append(f"- {o}: {d}")
    with open(ruta, "w", encoding="utf-8") as f:
        f.write("\n".join(L) + "\n")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--zeo", required=True)
    ap.add_argument("--jb", required=True)
    ap.add_argument("--salida", default="zeo.db")
    ap.add_argument("--reporte", default="reporte_importacion.md")
    ap.add_argument("--schema", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "schema.sql"))
    args = ap.parse_args()

    if os.path.exists(args.salida):
        os.remove(args.salida)
    con = sqlite3.connect(args.salida)
    con.executescript(open(args.schema, encoding="utf-8").read())
    imp = Importador(con)
    conteos = {}
    conteos["trabajos ZËO"] = imp.importar_general(args.zeo, "ZEO")
    conteos["trabajos JB"] = imp.importar_general(args.jb, "JB")
    conteos["pagos a proveedores (hoja PROV de ZËO)"] = imp.importar_prov(args.zeo, "ZEO")
    imp.importar_prov(args.jb, "JB")  # JB no tiene hoja PROV hoy
    imp.buscar_duplicados()
    imp.guardar_alertas()
    conteos["clientes"] = len(imp.clientes)
    conteos["proveedores"] = len(imp.proveedores)
    conteos["alertas"] = len(imp.alertas.items)
    con.commit()
    escribir_reporte(con, args.reporte, conteos)
    with open(os.path.splitext(args.reporte)[0] + "_alertas.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["origen", "tipo", "detalle"])
        w.writerows(imp.alertas.items)
    for k, v in conteos.items():
        print(f"{k}: {v}")


if __name__ == "__main__":
    main()
