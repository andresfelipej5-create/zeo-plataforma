"""Tablas del ETL de los Excel (docs/etl/ETL_ARCHITECTURE.md §3).

Tres capas en la misma base:
- cruda: `ArchivoFuente` y `FilaCruda` (copia fiel de cada fila, de solo agregar);
- staging: `Lote`, `RegistroStaging`, `Homologacion`, `Decision` (lo propuesto y lo decidido por personas);
- operativa: las tablas de negocio, enlazadas con `VinculoCarga` (qué objeto creó cada registro, para la
  idempotencia y la reversión). Las marcas "por revisar" van en `core.MarcaRevision`.

Ninguna otra app importa de esta (CLAUDE.md §3): `migracion` depende de todas.
"""

from django.conf import settings
from django.contrib.contenttypes.models import ContentType
from django.db import models

from apps.core.models import ModeloBase


class ArchivoFuente(ModeloBase):
    """Un Excel tal como llegó. Único por su sha256: un archivo actualizado (otro hash) es otro registro."""

    codigo = models.CharField(max_length=20, help_text="Código corto del tipo de libro: CG_ZEO, CG_JB.")
    nombre_original = models.CharField(max_length=255)
    sha256 = models.CharField(max_length=64, unique=True)
    tamano = models.PositiveBigIntegerField()
    modificado_en = models.DateTimeField(null=True, blank=True, help_text="Fecha de modificación del archivo.")
    ruta_copia = models.CharField(max_length=500, help_text="Copia exacta en data/originales/ (fuera de Git).")
    hojas = models.JSONField(default=list)

    class Meta:
        ordering = ["codigo", "-creado_en"]
        verbose_name = "archivo fuente"
        verbose_name_plural = "archivos fuente"

    def __str__(self):
        return f"{self.codigo} {self.sha256[:10]}"


class FilaCruda(models.Model):
    """Una fila con datos de una hoja. `celdas`: {"D": {"v": "2271047.69", "t": "n", "f": "=SUM(D3:D9)"}}.

    Los números se guardan como texto (sin redondear), las fechas en ISO y los errores (#REF!) tal cual. Las filas
    completamente vacías no se guardan.
    """

    archivo = models.ForeignKey(ArchivoFuente, on_delete=models.PROTECT, related_name="filas")
    hoja = models.CharField(max_length=100)
    fila = models.PositiveIntegerField()
    celdas = models.JSONField()
    hash_contenido = models.CharField(max_length=64)

    class Meta:
        ordering = ["archivo", "hoja", "fila"]
        verbose_name = "fila cruda"
        verbose_name_plural = "filas crudas"
        constraints = [models.UniqueConstraint(fields=["archivo", "hoja", "fila"], name="fila_cruda_unica")]

    def __str__(self):
        return f"{self.archivo.codigo}|{self.hoja}|{self.fila}"

    @property
    def origen(self) -> str:
        return f"{self.archivo.codigo}|{self.hoja}|{self.fila}"


class Lote(ModeloBase):
    """Una corrida del ETL: un staging completo generado desde la capa cruda + reglas + decisiones."""

    class Estado(models.TextChoices):
        TRANSFORMADO = "TRANSFORMADO", "Transformado (staging listo)"
        VALIDADO = "VALIDADO", "Ensayo correcto"
        CARGADO = "CARGADO", "Cargado en definitivo"
        FALLIDO = "FALLIDO", "Fallido"
        REVERTIDO = "REVERTIDO", "Revertido"

    estado = models.CharField(max_length=12, choices=Estado.choices, default=Estado.TRANSFORMADO)
    archivos = models.ManyToManyField(ArchivoFuente, related_name="lotes")
    fecha_corte = models.DateField(help_text="Antes de esta fecha un trabajo se importa como realizado (R-E1).")
    anio = models.PositiveSmallIntegerField(default=2026, help_text="Año de los libros (D-17).")
    version_reglas = models.CharField(max_length=64, help_text="Hash del código de reglas + decisiones vigentes.")
    conteos = models.JSONField(default=dict)
    controles = models.JSONField(default=dict)
    resultado_carga = models.JSONField(default=dict, help_text="Último ensayo o carga: conteos, controles, errores.")
    ensayo_ok = models.BooleanField(default=False, help_text="El último ensayo pasó las compuertas 2 a 4.")
    aprobado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    aprobado_en = models.DateTimeField(null=True, blank=True)
    cargado_en = models.DateTimeField(null=True, blank=True)
    revertido_en = models.DateTimeField(null=True, blank=True)
    ruta_reporte = models.CharField(max_length=500, blank=True)
    error = models.TextField(blank=True)

    class Meta:
        ordering = ["-id"]
        permissions = [("cargar_definitivo", "Puede cargar en definitivo y revertir lotes del ETL")]

    def __str__(self):
        return f"Lote {self.pk} ({self.get_estado_display()})"


class RegistroStaging(models.Model):
    """Un registro de negocio PROPUESTO (un trabajo, un documento, un pago...), todavía fuera de la plataforma."""

    class Estado(models.TextChoices):
        VALIDO = "VALIDO", "Válido"
        REVISAR = "REVISAR", "Se carga marcado por revisar"
        BLOQUEADO = "BLOQUEADO", "No se puede cargar"
        EXCLUIDO = "EXCLUIDO", "Excluido (total, copia, control)"
        SIN_DESTINO = "SIN_DESTINO", "Sin destino todavía en la plataforma"

    lote = models.ForeignKey(Lote, on_delete=models.CASCADE, related_name="registros")
    entidad = models.CharField(max_length=20)
    clave_natural = models.CharField(max_length=200)
    estado = models.CharField(max_length=12, choices=Estado.choices)
    datos = models.JSONField(default=dict)
    originales = models.JSONField(default=dict)
    motivos = models.JSONField(default=list)
    dependencias = models.JSONField(default=list, help_text="[[entidad, clave_natural], ...]")
    filas_origen = models.ManyToManyField(FilaCruda, related_name="registros")

    class Meta:
        ordering = ["lote", "entidad", "id"]
        verbose_name = "registro de staging"
        verbose_name_plural = "registros de staging"
        constraints = [models.UniqueConstraint(fields=["lote", "entidad", "clave_natural"], name="staging_clave_unica")]
        indexes = [models.Index(fields=["lote", "entidad", "estado"])]

    def __str__(self):
        return f"{self.entidad} {self.clave_natural} ({self.estado})"


class Homologacion(ModeloBase):
    """Texto de un cliente o proveedor tal como aparece en el Excel → tercero de la plataforma.

    Las reglas solo PROPONEN; solo lo APROBADO por una persona se carga (R-T1). Los nombres reales viven aquí (en la
    base), nunca en el código ni en las pruebas.
    """

    class Tipo(models.TextChoices):
        CLIENTE = "CLIENTE", "Cliente"
        PROVEEDOR = "PROVEEDOR", "Proveedor"

    class Estado(models.TextChoices):
        PROPUESTA = "PROPUESTA", "Propuesta"
        APROBADA = "APROBADA", "Aprobada"
        RECHAZADA = "RECHAZADA", "Rechazada"

    # Destino especial de un proveedor: "equipo propio" no es un tercero (A-10); sus costos quedan sin destino.
    EQUIPO_PROPIO = "(EQUIPO PROPIO)"

    tipo = models.CharField(max_length=10, choices=Tipo.choices)
    texto_normalizado = models.CharField(max_length=250)
    texto_ejemplo = models.CharField(max_length=250, help_text="Una forma en que aparece escrito.")
    destino_nombre = models.CharField(max_length=150, help_text="Nombre del tercero en la plataforma.")
    referencia = models.CharField(max_length=150, blank=True, help_text="Clientes: marca o proyecto (R-T2).")
    destino_id = models.PositiveBigIntegerField(null=True, blank=True, help_text="Tercero que ya existía (R-T5).")
    estado = models.CharField(max_length=10, choices=Estado.choices, default=Estado.PROPUESTA)
    regla = models.CharField(max_length=60, help_text="Cómo se propuso.")
    apariciones = models.PositiveIntegerField(default=0)
    aprobado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    aprobado_en = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["tipo", "destino_nombre", "texto_normalizado"]
        verbose_name = "homologación"
        verbose_name_plural = "homologaciones"
        constraints = [
            models.UniqueConstraint(fields=["tipo", "texto_normalizado"], name="homologacion_texto_unico"),
            models.CheckConstraint(
                condition=~models.Q(estado="APROBADA") | models.Q(aprobado_en__isnull=False),
                name="homologacion_aprobada_con_fecha",
            ),
        ]

    def __str__(self):
        return f"{self.tipo}: {self.texto_normalizado} → {self.destino_nombre} ({self.estado})"


class Decision(ModeloBase):
    """Decisión de una persona sobre un registro (clave natural) y un campo. Gana sobre las reglas (precedencia 1).

    Campos especiales: `excluir` (True), `motivos_resueltos` (lista de motivos que la persona ya revisó),
    `sin_destino` (True), `subtotal_dian` / `iva_dian` / `total_dian` (valores de la factura electrónica, D-38) y
    `diferencia_explicada` (clave `C-16|AAAA-MM`: diferencia con el formulario 350 explicada por una persona).
    Cualquier otro campo reemplaza el dato propuesto (p. ej. `fecha_emision`, `proyecto`).
    Nunca se borran: una decisión nueva deja la anterior con `vigente = False`.
    """

    clave_natural = models.CharField(max_length=200)
    campo = models.CharField(max_length=60)
    valor = models.JSONField()
    justificacion = models.TextField(help_text="Por qué; cite la pregunta P-xx o la decisión D-xx.")
    vigente = models.BooleanField(default=True)

    class Meta:
        ordering = ["clave_natural", "campo", "-id"]
        verbose_name = "decisión"
        verbose_name_plural = "decisiones"
        constraints = [
            models.UniqueConstraint(
                fields=["clave_natural", "campo"], condition=models.Q(vigente=True), name="decision_vigente_unica"
            )
        ]

    def __str__(self):
        return f"{self.clave_natural} · {self.campo} = {self.valor}"


class DeclaracionRetencion(ModeloBase):
    """Retención en la fuente declarada en el formulario 350 de un mes (D-39, control C-16).

    La registra Andrés con lo que entregue la contadora (P-82); no sale de los Excel. Las retenciones a proveedores
    que carga la migración deben cuadrar mes a mes con lo declarado, o la diferencia debe quedar explicada.
    """

    class Concepto(models.TextChoices):
        SERVICIOS = "SERVICIOS", "Servicios"
        HONORARIOS = "HONORARIOS", "Honorarios"
        OTROS = "OTROS", "Otros conceptos"

    empresa = models.ForeignKey("core.Empresa", on_delete=models.PROTECT, related_name="+")
    periodo = models.DateField(help_text="Primer día del mes declarado.")
    concepto = models.CharField(max_length=12, choices=Concepto.choices, default=Concepto.SERVICIOS)
    valor = models.DecimalField(max_digits=14, decimal_places=2)
    fuente = models.CharField(max_length=200, help_text="De dónde sale: formulario 350 (número), certificado, correo.")

    class Meta:
        ordering = ["empresa", "periodo", "concepto"]
        verbose_name = "retención declarada (formulario 350)"
        verbose_name_plural = "retenciones declaradas (formulario 350)"
        constraints = [
            models.UniqueConstraint(fields=["empresa", "periodo", "concepto"], name="declaracion_retencion_unica"),
            models.CheckConstraint(condition=models.Q(valor__gte=0), name="declaracion_retencion_no_negativa"),
            models.CheckConstraint(condition=models.Q(periodo__day=1), name="declaracion_retencion_primer_dia"),
        ]

    def __str__(self):
        return f"{self.empresa_id} {self.periodo:%Y-%m} {self.concepto}: {self.valor}"


class VinculoCarga(ModeloBase):
    """Qué objeto de la plataforma corresponde a cada registro (clave natural). Llave de la idempotencia (R-U5) y
    de la reversión: un objeto CREADO por un lote se puede borrar al revertir; uno que YA_EXISTIA, nunca."""

    class Accion(models.TextChoices):
        CREADO = "CREADO", "Creado"
        YA_EXISTIA = "YA_EXISTIA", "Ya existía"

    lote = models.ForeignKey(Lote, on_delete=models.PROTECT, related_name="vinculos")
    entidad = models.CharField(max_length=20)
    clave_natural = models.CharField(max_length=200)
    content_type = models.ForeignKey(ContentType, on_delete=models.PROTECT, related_name="+")
    object_id = models.PositiveBigIntegerField()
    accion = models.CharField(max_length=10, choices=Accion.choices)
    hash_datos = models.CharField(max_length=64)
    revertido = models.BooleanField(default=False)

    class Meta:
        ordering = ["lote", "id"]
        verbose_name = "vínculo de carga"
        verbose_name_plural = "vínculos de carga"
        constraints = [
            models.UniqueConstraint(
                fields=["entidad", "clave_natural"], condition=models.Q(revertido=False), name="vinculo_activo_unico"
            )
        ]
        indexes = [models.Index(fields=["content_type", "object_id"])]

    def __str__(self):
        return f"{self.entidad} {self.clave_natural} → {self.object_id} ({self.accion})"
