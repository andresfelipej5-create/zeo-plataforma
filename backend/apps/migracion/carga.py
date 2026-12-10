"""Carga controlada (staging → plataforma) y reversión (MIGRATION_PLAN.md §5, DATA_VALIDATION.md §5).

- Se carga con los SERVICIOS de cada app (las mismas reglas que en pantalla), nunca con SQL directo.
- ENSAYO (por defecto): todo dentro de una transacción que se revierte al final; queda el resultado en el lote.
- DEFINITIVO: solo si el ensayo de ese lote pasó, Andrés lo aprobó, las reglas no cambiaron, y con respaldo previo.
  Se vuelven a comprobar los cuadres dentro de la transacción; si algo falla, no queda nada cargado.
- Idempotencia (R-U5): un registro cuya clave natural ya tiene `VinculoCarga` no se vuelve a crear; si sus datos
  cambiaron, es un CONFLICTO que se reporta y no se sobrescribe.
- Reversión: borra solo lo que el lote CREÓ y nadie modificó después; si hay algo modificado o con registros
  nuevos encima, se detiene y lo lista.
"""

import datetime
import hashlib
import json
import logging
import os
import shutil
import subprocess
from collections import defaultdict
from decimal import Decimal

from django.conf import settings
from django.contrib.contenttypes.models import ContentType
from django.db import transaction
from django.db.models import ProtectedError
from django.utils import timezone

from apps.catalogos.models import CategoriaConcepto, CuentaBancaria
from apps.core import revision
from apps.core.models import Empresa, MarcaRevision, Usuario
from apps.costos.models import CostoProyecto, PagoProveedor
from apps.costos.services import guardar_costo, registrar_pago_proveedor
from apps.facturacion.models import DocumentoCobro, DocumentoCobroProyecto
from apps.facturacion.services import anular_documento, registrar_documento
from apps.proyectos.models import Proyecto
from apps.proyectos.services import agendar_rango, cambiar_estado, guardar_proyecto
from apps.recaudos.models import Recaudo
from apps.recaudos.services import registrar_recaudo
from apps.terceros.models import Cliente, Proveedor

from .extraccion import directorio_datos
from .models import Lote, RegistroStaging, VinculoCarga
from .transformacion import FASES, INFORMATIVOS
from .validacion import residuales_en_cero, verificar_carga
from .version import version_actual

log = logging.getLogger("zeo.migracion")
E = RegistroStaging.Estado
USUARIO_TECNICO = "migracion"
ORDEN = ["CLIENTE", "PROVEEDOR", "PROYECTO", "DOCUMENTO", "COSTO", "RECAUDO", "PAGO_PROVEEDOR"]
MODELOS = {
    "CLIENTE": Cliente,
    "PROVEEDOR": Proveedor,
    "PROYECTO": Proyecto,
    "DOCUMENTO": DocumentoCobro,
    "COSTO": CostoProyecto,
    "RECAUDO": Recaudo,
    "PAGO_PROVEEDOR": PagoProveedor,
}
PERMISO = "migracion.cargar_definitivo"
# D-39: tarifa de retención en la fuente con la que cuadró el pago, anotada en las notas del pago.
TARIFAS_FTE = {"RF_SERV_D": "servicios, proveedor declarante", "RF_SERV_ND": "servicios, proveedor no declarante"}


def nota_tarifa(datos: dict) -> str:
    codigo, pct = datos.get("tarifa_fte"), datos.get("pct_fte")
    if not codigo or pct is None:
        return ""
    porcentaje = f"{Decimal(pct) * 100:.2f}".rstrip("0").rstrip(".").replace(".", ",")
    return f"Retención en la fuente {porcentaje} % ({TARIFAS_FTE[codigo]})"


class ErrorCarga(Exception):
    """La carga no se puede hacer o falló. El mensaje se muestra tal cual."""


class _RevertirEnsayo(Exception):
    pass


def usuario_tecnico() -> Usuario:
    """Usuario `migracion`: autor de todo lo importado; no puede iniciar sesión."""
    usuario, creado = Usuario.objects.get_or_create(
        username=USUARIO_TECNICO, defaults={"is_active": False, "first_name": "Migración", "last_name": "(ETL)"}
    )
    if creado:
        usuario.set_unusable_password()
        usuario.save(update_fields=["password"])
    return usuario


def hash_datos(datos: dict) -> str:
    return hashlib.sha256(json.dumps(datos, sort_keys=True, default=str).encode()).hexdigest()


def fases(texto: str) -> set[int]:
    """'1-7' → {1..7}; '1,4,5' → {1, 4, 5}."""
    resultado: set[int] = set()
    for parte in texto.split(","):
        a, _, b = parte.strip().partition("-")
        resultado |= set(range(int(a), int(b or a) + 1))
    return resultado


def _d(valor) -> Decimal:
    return Decimal(str(valor)) if valor not in (None, "") else Decimal("0")


def _f(valor) -> datetime.date | None:
    return datetime.date.fromisoformat(valor) if valor else None


class Cargador:
    def __init__(self, lote: Lote, fases_a_cargar: set[int]):
        self.lote = lote
        self.fases = fases_a_cargar
        self.usuario = usuario_tecnico()
        self.empresas = {e.codigo: e for e in Empresa.objects.all()}
        self.categorias = {c.codigo: c for c in CategoriaConcepto.objects.all()}
        self.cuentas = {c.codigo: c for c in CuentaBancaria.objects.all()}
        self.conteos: dict = defaultdict(lambda: defaultdict(int))
        self.conflictos: list[str] = []
        self.cargados: list[tuple] = []
        self.marcas: dict = {}
        self.cache: dict[tuple[str, str], object] = {}

    def objeto(self, entidad: str, clave: str):
        """Objeto de la plataforma de una clave natural (creado en esta corrida o en un lote anterior)."""
        if (entidad, clave) not in self.cache:
            v = VinculoCarga.objects.filter(entidad=entidad, clave_natural=clave, revertido=False).first()
            if v is None:
                raise ErrorCarga(f"Falta {entidad} {clave}: cárguelo primero (fase {FASES[entidad]}).")
            self.cache[(entidad, clave)] = MODELOS[entidad].objects.get(pk=v.object_id)
        return self.cache[(entidad, clave)]

    def ejecutar(self):
        registros = list(self.lote.registros.filter(estado__in=[E.VALIDO, E.REVISAR], entidad__in=ORDEN).order_by("id"))
        registros = [r for r in registros if FASES[r.entidad] in self.fases]
        # Los documentos anulados van después del que los reemplaza (B-7).
        registros.sort(
            key=lambda r: (ORDEN.index(r.entidad), r.entidad == "DOCUMENTO" and r.datos.get("estado") == "ANULADO")
        )
        for reg in registros:
            self.cargar(reg)

    def cargar(self, reg: RegistroStaging):
        h = hash_datos(reg.datos)
        previo = VinculoCarga.objects.filter(
            entidad=reg.entidad, clave_natural=reg.clave_natural, revertido=False
        ).first()
        if previo:
            if previo.hash_datos == h:
                self.conteos[reg.entidad]["ya_existia"] += 1
            else:
                self.conteos[reg.entidad]["conflicto"] += 1
                self.conflictos.append(f"{reg.entidad} {reg.clave_natural}")
            return
        try:
            obj, accion = getattr(self, f"_{reg.entidad.lower()}")(reg)
        except Exception as error:
            raise ErrorCarga(f"{reg.entidad} {reg.clave_natural}: {error}") from error
        VinculoCarga.objects.create(
            lote=self.lote,
            entidad=reg.entidad,
            clave_natural=reg.clave_natural,
            content_type=ContentType.objects.get_for_model(obj),
            object_id=obj.pk,
            accion=accion,
            hash_datos=h,
            creado_por=self.usuario,
            actualizado_por=self.usuario,
        )
        self.cache[(reg.entidad, reg.clave_natural)] = obj
        self.conteos[reg.entidad]["creado" if accion == VinculoCarga.Accion.CREADO else "ya_existia"] += 1
        if accion == VinculoCarga.Accion.CREADO:
            self.cargados.append((reg, obj))
            if reg.estado == E.REVISAR:
                motivos = [m for m in reg.motivos if m not in INFORMATIVOS]
                for m in motivos:
                    revision.marcar(
                        obj, m, usuario=self.usuario, origen=f"lote {self.lote.pk}|{reg.clave_natural}"[:120]
                    )
                self.marcas[obj] = motivos

    # --- un cargador por entidad (usa los servicios de cada app) ------------------------------------------------

    def _tercero(self, reg, modelo):
        if reg.datos.get("destino_id"):
            return modelo.objects.get(pk=reg.datos["destino_id"]), VinculoCarga.Accion.YA_EXISTIA
        obj = modelo(
            nombre=reg.datos["nombre"],
            origen_importacion=reg.clave_natural[:120],
            notas="Importado de los Excel de control (ETL).",
            creado_por=self.usuario,
            actualizado_por=self.usuario,
        )
        obj.full_clean()
        obj.save()
        return obj, VinculoCarga.Accion.CREADO

    def _cliente(self, reg):
        return self._tercero(reg, Cliente)

    def _proveedor(self, reg):
        return self._tercero(reg, Proveedor)

    def _proyecto(self, reg):
        d = reg.datos
        desglose = [{"categoria": self.categorias[c], "valor": _d(v)} for c, v in (d.get("desglose") or {}).items()]
        proyecto = guardar_proyecto(
            datos={
                "cliente": self.objeto("CLIENTE", d["cliente"]),
                "referencia": d.get("referencia", "")[:150],
                "descripcion": d.get("descripcion", "")[:250],
                "fecha_inicio": _f(d.get("fecha_inicio")),
                "fecha_fin": _f(d.get("fecha_fin")),
                "anio": d["anio"],
                "mes": d["mes"],
                "notas": d.get("notas", ""),
                "valor_neto": _d(d.get("valor_neto")),
                "dias_texto_origen": d.get("dias_texto_origen", "")[:60],
                "origen_importacion": d.get("origen", reg.clave_natural)[:120],
            },
            desglose=desglose or None,
            usuario=self.usuario,
            empresa=self.empresas[d["empresa"]],
        )
        inicio = _f(d.get("fecha_inicio"))
        for dia in d.get("dias") or []:
            fecha = inicio.replace(day=dia)
            agendar_rango(proyecto, fecha, fecha, usuario=self.usuario, descripcion="Importado del Excel")
        if d.get("estado") == "REALIZADO":
            proyecto = cambiar_estado(proyecto, "realizar", self.usuario)
        return proyecto, VinculoCarga.Accion.CREADO

    def _documento(self, reg):
        d = reg.datos
        reparto = [(self.objeto("PROYECTO", clave), _d(v)) for clave, v in d["reparto"]]
        principal = self.objeto("PROYECTO", d["proyecto"]) if d.get("proyecto") else reparto[0][0]
        documento = registrar_documento(
            proyecto=principal,
            numero=d["numero"],
            fecha_emision=_f(d["fecha_emision"]),
            usuario=self.usuario,
            reparto=reparto if len(reparto) > 1 else None,
            subtotal=reparto[0][1] if len(reparto) == 1 else None,
            notas=d.get("notas", ""),
            confirmar_numero_repetido=bool(d.get("confirmar_numero_repetido")),
            origen_importacion=reg.clave_natural[:120],
        )
        if d.get("estado") == "ANULADO":
            reemplazo = self.objeto("DOCUMENTO", d["reemplazado_por"]) if d.get("reemplazado_por") else None
            documento = anular_documento(documento, self.usuario, tiene_pagos=False, reemplazado_por=reemplazo)
        return documento, VinculoCarga.Accion.CREADO

    def _costo(self, reg):
        d = reg.datos
        costo = guardar_costo(
            datos={
                "proyecto": self.objeto("PROYECTO", d["proyecto"]) if d.get("proyecto") else None,
                "proveedor": self.objeto("PROVEEDOR", d["proveedor"]),
                "categoria": self.categorias[d["categoria"]],
                "descripcion": d.get("descripcion", ""),
                "valor": _d(d["valor"]),
                "fecha": _f(d["fecha"]),
                "numero_documento": d.get("numero_documento", ""),
                "notas": d.get("notas", ""),
                "origen_importacion": reg.clave_natural[:120],
                "empresa": self.empresas[d["empresa"]],
            },
            usuario=self.usuario,
            permitir_sin_proyecto=True,
        )
        return costo, VinculoCarga.Accion.CREADO

    def _recaudo(self, reg):
        d = reg.datos
        aplicaciones = []
        for a in d["aplicaciones"]:
            destino = (
                {"documento": self.objeto("DOCUMENTO", a["documento"])}
                if a.get("documento")
                else {"proyecto": self.objeto("PROYECTO", a["proyecto"])}
            )
            aplicaciones.append(
                {
                    **destino,
                    "valor_aplicado": _d(a.get("valor_aplicado")),
                    "retencion_fuente": _d(a.get("retencion_fuente")),
                    "retencion_ica": _d(a.get("retencion_ica")),
                }
            )
        recaudo = registrar_recaudo(
            cliente=self.objeto("CLIENTE", d["cliente"]),
            fecha=_f(d["fecha"]),
            aplicaciones=aplicaciones,
            usuario=self.usuario,
            cuenta=self.cuentas.get(d.get("cuenta")),
            medio=d.get("medio") or Recaudo.Medio.BANCO,
            notas=d.get("notas", ""),
            origen_importacion=reg.clave_natural[:120],
            exigir_cuenta=False,
        )
        return recaudo, VinculoCarga.Accion.CREADO

    def _pago_proveedor(self, reg):
        d = reg.datos
        pago = registrar_pago_proveedor(
            proveedor=self.objeto("PROVEEDOR", d["proveedor"]),
            fecha=_f(d["fecha"]),
            aplicaciones=[
                {
                    "costo": self.objeto("COSTO", a["costo"]),
                    "valor": _d(a["valor"]),
                    "retencion_fuente": _d(a["retencion_fuente"]),
                    "retencion_ica": _d(a["retencion_ica"]),
                }
                for a in d["aplicaciones"]
            ],
            usuario=self.usuario,
            cuenta=self.cuentas.get(d.get("cuenta")),
            notas=" · ".join(
                x
                for x in (
                    d.get("concepto"),
                    d.get("notas"),
                    nota_tarifa(d),
                )
                if x
            ),
            origen_importacion=reg.clave_natural[:120],
        )
        return pago, VinculoCarga.Accion.CREADO

    def resultado(self) -> dict:
        verificacion = verificar_carga(self.cargados, self.marcas)
        conteos = {e: dict(v) for e, v in self.conteos.items()}
        # Ecuación de conteo (DATA_VALIDATION.md §3): válidos + revisar = creados + ya existían + conflictos.
        esperados = defaultdict(int)
        for reg in self.lote.registros.filter(estado__in=[E.VALIDO, E.REVISAR], entidad__in=ORDEN):
            if FASES[reg.entidad] in self.fases:
                esperados[reg.entidad] += 1
        fallas = list(verificacion["fallas"])
        for entidad, n in esperados.items():
            hechos = sum(conteos.get(entidad, {}).values())
            if hechos != n:
                fallas.append(f"Conteo {entidad}: {n} por cargar, {hechos} procesados")
        fallas += [f"Control {c} con residual" for c in residuales_en_cero(self.lote.controles)]
        return {
            "fases": sorted(self.fases),
            "conteos": conteos,
            "conflictos": self.conflictos,
            "cuadres": verificacion["cuadres"],
            "fallas": fallas,
        }


def _registrar_resultado(lote: Lote, modo: str, resultado: dict):
    resultado = {**resultado, "modo": modo, "fecha": timezone.now().isoformat()}
    lote.resultado_carga = resultado
    lote.save(update_fields=["resultado_carga", "ensayo_ok", "estado", "error", "cargado_en", "actualizado_en"])


def ensayar(lote: Lote, fases_a_cargar: set[int]) -> dict:
    """Carga dentro de una transacción, verifica y revierte. Deja el resultado en el lote."""
    resultado: dict = {}
    try:
        with transaction.atomic():
            cargador = Cargador(lote, fases_a_cargar)
            cargador.ejecutar()
            resultado = cargador.resultado()
            raise _RevertirEnsayo
    except _RevertirEnsayo:
        pass
    except ErrorCarga as error:
        resultado = {"fases": sorted(fases_a_cargar), "fallas": [str(error)], "rechazado": str(error)}
    lote.refresh_from_db()
    lote.ensayo_ok = not resultado["fallas"]
    lote.aprobado_por, lote.aprobado_en = None, None  # un ensayo nuevo necesita una aprobación nueva
    lote.estado = Lote.Estado.VALIDADO if lote.ensayo_ok else Lote.Estado.TRANSFORMADO
    lote.save(update_fields=["aprobado_por", "aprobado_en"])
    _registrar_resultado(lote, "ENSAYO", resultado)
    return resultado


def aprobar_ensayo(lote: Lote, usuario) -> Lote:
    """Compuerta 1: Andrés revisó el reporte del ensayo y lo aprueba."""
    if not usuario.has_perm(PERMISO):
        raise ErrorCarga("Solo un administrador con permiso de carga definitiva aprueba el ensayo.")
    if not lote.ensayo_ok:
        raise ErrorCarga("El lote no tiene un ensayo correcto: corra el ensayo y revise el reporte.")
    lote.aprobado_por, lote.aprobado_en = usuario, timezone.now()
    lote.save(update_fields=["aprobado_por", "aprobado_en", "actualizado_en"])
    return lote


def compuertas(lote: Lote, fases_a_cargar: set[int], usuario) -> list[str]:
    """Lo que impide cargar en definitivo (DATA_VALIDATION.md §5). Lista vacía = se puede."""
    problemas = []
    if usuario is None or not usuario.has_perm(PERMISO):
        problemas.append("El usuario no tiene permiso de carga definitiva (solo Administrador).")
    if lote.estado in (Lote.Estado.CARGADO, Lote.Estado.REVERTIDO, Lote.Estado.FALLIDO):
        problemas.append(f"El lote está {lote.get_estado_display().lower()}.")
    if not lote.ensayo_ok:
        problemas.append("No hay un ensayo correcto de este lote (compuerta 1).")
    elif sorted(fases_a_cargar) != lote.resultado_carga.get("fases"):
        problemas.append("El ensayo se hizo con otras fases: ensaye las mismas que va a cargar.")
    if lote.ensayo_ok and lote.aprobado_por_id is None:
        problemas.append("El ensayo no está aprobado (etl_aprobar).")
    if version_actual() != lote.version_reglas:
        problemas.append(
            "Las reglas, decisiones u homologaciones cambiaron después de transformar: transforme y ensaye de nuevo."
        )
    c16 = (lote.controles or {}).get("C-16", {})
    if 7 in fases_a_cargar and c16.get("pendiente"):
        meses = ", ".join(c16.get("sin_declaracion", []))
        problemas.append(
            f"C-16: faltan las retenciones declaradas en el formulario 350 de {meses} (etl_declaracion, D-39)."
        )
    return problemas


def respaldar(lote: Lote) -> str:
    """Compuerta 6: pg_dump antes de cargar. La clave se pasa al proceso por el entorno, nunca a disco."""
    base = settings.DATABASES["default"]
    pg_dump = getattr(settings, "ETL_PG_DUMP", "") or shutil.which("pg_dump")
    if not pg_dump:
        raise ErrorCarga("No se encontró pg_dump: configure ETL_PG_DUMP en .env para poder respaldar.")
    destino = directorio_datos() / "respaldos" / f"antes_lote_{lote.pk}_{timezone.now():%Y%m%d_%H%M%S}.dump"
    destino.parent.mkdir(parents=True, exist_ok=True)
    entorno = {**os.environ, "PGPASSWORD": str(base.get("PASSWORD") or "")}
    comando = [
        pg_dump,
        "-Fc",
        "-h",
        str(base.get("HOST") or "localhost"),
        "-p",
        str(base.get("PORT") or "5432"),
        "-U",
        str(base.get("USER")),
        "-f",
        str(destino),
        str(base["NAME"]),
    ]
    proceso = subprocess.run(comando, env=entorno, capture_output=True, text=True, check=False)
    if proceso.returncode != 0:
        raise ErrorCarga(f"El respaldo falló: {proceso.stderr.strip()[:300]}")
    return str(destino)


def cargar_definitivo(lote: Lote, fases_a_cargar: set[int], usuario) -> dict:
    problemas = compuertas(lote, fases_a_cargar, usuario)
    if problemas:
        raise ErrorCarga("No se puede cargar en definitivo:\n- " + "\n- ".join(problemas))
    respaldo = respaldar(lote)
    try:
        with transaction.atomic():
            cargador = Cargador(lote, fases_a_cargar)
            cargador.ejecutar()
            resultado = cargador.resultado()
            if resultado["fallas"]:
                raise ErrorCarga("Fallaron comprobaciones: " + "; ".join(resultado["fallas"][:5]))
    except ErrorCarga as error:
        lote.refresh_from_db()
        lote.error = str(error)
        _registrar_resultado(
            lote, "DEFINITIVO", {"fases": sorted(fases_a_cargar), "fallas": [str(error)], "respaldo": respaldo}
        )
        raise
    lote.refresh_from_db()
    lote.estado, lote.cargado_en, lote.error = Lote.Estado.CARGADO, timezone.now(), ""
    _registrar_resultado(lote, "DEFINITIVO", {**resultado, "respaldo": respaldo, "usuario": usuario.username})
    log.info("Lote %s cargado en definitivo", lote.pk)
    return lote.resultado_carga


# --- Reversión -----------------------------------------------------------------------------------------------------


def revertir(lote: Lote, usuario) -> dict:
    """Borra lo que el lote creó, en orden inverso, solo si nada fue modificado en la plataforma después."""
    if usuario is None or not usuario.has_perm(PERMISO):
        raise ErrorCarga("Solo un administrador con permiso de carga definitiva puede revertir.")
    if lote.estado != Lote.Estado.CARGADO:
        raise ErrorCarga("Solo se revierte un lote cargado en definitivo.")
    tecnico = usuario_tecnico()
    vinculos = list(lote.vinculos.filter(revertido=False).order_by("-id"))
    creados = [v for v in vinculos if v.accion == VinculoCarga.Accion.CREADO]
    modificados, objetos = [], []
    for v in creados:
        obj = v.content_type.get_object_for_this_type(pk=v.object_id) if _existe(v) else None
        if obj is None:
            modificados.append(f"{v.entidad} {v.clave_natural}: ya no existe")
            continue
        if obj.actualizado_por_id != tecnico.pk:
            modificados.append(f"{v.entidad} {v.clave_natural}: lo modificó otra persona después de cargarlo")
        if MarcaRevision.objects.filter(content_type=v.content_type, object_id=v.object_id, resuelta=True).exists():
            modificados.append(f"{v.entidad} {v.clave_natural}: tiene revisiones ya resueltas")
        objetos.append((v, obj))
    if modificados:
        raise ErrorCarga("No se puede revertir:\n- " + "\n- ".join(modificados[:50]))
    try:
        with transaction.atomic():
            for v, obj in sorted(objetos, key=lambda par: (-ORDEN.index(par[0].entidad), -par[0].pk)):
                MarcaRevision.objects.filter(content_type=v.content_type, object_id=v.object_id).delete()
                if isinstance(obj, DocumentoCobro):
                    DocumentoCobroProyecto.objects.filter(documento=obj).delete()
                obj.delete()
            VinculoCarga.objects.filter(pk__in=[v.pk for v in vinculos]).update(revertido=True)
            lote.estado, lote.revertido_en = Lote.Estado.REVERTIDO, timezone.now()
            lote.actualizado_por = usuario
            lote.save(update_fields=["estado", "revertido_en", "actualizado_por", "actualizado_en"])
    except ProtectedError as error:
        nombres = sorted({f"{o._meta.verbose_name} {o.pk}" for o in error.protected_objects})[:20]
        raise ErrorCarga(
            "No se puede revertir: hay registros nuevos que dependen de lo importado: " + ", ".join(nombres)
        ) from error
    log.info("Lote %s revertido: %s objetos borrados", lote.pk, len(objetos))
    return {"borrados": len(objetos), "ya_existian": len(vinculos) - len(creados)}


def _existe(v: VinculoCarga) -> bool:
    return v.content_type.model_class().objects.filter(pk=v.object_id).exists()
