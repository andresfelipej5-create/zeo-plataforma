"""Transformación (capa cruda → staging) y relaciones (ETL_TRANSFORMATION_RULES.md, DATA_MAPPING.md).

Cada corrida crea un `Lote` con TODO el staging regenerado desde la capa cruda + reglas + decisiones. Lo que
persiste entre lotes son las `Decision` y las `Homologacion` (por clave natural y texto, no por id de staging).

Precedencia (reglas §0): 1) decisión humana vigente; 2) regla con un único resultado; 3) si no, el campo queda
vacío y el registro en REVISAR o BLOQUEADO con su motivo. Nunca se elige "lo más probable" sin marcarlo.
"""

import datetime
import logging
from collections import defaultdict
from dataclasses import dataclass, field
from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from apps.catalogos.models import ParametroTributario
from apps.catalogos.services import ParametroNoEncontrado, parametro_vigente
from apps.proyectos.services import repartir
from apps.terceros.models import Cliente, Proveedor

from . import perfiles as P
from .extraccion import ultimo_archivo
from .models import Decision, FilaCruda, Homologacion, Lote, RegistroStaging, VinculoCarga
from .reglas import catalogo, documentos, enlace, numeros, retenciones
from .reglas.fechas import dias_trabajo, fin_de_mes, leer_fecha
from .reglas.texto import normalizar, palabras, partes_tercero, texto

log = logging.getLogger("zeo.migracion")
CERO = Decimal("0.00")
E = RegistroStaging.Estado
RF_DECLARANTE = ParametroTributario.Codigo.RF_SERV_D
RF_NO_DECLARANTE = ParametroTributario.Codigo.RF_SERV_ND

# Entidades en orden de carga (MIGRATION_PLAN.md §2) y su fase.
FASES = {
    "CLIENTE": 1,
    "PROVEEDOR": 2,
    "PROYECTO": 4,
    "DOCUMENTO": 5,
    "COSTO": 6,
    "RECAUDO": 7,
    "PAGO_PROVEEDOR": 7,
    "EGRESO": 8,
    "GASTO_FIJO": 8,
}

# Motivos que impiden cargar (BLOQUEADO). Los demás dejan el registro en REVISAR (se carga marcado), salvo los
# informativos, que solo quedan en el reporte.
BLOQUEAN = {
    "tercero_sin_homologar",
    "tercero_rechazado",
    "sin_cliente",
    "sin_proveedor",
    "sin_mes",
    "valor_negativo",
    "sin_fecha_emision",
    "documento_con_varios_clientes",
    "numero_no_reconocido",
    "reparto_sin_valor",
    "sin_parametro_tributario",
    "cuenta_de_cobro_en_trabajo_de_zeo",
    "anulada_sin_reemplazo",
    "valor_por_documento_desconocido",
    "fecha_pago_sin_valor",
    "recaudo_sin_valor",
    "recaudo_sin_fecha",
    "recibido_mayor_que_saldo",
    "reparto_de_pago_no_cuadra",
    "ingreso_sin_documento",
    "documento_no_encontrado",
    "documento_ambiguo",
    "cobro_sin_documento_sin_medio",
    "cobro_mayor_que_trabajo",
    "costo_sin_valor",
    "costo_sin_fecha",
    "categoria_no_reconocida",
    "dependencia_no_resuelta",
    "nombre_ya_existe_en_plataforma",
    "destino_inexistente",
    "documento_de_otra_empresa",
    "sin_valores_dian",
    "difiere_de_factura_dian",
}
INFORMATIVOS = {"desglose_ajustado_a_neto", "varios_documentos_en_una_celda", "retenciones_explicadas"}

# Una decisión sobre un campo resuelve estos motivos.
RESUELVE = {
    "fecha_emision": {"sin_fecha_emision", "fechas_de_radicacion_distintas"},
    "proyecto": {"costo_ambiguo", "costo_sin_trabajo", "enlace_parcial"},
    "categoria": {"categoria_no_reconocida"},
    "medio": {"cobro_sin_documento_sin_medio"},
    "valor": {"costo_sin_valor", "valor_ilegible", "recaudo_sin_valor", "fecha_pago_sin_valor"},
    "valor_neto": {"valor_cero", "valor_ilegible", "subtotal_en_fila_de_datos"},
    "fecha": {"recaudo_sin_fecha", "costo_sin_fecha", "fecha_ilegible", "fecha_tomada_del_trabajo"},
    "fecha_inicio": {"sin_dia", "dias_sin_fecha", "dia_ilegible", "fecha_imposible", "dias_no_crecientes"},
    "cuenta": {"cuenta_desconocida", "cuenta_no_reconocida", "fecha_en_columna_cuenta"},
    "reemplazado_por": {"anulada_sin_reemplazo"},
    "subtotal": {"valor_por_documento_desconocido"},
    "documentos": {"ingreso_sin_documento", "documento_propuesto_por_valor"},
}


def dinero(valor) -> str | None:
    return None if valor is None else str(valor)


def a_decimal(valor) -> Decimal | None:
    return None if valor in (None, "") else Decimal(str(valor))


def a_fecha(valor) -> datetime.date | None:
    if valor in (None, ""):
        return None
    return valor if isinstance(valor, datetime.date) else datetime.date.fromisoformat(str(valor)[:10])


@dataclass
class Reg:
    entidad: str
    clave: str
    datos: dict = field(default_factory=dict)
    originales: dict = field(default_factory=dict)
    motivos: list = field(default_factory=list)
    dependencias: list = field(default_factory=list)
    filas: list = field(default_factory=list)
    forzado: str | None = None  # EXCLUIDO o SIN_DESTINO por regla
    estado: str = ""

    def motivo(self, *codigos):
        for c in codigos:
            if c and c not in self.motivos:
                self.motivos.append(c)

    def depende(self, entidad, clave):
        if clave and [entidad, clave] not in self.dependencias:
            self.dependencias.append([entidad, clave])


class Transformador:
    def __init__(self, lote: Lote, filas_por_hoja: dict, usuario=None):
        self.lote, self.anio, self.corte, self.usuario = lote, lote.anio, lote.fecha_corte, usuario
        self.filas = filas_por_hoja  # (codigo, hoja) → [FilaCruda]
        self.registros: dict[tuple[str, str], Reg] = {}
        self.decisiones: dict[str, dict] = defaultdict(dict)
        for d in Decision.objects.filter(vigente=True):
            self.decisiones[d.clave_natural][d.campo] = d.valor
        self.homologaciones = {(h.tipo, h.texto_normalizado): h for h in Homologacion.objects.all()}
        self.apariciones: dict[tuple[str, str], int] = defaultdict(int)
        self.filas_de_homologacion: dict[tuple[str, str], list] = defaultdict(list)
        self.hojas: dict[str, list] = {}
        self.errores_perfil: list[str] = []
        self.doc_de_fila: dict[str, list[str]] = {}  # origen de un trabajo → claves de sus documentos
        self.tarifas: dict[tuple[str, datetime.date], Decimal | None] = {}

    # --- utilidades -------------------------------------------------------------------------------------------

    def nuevo(self, entidad: str, clave: str, fila=None, **kw) -> Reg:
        reg = Reg(entidad, clave, **kw)
        if fila is not None:
            reg.filas.append(fila)
        if (entidad, clave) in self.registros:
            raise ValueError(f"Clave repetida en staging: {entidad} {clave}")
        self.registros[(entidad, clave)] = reg
        return reg

    def decidido(self, reg: Reg, campo: str, valor):
        """Precedencia 1: si una persona decidió este campo, gana y resuelve sus motivos."""
        dec = self.decisiones.get(reg.clave, {})
        if campo not in dec:
            return valor
        reg.originales.setdefault(f"regla_{campo}", valor if not isinstance(valor, Decimal) else str(valor))
        reg.motivos[:] = [m for m in reg.motivos if m not in RESUELVE.get(campo, set())]
        reg.motivo("decision_aplicada")
        return dec[campo]

    def tarifa(self, codigo: str, fecha: datetime.date) -> Decimal | None:
        if (codigo, fecha) not in self.tarifas:
            try:
                self.tarifas[(codigo, fecha)] = parametro_vigente(codigo, fecha).porcentaje
            except ParametroNoEncontrado:
                self.tarifas[(codigo, fecha)] = None
        return self.tarifas[(codigo, fecha)]

    def hoja(self, perfil: P.Perfil) -> list:
        if perfil.clave not in self.hojas:
            filas = self.filas.get((perfil.archivo, perfil.hoja))
            if not filas:
                self.hojas[perfil.clave] = []
            else:
                try:
                    self.hojas[perfil.clave] = P.recorrer(perfil, filas)
                except P.ErrorPerfil as error:
                    raise ErrorTransformacion(str(error)) from error
        return self.hojas[perfil.clave]

    def origen(self, fp: P.FilaPerfil) -> str:
        return fp.fila.origen

    # --- terceros (R-T1 a R-T5) -------------------------------------------------------------------------------

    def homologar(self, tipo: str, original: str, fila) -> tuple[Homologacion | None, str | None]:
        """→ (homologación aprobada o None, motivo si no se puede usar). Crea la PROPUESTA si el texto es nuevo."""
        norm = normalizar(original)
        if not norm:
            return None, "sin_cliente" if tipo == Homologacion.Tipo.CLIENTE else "sin_proveedor"
        clave = (tipo, norm)
        self.apariciones[clave] += 1
        self.filas_de_homologacion[clave].append(fila)
        h = self.homologaciones.get(clave)
        if h is None:
            principal, referencia = partes_tercero(original) if tipo == Homologacion.Tipo.CLIENTE else (original, "")
            destino = " ".join(principal.split()).upper()
            regla = "primer_segmento" if referencia else "texto_completo"
            igual = next(
                (
                    x
                    for x in self.homologaciones.values()
                    if x.tipo == tipo
                    and x.estado == Homologacion.Estado.APROBADA
                    and normalizar(x.destino_nombre) == normalizar(destino)
                ),
                None,
            )
            if igual:
                destino, regla = igual.destino_nombre, "igual_a_aprobada"
            h = Homologacion.objects.create(
                tipo=tipo,
                texto_normalizado=norm,
                texto_ejemplo=" ".join(original.split())[:250],
                destino_nombre=destino[:150],
                referencia=" ".join(referencia.split())[:150],
                regla=regla,
                creado_por=self.usuario,
                actualizado_por=self.usuario,
            )
            self.homologaciones[clave] = h
        if h.estado == Homologacion.Estado.APROBADA:
            return h, None
        if h.estado == Homologacion.Estado.RECHAZADA:
            return None, "tercero_rechazado"
        return None, "tercero_sin_homologar"

    @staticmethod
    def clave_tercero(tipo: str, h: Homologacion) -> str:
        return f"TERCERO|{tipo}|{normalizar(h.destino_nombre)}"

    def construir_terceros(self):
        """Un CLIENTE o PROVEEDOR por destino APROBADO usado en el lote (varias formas de escribir → uno)."""
        modelos = {Homologacion.Tipo.CLIENTE: Cliente, Homologacion.Tipo.PROVEEDOR: Proveedor}
        for (tipo, _), h in sorted(self.homologaciones.items(), key=lambda x: x[0]):
            if (tipo, h.texto_normalizado) not in self.apariciones or h.estado != Homologacion.Estado.APROBADA:
                continue
            if h.destino_nombre == Homologacion.EQUIPO_PROPIO:
                continue
            clave = self.clave_tercero(tipo, h)
            reg = self.registros.get((tipo, clave))
            if reg is None:
                reg = self.nuevo(tipo, clave, datos={"nombre": h.destino_nombre, "destino_id": h.destino_id})
                modelo = modelos[tipo]
                ya_vinculado = VinculoCarga.objects.filter(entidad=tipo, clave_natural=clave, revertido=False)
                if h.destino_id:
                    if not modelo.objects.filter(pk=h.destino_id).exists():
                        reg.motivo("destino_inexistente")
                elif modelo.objects.filter(nombre__iexact=h.destino_nombre).exists() and not ya_vinculado.exists():
                    reg.motivo("nombre_ya_existe_en_plataforma")  # V-T2 / R-T5: la persona elige
            elif h.destino_id and not reg.datos.get("destino_id"):
                reg.datos["destino_id"] = h.destino_id
            reg.originales.setdefault("textos", []).append(h.texto_ejemplo)
            reg.filas.extend(self.filas_de_homologacion[(tipo, h.texto_normalizado)])

    # --- 2026 GENERAL → PROYECTO -------------------------------------------------------------------------------

    def construir_proyectos(self):
        jb_cc = defaultdict(list)  # número de cuenta de cobro en el libro de JB → filas (para D-13)
        for fp in self.hoja(P.GENERAL_JB):
            if fp.tipo == "DATO":
                for d in documentos.leer_documentos(fp.texto("doc")):
                    if d.tipo == documentos.CUENTA_COBRO:
                        jb_cc[d.numero].append(fp)
        for perfil, empresa in ((P.GENERAL_ZEO, "ZEO"), (P.GENERAL_JB, "JB")):
            for fp in self.hoja(perfil):
                self._proyecto(fp, empresa, jb_cc)

    def _proyecto(self, fp: P.FilaPerfil, empresa: str, jb_cc: dict):
        clave = self.origen(fp)
        if fp.tipo in ("MES", "VACIA"):
            return
        if fp.tipo in ("TOTAL", "BAJO_TOTAL_ANIO"):
            motivo = "fila_total" if fp.tipo == "TOTAL" else "copia_bajo_total_anio"
            self.nuevo("PROYECTO", clave, fp.fila, forzado=E.EXCLUIDO, motivos=[motivo])
            return
        reg = self.nuevo("PROYECTO", clave, fp.fila)
        cliente_txt, concepto = fp.texto("cliente"), fp.texto("concepto")
        reg.originales = {"cliente": cliente_txt, "fecha": fp.texto("fecha"), "neto": fp.texto("neto")}
        reg.datos.update(empresa=empresa, origen=clave, cliente_texto=cliente_txt, concepto=concepto)

        h, problema = self.homologar(Homologacion.Tipo.CLIENTE, cliente_txt, fp.fila)
        reg.motivo(problema)
        if h:
            reg.datos.update(
                cliente=self.clave_tercero("CLIENTE", h), referencia=h.referencia, cliente_destino=h.destino_nombre
            )
            reg.depende("CLIENTE", reg.datos["cliente"])

        if not fp.mes:
            reg.motivo("sin_mes")
        dias = dias_trabajo(fp.valores.get("fecha"), self.anio, fp.mes)
        reg.motivo(*dias.motivos)
        inicio = a_fecha(self.decidido(reg, "fecha_inicio", dias.inicio))
        fin = a_fecha(self.decidido(reg, "fecha_fin", dias.fin))
        lista = self.decidido(reg, "dias", dias.dias if dias.inicio else [])
        if inicio and inicio != dias.inicio:
            lista = [inicio.day] if not fin else list(range(inicio.day, fin.day + 1))
        mes = inicio.month if inicio else fp.mes
        reg.datos.update(
            anio=inicio.year if inicio else self.anio,
            mes=mes,
            fecha_inicio=inicio.isoformat() if inicio else None,
            fecha_fin=fin.isoformat() if fin else None,
            dias=lista,
            duracion_dias=dias.duracion,
            dias_texto_origen=fp.texto("fecha")[:60],
        )

        neto_celda = fp.valores.get("neto")
        if numeros.es_suma(neto_celda):
            neto, mot = None, ["subtotal_en_fila_de_datos"]
        else:
            neto, mot = numeros.leer_dinero(neto_celda)
        reg.motivo(*mot)
        neto = a_decimal(self.decidido(reg, "valor_neto", neto))
        if neto is None or neto == 0:
            reg.motivo("valor_cero")  # D-16: se carga en 0 marcado
        reg.datos["valor_neto"] = dinero(neto if neto is not None else CERO)
        reg.datos["valor_excel"] = (
            dinero(numeros.leer_dinero(neto_celda)[0]) if not numeros.es_suma(neto_celda) else None
        )
        self._desglose(reg, fp, neto or CERO)

        docs = documentos.leer_documentos(fp.texto("doc"))
        for d in docs:
            reg.motivo(*d.motivos)
        reg.datos["documentos"] = [{"numero": d.numero, "tipo": d.tipo} for d in docs]
        for campo in ("recibido", "factura", "iva"):
            valor, _ = numeros.leer_dinero(fp.valores.get(campo))
            reg.datos[f"{campo}_excel"] = dinero(valor)
        rad, _, mot_rad = leer_fecha(fp.valores.get("rad"))
        pag, _, mot_pag = leer_fecha(fp.valores.get("pag"))
        reg.motivo(*mot_rad, *mot_pag)
        reg.datos.update(rad=rad.isoformat() if rad else None, pag=pag.isoformat() if pag else None)
        cuenta, mot_cuenta = catalogo.cuenta(fp.valores.get("cuenta"))
        reg.datos["cuenta"] = cuenta
        if fp.valores.get("cuenta"):
            reg.motivo(*mot_cuenta)

        ultimo = a_fecha(reg.datos["fecha_fin"]) or inicio or (fin_de_mes(self.anio, mes) if mes else None)
        reg.datos["estado"] = "REALIZADO" if ultimo and ultimo < self.corte else "PROGRAMADO"  # R-E1
        notas = [fp.texto("notas")] + [f"[Excel col {letra}] {texto(c)}" for letra, c in sorted(fp.fuera.items())]
        if fp.fuera:
            reg.motivo("datos_fuera_de_columnas")
        reg.datos["notas"] = "\n".join(n for n in notas if n)
        reg.datos["descripcion"] = concepto[:250]

        if not cliente_txt and (concepto or docs):
            reg.motivo("sin_cliente")
        if empresa == "ZEO" and any(d.tipo == documentos.CUENTA_COBRO for d in docs):
            pares = [x for d in docs for x in jb_cc.get(d.numero, [])]
            if pares:
                # D-13: la fila de ZËO con cuenta de cobro de un trabajo que está en JB es de control.
                reg.forzado = E.EXCLUIDO
                reg.motivo("control_de_trabajo_jb")
                reg.datos["par_jb"] = [self.origen(x) for x in pares]
            else:
                reg.motivo("cuenta_de_cobro_en_libro_zeo_sin_par")

    def _desglose(self, reg: Reg, fp: P.FilaPerfil, neto: Decimal):
        """R-K2 y V-P3: el desglose se carga si suma el neto; si el neto es el desglose con retenciones sumadas
        (× 1,04966 o ÷ 0,95034, P-08) se reparte en proporción para que sume el neto; otro caso → REVISAR."""
        desglose = {}
        for col in P.DESGLOSE:
            valor, mot = numeros.leer_dinero(fp.valores.get(col.campo))
            reg.motivo(*mot)
            if valor and valor > 0:
                desglose[col.campo[2:]] = valor
        suma = sum(desglose.values(), CERO)
        reg.datos["desglose_excel"] = {k: str(v) for k, v in desglose.items()}
        reg.datos["desglose"] = {}
        if not desglose or not neto:
            return
        if suma == neto:
            reg.datos["desglose"] = {k: str(v) for k, v in desglose.items()}
            return
        fte = self.tarifa(ParametroTributario.Codigo.RTE_FTE, datetime.date(self.anio, 1, 1))
        ica = self.tarifa(ParametroTributario.Codigo.RTE_ICA, datetime.date(self.anio, 1, 1))
        if fte is not None and ica is not None:
            con_suma = numeros.redondear(suma * (1 + fte + ica))
            con_division = numeros.redondear(suma / (1 - fte - ica))
            if abs(neto - con_suma) <= 1 or abs(neto - con_division) <= 1:
                partes = repartir(neto, desglose)
                reg.datos["desglose"] = {k: str(v) for k, v in partes.items()}
                reg.motivo("desglose_ajustado_a_neto")
                return
        reg.motivo("neto_distinto_de_desglose")

    # --- Documentos de cobro (R-D, D-26, B-2, B-6, B-7, D-34) --------------------------------------------------

    def construir_documentos(self):
        grupos: dict[tuple, list[Reg]] = defaultdict(list)
        for reg in [r for r in self.registros.values() if r.entidad == "PROYECTO" and not r.forzado]:
            for d in reg.datos.get("documentos", []):
                if d["tipo"] is None:
                    doc = self.nuevo("DOCUMENTO", f"DOC|?|{d['numero']}|{reg.clave}", motivos=["numero_no_reconocido"])
                    doc.filas.extend(reg.filas)
                    doc.datos.update(numero=d["numero"])
                    continue
                empresa_doc = "ZEO" if d["tipo"] == documentos.FACTURA else "JB"  # D-15
                grupos[(empresa_doc, d["tipo"], d["numero"])].append(reg)
        for (empresa, tipo, numero), trabajos in grupos.items():
            clientes = {t.datos.get("cliente") or normalizar(t.datos["cliente_texto"]) for t in trabajos}
            if tipo == documentos.CUENTA_COBRO and len(clientes) > 1:
                # B-2: cuentas de cobro del histórico con el mismo número y clientes distintos → una por fila.
                for t in trabajos:
                    self._documento(
                        empresa, tipo, numero, [t], f"DOC|{empresa}|{tipo}|{numero}|{t.clave}", repetido=True
                    )
            else:
                self._documento(empresa, tipo, numero, trabajos, f"DOC|{empresa}|{tipo}|{numero}")
        self._anuladas()

    def _documento(self, empresa, tipo, numero, trabajos: list[Reg], clave: str, repetido=False) -> Reg:
        reg = self.nuevo("DOCUMENTO", clave)
        for t in trabajos:
            reg.filas.extend(t.filas)
            reg.depende("PROYECTO", t.clave)
            self.doc_de_fila.setdefault(t.clave, []).append(clave)
        clientes = {t.datos.get("cliente") or normalizar(t.datos["cliente_texto"]) for t in trabajos}
        if len(clientes) > 1:
            reg.motivo("documento_con_varios_clientes")  # V-D5
        if repetido:
            reg.motivo("numero_repetido")
        if any(t.datos["empresa"] != empresa for t in trabajos):
            reg.motivo(
                "cuenta_de_cobro_en_trabajo_de_zeo" if tipo == documentos.CUENTA_COBRO else "documento_de_otra_empresa"
            )
        reparto = []
        for t in trabajos:
            valor = a_decimal(t.datos.get("valor_neto"))
            if not valor:
                reg.motivo("reparto_sin_valor")
            reparto.append([t.clave, dinero(valor or CERO)])
        fechas = sorted({t.datos["rad"] for t in trabajos if t.datos.get("rad")})
        if len(fechas) > 1:
            reg.motivo("fechas_de_radicacion_distintas")
        emision = a_fecha(self.decidido(reg, "fecha_emision", fechas[0] if fechas else None))
        if emision is None:
            reg.motivo("sin_fecha_emision")  # B-6: no se inventa
        subtotal = sum((Decimal(v) for _, v in reparto), CERO)
        reg.datos.update(
            empresa=empresa,
            tipo=tipo,
            numero=numero,
            proyecto=trabajos[0].clave,
            cliente=trabajos[0].datos.get("cliente"),
            reparto=reparto,
            subtotal=dinero(subtotal),
            fecha_emision=emision.isoformat() if emision else None,
            estado="EMITIDO",
            confirmar_numero_repetido=repetido,
            notas="Importado de " + ", ".join(t.clave for t in trabajos),
        )
        self._impuestos(reg, emision, subtotal)
        if empresa == "ZEO" and emision and reg.datos.get("pct_iva") is not None:
            iva_excel = [a_decimal(t.datos.get("iva_excel")) for t in trabajos]
            if all(v is not None for v in iva_excel) and abs(sum(iva_excel, CERO) - Decimal(reg.datos["iva"])) > 1:
                reg.motivo("iva_distinto_en_excel")  # V-D2
        if tipo == documentos.CUENTA_COBRO and any(a_decimal(t.datos.get("iva_excel")) for t in trabajos):
            reg.motivo("cuenta_de_cobro_con_iva_en_excel")  # D-15: se carga sin IVA
        return reg

    def _impuestos(self, reg: Reg, emision, subtotal: Decimal):
        """Total esperado como lo calculará `registrar_documento` (IVA solo para ZËO), para cuadrar los pagos."""
        if emision is None:
            return
        tarifas = {c: self.tarifa(c, emision) for c in ("IVA", "RTE_FTE", "RTE_ICA")}
        if any(v is None for v in tarifas.values()):
            reg.motivo("sin_parametro_tributario")
            return
        iva = numeros.redondear(subtotal * tarifas["IVA"]) if reg.datos["empresa"] == "ZEO" else CERO
        reg.datos.update(pct_iva=str(tarifas["IVA"]), iva=dinero(iva), total=dinero(subtotal + iva))
        self._contra_dian(reg)

    def _contra_dian(self, reg: Reg):
        """D-38: la factura electrónica de la DIAN manda sobre el Excel y sobre el cálculo.

        Los valores de la factura llegan como decisiones (`subtotal_dian`, `iva_dian`, `total_dian`). Si alguno no
        coincide al centavo con lo que calculará `registrar_documento`, el documento queda BLOQUEADO
        (`difiere_de_factura_dian`): la plataforma calcula el IVA y no puede guardar uno distinto sin cambiar la
        fórmula (decisión de Andrés). Las facturas del saldo inicial exigen esos valores (`sin_valores_dian`).
        """
        dec = self.decisiones.get(reg.clave, {})
        dian = {campo: a_decimal(dec.get(f"{campo}_dian")) for campo in ("subtotal", "iva", "total")}
        if not any(v is not None for v in dian.values()):
            if reg.datos.get("saldo_inicial"):
                reg.motivo("sin_valores_dian")
            return
        reg.datos["dian"] = {campo: dinero(v) for campo, v in dian.items()}
        reg.motivos[:] = [m for m in reg.motivos if m != "sin_valores_dian"]
        for campo, valor in dian.items():
            if valor is not None and a_decimal(reg.datos.get(campo)) != valor:
                reg.motivo("difiere_de_factura_dian")
                return

    def _anuladas(self):
        """R-D6 y B-7: las que CONTROL IVA marca como anuladas. Si no están en 2026 GENERAL, van en el trabajo del
        documento que las reemplaza, que lo dice una decisión (P-72); sin ella no se cargan."""
        for fp in self.hoja(P.CONTROL_IVA):
            if fp.tipo != "DATO":
                continue
            marcas = " ".join(normalizar(fp.texto(c)) for c in ("cliente", "cuenta", "notas"))
            if "ANULAD" not in marcas:
                continue
            for d in documentos.leer_documentos(fp.texto("doc")):
                if d.tipo != documentos.FACTURA:
                    continue
                clave = f"DOC|ZEO|FACTURA|{d.numero}"
                reg = self.registros.get(("DOCUMENTO", clave))
                if reg is None:
                    reg = self.nuevo("DOCUMENTO", clave, fp.fila)
                    neto, mot = numeros.leer_dinero(fp.valores.get("neto"))
                    reg.motivo(*mot)
                    rad, _, _ = leer_fecha(fp.valores.get("rad"))
                    fecha_fact, _, _ = leer_fecha(fp.valores.get("fecha"))
                    emision = a_fecha(self.decidido(reg, "fecha_emision", rad or fecha_fact))
                    reg.datos.update(
                        empresa="ZEO",
                        tipo=documentos.FACTURA,
                        numero=d.numero,
                        subtotal=dinero(neto),
                        reparto=[],
                        fecha_emision=emision.isoformat() if emision else None,
                        notas=f"Importado de {self.origen(fp)} (anulada)",
                    )
                    if emision is None:
                        reg.motivo("sin_fecha_emision")
                    if not neto:
                        reg.motivo("reparto_sin_valor")
                    self._impuestos(reg, emision, neto or CERO)
                else:
                    reg.filas.append(fp.fila)
                reg.datos["estado"] = "ANULADO"
                reemplazo = self.decidido(reg, "reemplazado_por", None)
                if reemplazo:
                    clave_r = f"DOC|ZEO|FACTURA|{documentos.leer_documentos(reemplazo)[0].numero}"
                    reg.datos["reemplazado_por"] = clave_r
                    reg.depende("DOCUMENTO", clave_r)
                    if not reg.datos.get("proyecto"):
                        nuevo = self.registros.get(("DOCUMENTO", clave_r))
                        if nuevo:
                            reg.datos.update(
                                proyecto=nuevo.datos.get("proyecto"),
                                cliente=nuevo.datos.get("cliente"),
                                reparto=[[nuevo.datos.get("proyecto"), reg.datos["subtotal"] or "0"]],
                            )
                            reg.depende("PROYECTO", nuevo.datos.get("proyecto"))
                        else:
                            reg.motivo("dependencia_no_resuelta")
                elif not reg.datos.get("proyecto"):
                    reg.motivo("anulada_sin_reemplazo")
                else:
                    reg.motivo("anulada_sin_reemplazo_confirmado")

    # --- Recaudos (R-P1 a R-P7) ---------------------------------------------------------------------------------

    def construir_recaudos(self):
        """ZËO: el dinero sale de INGRESOS MES; JB: de 2026 GENERAL (R-P1). Se aplican en orden de fecha para
        llevar el saldo de cada documento (V-R3)."""
        candidatos = []
        for fp in self.hoja(P.INGRESOS):
            if fp.tipo in ("MES", "VACIA"):
                continue
            if fp.tipo != "DATO":
                self.nuevo("RECAUDO", self.origen(fp), fp.fila, forzado=E.EXCLUIDO, motivos=["fila_total"])
                continue
            candidatos.append(self._recaudo_ingresos(fp))
        for reg in [r for r in list(self.registros.values()) if r.entidad == "PROYECTO" and not r.forzado]:
            recibido = a_decimal(reg.datos.get("recibido_excel"))
            if not recibido:
                continue
            if reg.datos["documentos"]:
                if reg.datos["empresa"] == "JB":
                    candidatos.append(self._recaudo_jb(reg, recibido))
            else:
                self._cobro_sin_documento(reg, recibido)
        self._saldo_inicial()
        saldos = {
            r.clave: a_decimal(r.datos.get("total"))
            for r in self.registros.values()
            if r.entidad == "DOCUMENTO" and r.datos.get("total")
        }
        orden = sorted((c for c in candidatos if c), key=lambda r: (r.datos.get("fecha") or "9999", r.clave))
        for reg in orden:
            self._aplicar(reg, saldos)

    def _recaudo_ingresos(self, fp: P.FilaPerfil) -> Reg:
        reg = self.nuevo("RECAUDO", self.origen(fp), fp.fila)
        cliente_txt = fp.texto("cliente")
        h, problema = self.homologar(Homologacion.Tipo.CLIENTE, cliente_txt, fp.fila)
        reg.originales = {"cliente": cliente_txt, "documentos": fp.texto("doc"), "recibido": fp.texto("recibido")}
        celda = fp.valores.get("recibido")
        valor, mot = (None, ["subtotal_en_fila_de_datos"]) if numeros.es_suma(celda) else numeros.leer_dinero(celda)
        reg.motivo(*mot)
        fecha, _, mot_f = leer_fecha(fp.valores.get("pag"))
        reg.motivo(*mot_f)
        cuenta, mot_c = catalogo.cuenta(fp.valores.get("cuenta"))
        reg.motivo(*mot_c)
        numeros_docs = [d.numero for d in documentos.leer_documentos(fp.texto("doc"))]
        rad, _, _ = leer_fecha(fp.valores.get("rad"))
        reg.datos.update(
            empresa="ZEO",
            origen=reg.clave,
            cliente_texto=cliente_txt,
            cliente_fila=self.clave_tercero("CLIENTE", h) if h else None,
            neto_excel=dinero(numeros.leer_dinero(fp.valores.get("neto"))[0]),
            rad=rad.isoformat() if rad else None,
            notas=fp.texto("notas"),
            valor_excel=dinero(valor),
        )
        self._datos_pago(reg, valor, fecha, cuenta, numeros_docs, problema_cliente=problema)
        return reg

    def _recaudo_jb(self, trabajo: Reg, recibido: Decimal) -> Reg:
        reg = self.nuevo("RECAUDO", f"{trabajo.clave}|RECAUDO")
        reg.filas.extend(trabajo.filas)
        reg.datos.update(
            empresa="JB",
            origen=trabajo.clave,
            cliente_texto=trabajo.datos["cliente_texto"],
            cliente_fila=trabajo.datos.get("cliente"),
            notas="",
            valor_excel=dinero(recibido),
            claves_documento=self.doc_de_fila.get(trabajo.clave, []),
        )
        self._datos_pago(reg, recibido, a_fecha(trabajo.datos.get("pag")), None, [], problema_cliente=None)
        return reg

    def _datos_pago(self, reg: Reg, valor, fecha, cuenta, numeros_docs, problema_cliente):
        valor = a_decimal(self.decidido(reg, "valor", valor))
        fecha = a_fecha(self.decidido(reg, "fecha", fecha))
        cuenta = self.decidido(reg, "cuenta", cuenta)
        numeros_docs = self.decidido(reg, "documentos", numeros_docs)
        if valor is None or valor <= 0:
            reg.motivo("fecha_pago_sin_valor" if fecha else "recaudo_sin_valor")  # R-P4 (P-39)
        elif fecha is None:
            reg.motivo("recaudo_sin_fecha")
        if cuenta is None:
            reg.motivo("cuenta_desconocida")  # B-3: se carga sin cuenta, marcado
        if problema_cliente and problema_cliente != "sin_cliente":
            reg.motivo(problema_cliente)
        reg.datos.update(
            valor=dinero(valor),
            fecha=fecha.isoformat() if fecha else None,
            cuenta=cuenta,
            medio="BANCO",
            numeros_documento=numeros_docs,
        )

    def _cobro_sin_documento(self, trabajo: Reg, recibido: Decimal):
        """D-12 y T-48: trabajo cobrado sin factura (efectivo o canje). Cómo se cobró lo dice una decisión (P-50)."""
        reg = self.nuevo("RECAUDO", f"{trabajo.clave}|COBRO")
        reg.filas.extend(trabajo.filas)
        reg.depende("PROYECTO", trabajo.clave)
        if trabajo.datos.get("cliente"):
            reg.depende("CLIENTE", trabajo.datos["cliente"])
        medio = self.decidido(reg, "medio", None)
        if medio not in ("BANCO", "EFECTIVO", "CANJE"):
            reg.motivo("cobro_sin_documento_sin_medio")
        valor = a_decimal(self.decidido(reg, "valor", recibido))
        fecha = a_fecha(self.decidido(reg, "fecha", trabajo.datos.get("pag")))
        if fecha is None:
            reg.motivo("recaudo_sin_fecha")
        neto = a_decimal(trabajo.datos.get("valor_neto")) or CERO
        if valor and valor > neto:
            reg.motivo("cobro_mayor_que_trabajo")
        cuenta = self.decidido(reg, "cuenta", trabajo.datos.get("cuenta"))
        if medio == "BANCO" and not cuenta:
            reg.motivo("cuenta_desconocida")
        reg.datos.update(
            empresa=trabajo.datos["empresa"],
            origen=trabajo.clave,
            cliente=trabajo.datos.get("cliente"),
            fecha=fecha.isoformat() if fecha else None,
            medio=medio,
            cuenta=cuenta if medio == "BANCO" else None,
            valor=dinero(valor),
            aplicaciones=[{"proyecto": trabajo.clave, "valor_aplicado": dinero(valor)}],
            notas="Cobro sin documento importado del Excel",
        )

    def _documentos_de(self, reg: Reg) -> list[str] | None:
        """Claves de staging de los documentos que paga el recaudo; None si alguno no se encuentra."""
        if reg.datos.get("claves_documento"):
            return reg.datos["claves_documento"]
        claves = []
        for numero in reg.datos.get("numeros_documento") or []:
            encontrados = [
                r.clave
                for r in self.registros.values()
                if r.entidad == "DOCUMENTO" and r.datos.get("numero") == numero and r.datos.get("estado") != "ANULADO"
            ]
            if len(encontrados) != 1:
                reg.motivo("documento_ambiguo" if encontrados else "documento_no_encontrado")
                return None
            claves.append(encontrados[0])
        return claves

    def _aplicar(self, reg: Reg, saldos: dict):
        """R-P2, R-P3, R-P5, R-P6: reparte el dinero entre los documentos y explica la diferencia con retenciones
        SOLO si cuadra al peso con las tarifas vigentes. Si no, no se inventa: queda saldo y el registro en REVISAR."""
        valor, fecha = a_decimal(reg.datos.get("valor")), a_fecha(reg.datos.get("fecha"))
        claves = self._documentos_de(reg)
        if claves is None:
            return
        if not claves:
            claves = self._proponer_por_valor(reg, valor, saldos)
            if not claves:
                return
        docs = [self.registros[("DOCUMENTO", c)] for c in claves]
        for d in docs:
            reg.depende("DOCUMENTO", d.clave)
        cliente = docs[0].datos.get("cliente")
        reg.datos["cliente"] = cliente
        if cliente:
            reg.depende("CLIENTE", cliente)
        if reg.datos.get("cliente_fila") and cliente and reg.datos["cliente_fila"] != cliente:
            reg.motivo("cliente_distinto_del_documento")  # V-R2
        if any(d.datos.get("empresa") != reg.datos["empresa"] for d in docs):
            reg.motivo("documento_de_otra_empresa")
            return
        if valor is None or valor <= 0 or fecha is None:
            return
        if any(saldos.get(d.clave) is None for d in docs):
            reg.motivo("dependencia_no_resuelta")
            return
        for d in docs:
            if d.datos.get("fecha_emision") and fecha < a_fecha(d.datos["fecha_emision"]):
                reg.motivo("fecha_pago_anterior_a_emision")  # V-R4
        pct_fte = self.tarifa("RTE_FTE", fecha) or CERO
        pct_ica = self.tarifa("RTE_ICA", fecha) or CERO
        if len(docs) == 1:
            d = docs[0]
            saldo = saldos[d.clave]
            if valor > saldo:
                reg.motivo("recibido_mayor_que_saldo")  # R-P5
                return
            explicacion = retenciones.explicar_recaudo(saldo, valor, Decimal(d.datos["subtotal"]), pct_fte, pct_ica)
            if explicacion:
                _, rf, ri = explicacion
                if rf or ri:
                    reg.motivo("retenciones_explicadas")
            else:
                rf = ri = CERO
                reg.motivo("diferencia_no_explicada")
            aplicaciones = [(d, valor, rf, ri)]
        else:
            aplicaciones = self._repartir(docs, valor, saldos, pct_fte, pct_ica)
            if aplicaciones is None:
                reg.motivo("reparto_de_pago_no_cuadra")  # R-P2
                return
        reg.datos["aplicaciones"] = [
            {
                "documento": d.clave,
                "valor_aplicado": dinero(v),
                "retencion_fuente": dinero(rf),
                "retencion_ica": dinero(ri),
            }
            for d, v, rf, ri in aplicaciones
        ]
        for d, v, rf, ri in aplicaciones:
            saldos[d.clave] -= v + rf + ri

    @staticmethod
    def _repartir(docs, valor, saldos, pct_fte, pct_ica):
        for con_ica, con_fte in ((False, False), (True, False), (True, True)):
            partes = []
            for d in docs:
                neto = Decimal(d.datos["subtotal"])
                rf = numeros.redondear(neto * pct_fte) if con_fte else CERO
                ri = numeros.redondear(neto * pct_ica) if con_ica else CERO
                partes.append([d, saldos[d.clave] - rf - ri, rf, ri])
            diferencia = sum((p[1] for p in partes), CERO) - valor
            if abs(diferencia) <= retenciones.TOLERANCIA and (diferencia == 0 or con_ica):
                partes[-1][1] -= diferencia
                partes[-1][3] += diferencia
                if all(p[1] > 0 and p[3] >= 0 for p in partes):
                    return [tuple(p) for p in partes]
        return None

    def _proponer_por_valor(self, reg: Reg, valor, saldos) -> list[str]:
        """R-P6: ingreso sin número de documento → si hay UN único documento abierto del mismo cliente con ese
        saldo (o ese saldo menos retenciones), se propone (REVISAR); si no, BLOQUEADO."""
        cliente = reg.datos.get("cliente_fila")
        if not cliente or valor is None:
            reg.motivo("ingreso_sin_documento")
            return []
        fecha = a_fecha(reg.datos.get("fecha")) or datetime.date(self.anio, 12, 31)
        pct_fte, pct_ica = self.tarifa("RTE_FTE", fecha) or CERO, self.tarifa("RTE_ICA", fecha) or CERO
        opciones = []
        for r in self.registros.values():
            if r.entidad != "DOCUMENTO" or r.datos.get("cliente") != cliente or not saldos.get(r.clave):
                continue
            if r.datos.get("estado") == "ANULADO":
                continue
            if retenciones.explicar_recaudo(saldos[r.clave], valor, Decimal(r.datos["subtotal"]), pct_fte, pct_ica):
                opciones.append(r.clave)
        if len(opciones) == 1:
            reg.motivo("documento_propuesto_por_valor")
            return opciones
        reg.motivo("ingreso_sin_documento")
        return []

    def _saldo_inicial(self):
        """D-34: facturas de 2025 que solo aparecen en INGRESOS MES → documento en un proyecto "Saldo inicial"."""
        por_cliente: dict[str, list[Reg]] = defaultdict(list)
        for reg in [r for r in self.registros.values() if r.entidad == "RECAUDO" and r.datos.get("empresa") == "ZEO"]:
            numeros_docs = reg.datos.get("numeros_documento") or []
            for numero in numeros_docs:
                if not numero.startswith("ZEO") or ("DOCUMENTO", f"DOC|ZEO|FACTURA|{numero}") in self.registros:
                    continue
                cliente = reg.datos.get("cliente_fila")
                doc = self.nuevo("DOCUMENTO", f"DOC|ZEO|FACTURA|{numero}")
                doc.filas.extend(reg.filas)
                subtotal = a_decimal(reg.datos.get("neto_excel")) if len(numeros_docs) == 1 else None
                subtotal = a_decimal(self.decidido(doc, "subtotal", subtotal))
                if subtotal is None:
                    doc.motivo("valor_por_documento_desconocido")
                emision = a_fecha(self.decidido(doc, "fecha_emision", reg.datos.get("rad") or None))
                if emision is None:
                    doc.motivo("sin_fecha_emision")  # P-54
                if not cliente:
                    doc.motivo("tercero_sin_homologar")
                clave_saldo = f"SALDO{self.anio - 1}|{cliente}"
                doc.datos.update(
                    empresa="ZEO",
                    tipo=documentos.FACTURA,
                    numero=numero,
                    proyecto=clave_saldo,
                    cliente=cliente,
                    subtotal=dinero(subtotal),
                    reparto=[[clave_saldo, dinero(subtotal or CERO)]],
                    fecha_emision=emision.isoformat() if emision else None,
                    estado="EMITIDO",
                    saldo_inicial=True,
                    notas=f"Factura de {self.anio - 1} importada de {reg.clave}",
                )
                doc.motivo("saldo_inicial")
                doc.depende("PROYECTO", clave_saldo)
                self._impuestos(doc, emision, subtotal or CERO)
                if cliente:
                    por_cliente[cliente].append(doc)
        for cliente, docs in por_cliente.items():
            valor = sum((a_decimal(d.datos["subtotal"]) or CERO for d in docs), CERO)
            reg = self.nuevo("PROYECTO", f"SALDO{self.anio - 1}|{cliente}")
            for d in docs:
                reg.filas.extend(d.filas)
            reg.depende("CLIENTE", cliente)
            reg.datos.update(
                empresa="ZEO",
                cliente=cliente,
                referencia="",
                descripcion=f"Saldo inicial {self.anio - 1}: facturas de {self.anio - 1} cobradas en {self.anio}",
                anio=self.anio - 1,
                mes=12,
                fecha_inicio=None,
                fecha_fin=None,
                dias=[],
                valor_neto=dinero(valor),
                desglose={},
                estado="REALIZADO",
                notas="Proyecto técnico de la migración (D-34)",
                dias_texto_origen="",
                origen=reg.clave,
            )
            reg.motivo("saldo_inicial")

    # --- PROV → COSTO (R-L1, R-K, B-5) --------------------------------------------------------------------------

    def construir_costos(self):
        trabajos = {
            r.clave: self._huella_trabajo(r)
            for r in self.registros.values()
            if r.entidad == "PROYECTO" and not r.forzado and r.datos.get("mes") and not r.clave.startswith("SALDO")
        }
        for fp in self.hoja(P.PROV):
            if fp.tipo in ("MES", "VACIA"):
                continue
            if fp.tipo != "DATO":
                motivo = "bloque_conciliacion_prov" if fp.tipo == "BLOQUE" else "fila_total"
                self.nuevo("COSTO", self.origen(fp), fp.fila, forzado=E.EXCLUIDO, motivos=[motivo])
                continue
            self._costo(fp, trabajos)

    def _huella_trabajo(self, r: Reg) -> enlace.Huella:
        principal, _ = partes_tercero(r.datos.get("cliente_texto", ""))
        clientes = {normalizar(principal), normalizar(r.datos.get("cliente_texto", ""))}
        if r.datos.get("cliente_destino"):
            clientes.add(normalizar(r.datos["cliente_destino"]))
        return enlace.Huella(
            r.datos.get("mes"),
            frozenset(r.datos.get("dias") or []),
            frozenset(c for c in clientes if c),
            frozenset(palabras(r.datos.get("cliente_texto", ""), r.datos.get("concepto", ""))),
        )

    def _costo(self, fp: P.FilaPerfil, trabajos: dict):
        origen = self.origen(fp)
        base = Reg("COSTO", origen)
        base.filas.append(fp.fila)
        cliente_txt, concepto, prov_txt = fp.texto("cliente"), fp.texto("concepto"), fp.texto("proveedor")
        base.originales = {"cliente": cliente_txt, "proveedor": prov_txt, "valor": fp.texto("valor")}
        h, problema = self.homologar(Homologacion.Tipo.PROVEEDOR, prov_txt, fp.fila)
        base.motivo(problema)
        equipo_propio = h is not None and h.destino_nombre == Homologacion.EQUIPO_PROPIO
        if h and not equipo_propio:
            base.datos["proveedor"] = self.clave_tercero("PROVEEDOR", h)
            base.depende("PROVEEDOR", base.datos["proveedor"])

        celda = fp.valores.get("valor")
        valor, mot = (None, ["subtotal_en_fila_de_datos"]) if numeros.es_suma(celda) else numeros.leer_dinero(celda)
        base.motivo(*mot)
        base.datos["valor_excel"] = dinero(valor)
        dias = dias_trabajo(fp.valores.get("fecha"), self.anio, fp.mes)
        pago, marca, mot_p = leer_fecha(fp.valores.get("pag"))
        base.motivo(*mot_p)

        # R-L1: enlace con el trabajo.
        principal, _ = partes_tercero(cliente_txt)
        clientes = {normalizar(principal), normalizar(cliente_txt)}
        hc = self.homologaciones.get((Homologacion.Tipo.CLIENTE, normalizar(cliente_txt)))
        if hc and hc.estado == Homologacion.Estado.APROBADA:
            clientes.add(normalizar(hc.destino_nombre))
        huella = enlace.Huella(
            fp.mes,
            frozenset(dias.dias),
            frozenset(c for c in clientes if c),
            frozenset(palabras(cliente_txt, concepto)),
        )
        resultado, ganadores, puntos = enlace.elegir(huella, trabajos)
        proyecto = ganadores[0] if resultado == "UNICO" else None
        base.datos["enlace"] = {"resultado": resultado, "candidatos": ganadores, "puntaje": puntos}

        # Una fila con desglose que suma el valor → un costo por categoría (R-K2).
        desglose = {}
        for col in P.DESGLOSE:
            v, _ = numeros.leer_dinero(fp.valores.get(col.campo))
            if v and v > 0:
                desglose[col.campo[2:]] = v
        if desglose and valor and sum(desglose.values(), CERO) == valor and len(desglose) > 1:
            partes = list(desglose.items())
        else:
            if desglose and valor and sum(desglose.values(), CERO) != valor:
                base.motivo("desglose_distinto_del_valor")
            cats = list(desglose) or catalogo.categorias(concepto)
            partes = [(cats[0] if cats else None, valor)]

        for categoria, valor_parte in partes:
            clave = origen if len(partes) == 1 else f"{origen}|{categoria}"
            reg = self.nuevo(
                "COSTO",
                clave,
                datos=dict(base.datos),
                originales=dict(base.originales),
                motivos=list(base.motivos),
                dependencias=[list(d) for d in base.dependencias],
                filas=list(base.filas),
            )
            if equipo_propio:
                reg.forzado = E.SIN_DESTINO
                reg.motivo("equipo_propio")  # A-10
            proyecto_reg = self.decidido(reg, "proyecto", proyecto)
            if resultado == "AMBIGUO" and proyecto_reg is None:
                reg.motivo("costo_ambiguo")
            elif resultado == "SIN_TRABAJO" and proyecto_reg is None:
                reg.motivo("costo_sin_trabajo")
            elif resultado == "UNICO" and puntos < enlace.COMPLETO and proyecto_reg == proyecto:
                reg.motivo("enlace_parcial")
            if proyecto_reg:
                reg.depende("PROYECTO", proyecto_reg)
            categoria = self.decidido(reg, "categoria", categoria)
            if not categoria:
                reg.motivo("categoria_no_reconocida")
            valor_parte = a_decimal(self.decidido(reg, "valor", valor_parte))
            if not valor_parte:
                reg.motivo("costo_sin_valor")  # P-62: no se crea en 0
            fecha = dias.inicio
            if fecha is None and proyecto_reg and ("PROYECTO", proyecto_reg) in self.registros:
                fecha = a_fecha(self.registros[("PROYECTO", proyecto_reg)].datos.get("fecha_inicio"))
                if fecha:
                    reg.motivo("fecha_tomada_del_trabajo")
            fecha = a_fecha(self.decidido(reg, "fecha", fecha))
            if fecha is None:
                reg.motivo("costo_sin_fecha")
            reg.datos.update(
                origen=origen,
                empresa="ZEO",  # B-5: la que paga (PROV es el libro de ZËO)
                proyecto=proyecto_reg,
                categoria=categoria,
                valor=dinero(valor_parte),
                fecha=fecha.isoformat() if fecha else None,
                descripcion=concepto[:200],
                numero_documento=fp.texto("doc")[:40],
                fecha_pago=pago.isoformat() if pago else None,
                marca_pagado=marca,
                notas=fp.texto("notas"),
            )

    # --- EGRESOS → PAGO_PROVEEDOR / EGRESO (R-G1 a R-G4) --------------------------------------------------------

    def construir_pagos(self):
        grupos: dict[tuple[str, str], list[Reg]] = defaultdict(list)
        for r in self.registros.values():
            if r.entidad == "COSTO" and not r.forzado and r.datos.get("fecha_pago") and r.datos.get("proveedor"):
                if a_decimal(r.datos.get("valor")):
                    grupos[(r.datos["proveedor"], r.datos["fecha_pago"])].append(r)
        usados: set[tuple[str, str]] = set()
        for fp in self.hoja(P.EGRESOS):
            if fp.tipo in ("MES", "VACIA"):
                continue
            if fp.tipo != "DATO":
                self.nuevo("EGRESO", self.origen(fp), fp.fila, forzado=E.EXCLUIDO, motivos=["fila_total"])
                continue
            self._egreso(fp, grupos, usados)
        for (_, _), costos in grupos.items():
            for c in costos:
                if not c.datos.get("pago"):
                    c.motivo("pagado_segun_excel_sin_egreso")  # R-G3 / B-9

    def _egreso(self, fp: P.FilaPerfil, grupos: dict, usados: set):
        origen = self.origen(fp)
        celda = fp.valores.get("valor")
        valor, mot = (None, ["subtotal_en_fila_de_datos"]) if numeros.es_suma(celda) else numeros.leer_dinero(celda)
        dia = texto(fp.valores.get("dia"))
        fecha = None
        if fp.mes and dia.replace(".0", "").isdigit():
            try:
                fecha = datetime.date(self.anio, fp.mes, int(float(dia)))
            except ValueError:
                pass
        cuenta, mot_c = catalogo.cuenta(fp.valores.get("medio"))
        tercero = fp.texto("tercero")
        h, _ = self.homologar(Homologacion.Tipo.PROVEEDOR, tercero, fp.fila) if tercero else (None, None)
        datos = {
            "origen": origen,
            "fecha": fecha.isoformat() if fecha else None,
            "valor": dinero(valor),
            "concepto": fp.texto("concepto"),
            "tercero_texto": tercero,
            "cuenta": cuenta,
            "notas": fp.texto("notas"),
        }
        coincidencias = []
        if h and h.destino_nombre != Homologacion.EQUIPO_PROPIO and valor and fecha:
            proveedor = self.clave_tercero("PROVEEDOR", h)
            # D-39: retención a proveedores por servicios, 4 % (declarante) o 6 % (no declarante), con su vigencia.
            tarifas_fte = [(c, self.tarifa(c, fecha)) for c in (RF_DECLARANTE, RF_NO_DECLARANTE)]
            tarifas_fte = [(c, pct) for c, pct in tarifas_fte if pct is not None]
            pct_ica = self.tarifa("RTE_ICA", fecha)
            for (prov, fecha_pago), costos in grupos.items():
                if prov != proveedor or (prov, fecha_pago) in usados or not tarifas_fte or pct_ica is None:
                    continue
                valores = [Decimal(c.datos["valor"]) for c in costos]
                cuadres = {}
                for codigo, pct_fte in tarifas_fte:
                    cuadre = retenciones.conciliar_pago(valores, valor, pct_fte, pct_ica)
                    if cuadre:
                        # Sin retención en la fuente el resultado no depende de la tarifa: cuenta una sola vez.
                        llave = cuadre[0] if cuadre[0] != "fuente_e_ica" else codigo
                        cuadres.setdefault(llave, (codigo, pct_fte, cuadre))
                for codigo, pct_fte, cuadre in cuadres.values():
                    coincidencias.append(((prov, fecha_pago), costos, cuadre, (codigo, pct_fte)))
        if len(coincidencias) != 1:
            reg = self.nuevo("EGRESO", origen, fp.fila, datos=datos, forzado=E.SIN_DESTINO)
            reg.motivo(*mot, *mot_c)
            reg.motivo("egreso_sin_costos_que_cuadren" if h else "egreso_general")  # R-G4 / A-09
            if len(coincidencias) > 1:
                reg.motivo("egreso_con_varios_cuadres")
            return
        grupo, costos, (combinacion, partes), (codigo_fte, pct_fte) = coincidencias[0]
        usados.add(grupo)
        reg = self.nuevo("PAGO_PROVEEDOR", origen, fp.fila, datos=datos)
        reg.motivo(*mot, *mot_c)
        if cuenta is None:
            reg.motivo("cuenta_desconocida")
        con_fte = combinacion == "fuente_e_ica"
        if con_fte and codigo_fte == RF_NO_DECLARANTE:
            reg.motivo("retencion_no_declarante")  # D-39: se carga por revisar, con la tarifa anotada
        reg.datos.update(
            proveedor=grupo[0],
            combinacion=combinacion,
            tarifa_fte=str(codigo_fte) if con_fte else None,
            pct_fte=str(pct_fte) if con_fte else None,
            aplicaciones=[
                {"costo": c.clave, "valor": dinero(d), "retencion_fuente": dinero(rf), "retencion_ica": dinero(ri)}
                for c, (d, rf, ri) in zip(costos, partes, strict=True)
            ],
        )
        if combinacion != "sin_retenciones":
            reg.motivo("retenciones_explicadas")
        reg.depende("PROVEEDOR", grupo[0])
        for c in costos:
            reg.depende("COSTO", c.clave)
            c.datos["pago"] = origen

    # --- GASTOS FIJOS MES (sin destino hasta la etapa 10) -------------------------------------------------------

    def construir_gastos_fijos(self):
        filas = sorted(self.filas.get(("CG_ZEO", "GASTOS FIJOS MES"), []), key=lambda f: f.fila)
        encabezado = next(
            (f for f in filas if any(normalizar(texto(c)) == "CATEGORIA" for c in f.celdas.values())), None
        )
        if encabezado is None:
            return
        from .reglas.fechas import mes_de_titulo

        meses = {letra: mes_de_titulo(texto(c)) for letra, c in encabezado.celdas.items() if mes_de_titulo(texto(c))}
        col_cat = next(letra for letra, c in encabezado.celdas.items() if normalizar(texto(c)) == "CATEGORIA")
        for f in filas:
            if f.fila <= encabezado.fila:
                continue
            categoria = texto(f.celdas.get(col_cat))
            for letra, mes in meses.items():
                valor, mot = numeros.leer_dinero(f.celdas.get(letra))
                if valor is None and not mot:
                    continue
                clave = f"{f.origen}|{letra}"
                es_total = "TOTAL" in normalizar(categoria) or (not categoria and numeros.es_suma(f.celdas.get(letra)))
                self.nuevo(
                    "GASTO_FIJO",
                    clave,
                    f,
                    datos={"categoria": categoria, "mes": mes, "valor": dinero(valor), "origen": clave},
                    motivos=["fila_total"] if es_total else [*mot, "gasto_fijo_sin_modulo"],
                    forzado=E.EXCLUIDO if es_total else E.SIN_DESTINO,
                )

    # --- Estados, dependencias y decisiones finales -------------------------------------------------------------

    def cerrar(self):
        for reg in self.registros.values():
            dec = self.decisiones.get(reg.clave, {})
            resueltos = set(dec.get("motivos_resueltos") or [])
            if resueltos:
                reg.motivos[:] = [m for m in reg.motivos if m not in resueltos]
                reg.motivo("decision_aplicada")
            if dec.get("excluir"):
                reg.forzado = E.EXCLUIDO
                reg.motivo("excluido_por_decision")
            elif dec.get("sin_destino"):
                reg.forzado = E.SIN_DESTINO
                reg.motivo("sin_destino_por_decision")
            reg.estado = self._estado(reg)
        # V-G2: una dependencia que no se puede cargar bloquea al que depende de ella (hasta que no cambie nada).
        vinculados = set(VinculoCarga.objects.filter(revertido=False).values_list("entidad", "clave_natural"))
        cambio = True
        while cambio:
            cambio = False
            for reg in self.registros.values():
                if reg.estado not in (E.VALIDO, E.REVISAR):
                    continue
                for entidad, clave in reg.dependencias:
                    dep = self.registros.get((entidad, clave))
                    ok = (dep is not None and dep.estado in (E.VALIDO, E.REVISAR)) or (entidad, clave) in vinculados
                    if not ok:
                        reg.motivo("dependencia_no_resuelta")
                        reg.datos.setdefault("dependencias_bloqueadas", []).append(f"{entidad} {clave}")
                        reg.estado = E.BLOQUEADO
                        cambio = True
                        break

    @staticmethod
    def _estado(reg: Reg) -> str:
        if reg.forzado:
            return reg.forzado
        if any(m in BLOQUEAN for m in reg.motivos):
            return E.BLOQUEADO
        if any(m not in INFORMATIVOS for m in reg.motivos):
            return E.REVISAR
        return E.VALIDO

    def guardar(self):
        objetos = []
        for reg in self.registros.values():
            objetos.append(
                RegistroStaging(
                    lote=self.lote,
                    entidad=reg.entidad,
                    clave_natural=reg.clave,
                    estado=reg.estado,
                    datos=reg.datos,
                    originales=reg.originales,
                    motivos=reg.motivos,
                    dependencias=reg.dependencias,
                )
            )
        creados = RegistroStaging.objects.bulk_create(objetos, batch_size=500)
        enlaces = []
        Through = RegistroStaging.filas_origen.through
        for obj, reg in zip(creados, self.registros.values(), strict=True):
            for fila_id in dict.fromkeys(f.pk for f in reg.filas):
                enlaces.append(Through(registrostaging_id=obj.pk, filacruda_id=fila_id))
        Through.objects.bulk_create(enlaces, batch_size=1000)
        for (tipo, norm), n in self.apariciones.items():
            Homologacion.objects.filter(tipo=tipo, texto_normalizado=norm).update(apariciones=n)


class ErrorTransformacion(Exception):
    """El lote no se puede construir (p. ej. una hoja cambió de forma). El mensaje se muestra tal cual."""


def transformar(*, fecha_corte: datetime.date, anio: int = 2026, usuario=None) -> Lote:
    """Crea un lote con el staging completo desde lo último extraído de cada libro."""
    from .validacion import controles_de_transformacion
    from .version import version_actual

    archivos = [a for a in (ultimo_archivo("CG_ZEO"), ultimo_archivo("CG_JB")) if a]
    if not archivos:
        raise ErrorTransformacion("No hay archivos extraídos. Ejecute primero etl_extraer.")
    with transaction.atomic():
        lote = Lote.objects.create(
            fecha_corte=fecha_corte, anio=anio, version_reglas="", creado_por=usuario, actualizado_por=usuario
        )
        lote.archivos.set(archivos)
        filas = defaultdict(list)
        for f in FilaCruda.objects.filter(archivo__in=archivos).select_related("archivo"):
            filas[(f.archivo.codigo, f.hoja)].append(f)
        t = Transformador(lote, filas, usuario)
        t.construir_proyectos()
        t.construir_documentos()
        t.construir_recaudos()
        t.construir_costos()
        t.construir_pagos()
        t.construir_gastos_fijos()
        t.construir_terceros()
        t.cerrar()
        t.guardar()
        conteos: dict = defaultdict(lambda: defaultdict(int))
        for reg in t.registros.values():
            conteos[reg.entidad][reg.estado] += 1
        lote.conteos = {e: dict(v) for e, v in conteos.items()}
        lote.controles = controles_de_transformacion(t)
        lote.version_reglas = version_actual()
        lote.actualizado_en = timezone.now()
        lote.save()
    log.info("Lote %s transformado: %s registros", lote.pk, len(t.registros))
    return lote
