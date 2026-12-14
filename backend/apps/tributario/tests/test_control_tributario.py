"""T-67: control tributario. Casos 1 a 10 pedidos (aritmética y funcionamiento) y reglas del motor.

Datos inventados (CLAUDE.md §6). Las cifras tributarias definitivas se validan además contra la norma con el contador:
estas pruebas comprueban que la plataforma suma, reparte y separa bien lo que está registrado.
"""

import datetime
from decimal import Decimal

import pytest
from django.core.exceptions import ValidationError

from apps.catalogos.models import CuentaBancaria
from apps.core.models import Empresa
from apps.costos import services as costos
from apps.costos.tests.factories import CostoFactory
from apps.egresos.models import CategoriaEgreso, FacturaEgreso
from apps.egresos.tests.factories import EgresoFactory
from apps.facturacion.tests.factories import documento
from apps.recaudos import services as recaudos
from apps.terceros.tests.factories import ProveedorFactory
from apps.tributario import analisis, calculos, obligaciones, reglas, services
from apps.tributario.models import (
    AsignacionIvaRecaudo,
    MovimientoReserva,
    ObligacionTributaria,
    PerfilTributario,
    ReglaTributaria,
    RevisionIvaCompra,
)
from apps.tributario.perfil import obligaciones_aplicables
from apps.tributario.periodos import Periodo, periodo_de, rango_anterior

pytestmark = pytest.mark.django_db
D = Decimal
FEB = datetime.date(2026, 2, 10)
ENE_FEB = Periodo(datetime.date(2026, 1, 1), datetime.date(2026, 2, 28), "BIMESTRAL")


@pytest.fixture
def zeo():
    return Empresa.objects.get(codigo="ZEO")


@pytest.fixture
def jb():
    return Empresa.objects.get(codigo="JB")


def cobrar(doc, valor, fecha=FEB, fte="0", ica="0", otras="0"):
    return recaudos.registrar_recaudo(
        cliente=doc.proyecto.cliente,
        fecha=fecha,
        cuenta=CuentaBancaria.objects.get(codigo="BC"),
        aplicaciones=[
            {"documento": doc, "valor_aplicado": D(valor), "retencion_fuente": D(fte), "retencion_ica": D(ica),
             "otras_deducciones": D(otras)}
        ],
        usuario=None,
    )  # fmt: skip


def compra(empresa, iva, fecha=FEB, cufe="cufe-prueba", subtotal=None):
    proveedor = ProveedorFactory()
    subtotal = D(subtotal) if subtotal is not None else D(iva) / D("0.19")
    return FacturaEgreso.objects.create(
        empresa=empresa,
        proveedor=proveedor,
        categoria=CategoriaEgreso.objects.get(codigo="COMPRAS"),
        numero=f"FC-{proveedor.pk}",
        cufe=f"{cufe}-{proveedor.pk}" if cufe else "",
        fecha_emision=fecha,
        fecha_vencimiento=fecha,
        subtotal=subtotal.quantize(D("0.01")),
        iva=D(iva),
        total=(subtotal + D(iva)).quantize(D("0.01")),
        concepto="Compra de prueba",
    )


# --- Caso 1: factura con IVA del 19 % -------------------------------------------------------------------------------


def test_caso1_factura_con_iva_19(zeo):
    doc = documento(subtotal="1000000", fecha=FEB)
    assert (doc.subtotal, doc.valor_iva, doc.total) == (D("1000000.00"), D("190000.00"), D("1190000.00"))
    gen = calculos.iva_generado(zeo, *ENE_FEB_RANGO())
    assert gen["iva"] == D("190000.00")
    assert gen["base_gravada"] == D("1000000.00")
    fila = gen["documentos"][0]
    assert (fila["numero"], fila["tarifa"]) == (doc.numero, D("0.1900"))  # trazabilidad: el documento de origen


def ENE_FEB_RANGO():
    return ENE_FEB.inicio, ENE_FEB.fin


# --- Caso 2: pago parcial -------------------------------------------------------------------------------------------


def test_caso2_pago_parcial_reparte_el_iva_en_proporcion(zeo):
    doc = documento(subtotal="1000000", fecha=FEB)
    cobrar(doc, "595000")
    rec = calculos.iva_recaudado(zeo, *ENE_FEB_RANGO())
    assert rec["iva"] == D("95000.00")  # 595.000 × 190.000 / 1.190.000
    assert rec["pagos"][0]["recibido"] == D("595000.00")
    pend = calculos.iva_por_recaudar(zeo)
    assert pend["iva_pendiente"] == D("95000.00")
    assert pend["documentos"][0]["saldo"] == D("595000.00")


def test_caso2_el_ultimo_pago_lleva_el_resto_exacto(zeo):
    doc = documento(subtotal="1000000", fecha=FEB)
    cobrar(doc, "333333")
    cobrar(doc, "856667", fecha=datetime.date(2026, 2, 20))
    rec = calculos.iva_recaudado(zeo, *ENE_FEB_RANGO())
    assert rec["iva"] == D("190000.00")  # sin centavos sueltos
    assert calculos.iva_por_recaudar(zeo)["iva_pendiente"] == D("0")


@pytest.mark.parametrize(
    ("modo", "primero", "segundo"),
    [
        (AsignacionIvaRecaudo.Modo.IVA_PRIMERO, D("190000.00"), D("0.00")),
        (AsignacionIvaRecaudo.Modo.IVA_AL_FINAL, D("0.00"), D("190000.00")),
    ],
)
def test_caso2_reparto_elegido_d28(zeo, modo, primero, segundo):
    doc = documento(subtotal="1000000", fecha=FEB)
    r1 = cobrar(doc, "595000")
    services.elegir_reparto_iva(r1.aplicaciones.get(), modo, None)
    cobrar(doc, "595000", fecha=datetime.date(2026, 2, 25))
    pagos = calculos.iva_recaudado(zeo, *ENE_FEB_RANGO())["pagos"]
    assert [p["iva"] for p in pagos] == [primero, segundo]


# --- Caso 3: IVA descontable ---------------------------------------------------------------------------------------


def test_caso3_iva_estimado_resta_solo_lo_descontable_validado(zeo):
    documento(subtotal="26315789.47", fecha=FEB)  # IVA 19 % = 5.000.000
    validada = compra(zeo, "1500000")
    services.revisar_iva_compra(validada, estado=RevisionIvaCompra.Estado.VALIDADO, usuario=None)
    compra(zeo, "300000")  # electrónica sin revisar: potencial, no resta todavía
    cuenta = obligaciones.cuenta_iva(zeo, ENE_FEB)
    assert cuenta["generado"] == D("5000000.00")
    assert cuenta["descontable_validado"] == D("1500000")
    assert cuenta["estimado"] == D("3500000.00")
    assert cuenta["descontable_por_revisar"] == D("300000")
    assert cuenta["por_validar"] is True  # hay compras sin validar: el resultado lo dice
    assert [c["signo"] for c in cuenta["componentes"]] == ["+", "-", "-", "+"]  # explica cómo se obtuvo


def test_caso3_clasificacion_de_compras(zeo):
    sin_factura_electronica = compra(zeo, "19000", cufe="")
    con_cufe = compra(zeo, "38000")
    rechazada = compra(zeo, "57000")
    services.revisar_iva_compra(rechazada, estado="NO_DESCONTABLE", motivo="Gasto personal", usuario=None)
    estados = {f["id"]: f["estado"] for f in calculos.iva_descontable(zeo, *ENE_FEB_RANGO())["facturas"]}
    assert estados == {
        sin_factura_electronica.pk: "PENDIENTE",
        con_cufe.pk: "POTENCIAL",
        rechazada.pk: "NO_DESCONTABLE",
    }
    with pytest.raises(ValidationError):  # rechazar exige el motivo
        services.revisar_iva_compra(con_cufe, estado="RECHAZADO", usuario=None)


def test_caso3_el_descuento_se_puede_tomar_en_un_periodo_siguiente(zeo):
    f = compra(zeo, "19000")
    services.revisar_iva_compra(f, estado="VALIDADO", periodo_descuento=datetime.date(2026, 3, 15), usuario=None)
    assert calculos.iva_descontable(zeo, *ENE_FEB_RANGO())["procedente"] == 0
    mar_abr = calculos.iva_descontable(zeo, datetime.date(2026, 3, 1), datetime.date(2026, 4, 30))
    assert mar_abr["procedente"] == D("19000")
    with pytest.raises(ValidationError):
        services.revisar_iva_compra(f, estado="VALIDADO", periodo_descuento=datetime.date(2026, 1, 1), usuario=None)


# --- Caso 4: retenciones que le practican -------------------------------------------------------------------------


def test_caso4_retencion_recibida_es_a_favor_y_no_baja_el_iva(zeo):
    doc = documento(subtotal="1000000", fecha=FEB)
    cobrar(doc, "1165000", fte="25000")
    rec = calculos.retenciones_recibidas(zeo, *ENE_FEB_RANGO())
    fila = rec["retenciones"][0]
    assert rec["fuente"] == D("25000.00")
    assert (fila["valor_facturado"], fila["iva"], fila["neto_recibido"]) == (
        D("1190000.00"), D("190000.00"), D("1165000.00")
    )  # fmt: skip
    assert fila["tarifa_fuente"] == D("0.0250")
    assert fila["estado"] == "PENDIENTE"
    assert calculos.iva_recaudado(zeo, *ENE_FEB_RANGO())["iva"] == D("190000.00")  # el IVA se cobró completo
    assert calculos.retenciones_practicadas(zeo, *ENE_FEB_RANGO())["total"] == 0  # no es una deuda con la DIAN


def test_caso4_retencion_de_iva_sale_de_otras_deducciones_verificadas(zeo):
    doc = documento(subtotal="1000000", fecha=FEB)
    r = cobrar(doc, "1161500", otras="28500")  # 15 % del IVA retenido por un gran contribuyente
    aplicacion = r.aplicaciones.get()
    with pytest.raises(ValidationError):
        services.verificar_retencion(aplicacion, estado="VERIFICADA", retencion_iva=D("30000"), usuario=None)
    services.verificar_retencion(
        aplicacion, estado="CERTIFICADO", retencion_iva=D("28500"), soporte="Cert. 123", usuario=None
    )
    assert obligaciones.cuenta_iva(zeo, ENE_FEB)["estimado"] == D("161500.00")  # 190.000 − 28.500


# --- Caso 5: retenciones practicadas -------------------------------------------------------------------------------


def test_caso5_retenciones_practicadas_se_acumulan_aparte(zeo):
    doc = documento(subtotal="1000000", fecha=FEB)
    cobrar(doc, "1165000", fte="25000")
    proveedor = ProveedorFactory()
    costo = CostoFactory(proveedor=proveedor, valor=1000000, fecha=FEB, proyecto=doc.proyecto)
    costos.registrar_pago_proveedor(
        proveedor=proveedor,
        fecha=FEB,
        aplicaciones=[{"costo": costo, "valor": D("960000"), "retencion_fuente": D("40000")}],
        usuario=None,
    )
    factura = compra(zeo, "19000", subtotal="100000")
    EgresoFactory(empresa=zeo, fecha=FEB, factura=factura, valor=D("115000"), retencion=D("4000"))
    pract = calculos.retenciones_practicadas(zeo, *ENE_FEB_RANGO())
    assert pract["fuente"] == D("44000.00")
    assert {f["origen"] for f in pract["retenciones"]} == {"COSTO", "EGRESO"}
    assert pract["retenciones"][0]["base"] == D("1000000.00")
    assert calculos.retenciones_recibidas(zeo, *ENE_FEB_RANGO())["fuente"] == D("25000.00")  # no se mezclan


# --- Caso 6: anulaciones (la plataforma no tiene notas crédito) ---------------------------------------------------


def test_caso6_factura_anulada_y_reemplazada_no_duplica(zeo):
    original = documento(subtotal="1000000", fecha=FEB)
    nueva = documento(subtotal="800000", fecha=datetime.date(2026, 2, 12), proyecto=original.proyecto)
    recaudos.anular_documento(original, None, reemplazado_por=nueva)
    gen = calculos.iva_generado(zeo, *ENE_FEB_RANGO())
    assert gen["iva"] == D("152000.00")
    assert [d["numero"] for d in gen["anulados"]] == [original.numero]


# --- Caso 7: facturas sin pago -------------------------------------------------------------------------------------


def test_caso7_iva_generado_no_es_iva_recaudado(zeo):
    documento(subtotal="1000000", fecha=FEB)
    cifras = analisis.cifras(zeo, *ENE_FEB_RANGO())
    assert (cifras["iva_generado"], cifras["iva_recaudado"]) == (D("190000.00"), D("0"))
    assert calculos.iva_por_recaudar(zeo)["iva_pendiente"] == D("190000.00")


# --- Caso 8: reservas ----------------------------------------------------------------------------------------------


@pytest.fixture
def perfil_zeo(zeo):
    return services.guardar_perfil(zeo, {"periodicidad_iva": "BIMESTRAL", "agente_retenedor": True}, None)


def test_caso8_recomendado_reservado_y_utilizado_no_se_confunden(zeo, perfil_zeo):
    documento(subtotal="1000000", fecha=FEB)
    obligaciones.generar(zeo, 2026)
    reserva = services.crear_reserva(zeo, {"tipo": "IVA"}, None)
    services.registrar_movimiento(reserva, {"tipo": "APARTADO", "fecha": FEB, "valor": D("100000")}, None)
    services.registrar_movimiento(
        reserva, {"tipo": "TRANSFERENCIA", "fecha": FEB, "valor": D("50000"), "referencia": "TR-1"}, None
    )
    hoy = datetime.date(2026, 3, 1)
    res = analisis.reservas(zeo, obligaciones.pendientes(zeo, hoy))
    iva = res["reservas"][0]
    assert (iva["recomendado"], iva["saldo"], iva["diferencia"]) == (D("190000.00"), D("150000.00"), D("40000.00"))
    assert res["con_soporte_bancario"] == D("50000.00")  # solo la transferencia tiene soporte

    o = ObligacionTributaria.objects.get(empresa=zeo, impuesto="IVA", periodo_inicio=ENE_FEB.inicio)
    services.declarar(
        o, valor_declarado=D("190000"), fecha_presentacion=hoy, numero_formulario="300-1", usuario=None,
        pago={"valor": D("150000"), "fecha": hoy, "reserva": reserva},
    )  # fmt: skip
    o.refresh_from_db()
    s = services.saldo_reserva(reserva)
    assert (s["entradas"], s["pagado"], s["saldo"]) == (D("150000.00"), D("150000.00"), D("0.00"))
    estado = calculos.estado_obligacion(o, hoy)
    assert (estado["estado"], estado["saldo"]) == ("DECLARADA", D("40000.00"))


def test_caso8_reglas_de_movimientos(zeo):
    reserva = services.crear_reserva(zeo, {"tipo": "RENTA"}, None)
    with pytest.raises(ValidationError):  # no se crea otra reserva del mismo impuesto (no contar dos veces)
        services.crear_reserva(zeo, {"tipo": "RENTA"}, None)
    with pytest.raises(ValidationError):  # una transferencia exige la referencia del banco
        services.registrar_movimiento(reserva, {"tipo": "TRANSFERENCIA", "fecha": FEB, "valor": D("10")}, None)
    entrada = services.registrar_movimiento(reserva, {"tipo": "APARTADO", "fecha": FEB, "valor": D("100")}, None)
    with pytest.raises(ValidationError):  # no sale más de lo que hay
        services.registrar_movimiento(reserva, {"tipo": "RETIRO", "fecha": FEB, "valor": D("101")}, None)
    services.registrar_movimiento(reserva, {"tipo": "RETIRO", "fecha": FEB, "valor": D("60")}, None)
    with pytest.raises(ValidationError):  # anular la entrada dejaría la reserva en negativo
        services.anular_movimiento(entrada, "Error", None)
    assert services.saldo_reserva(reserva)["saldo"] == D("40")
    assert MovimientoReserva.objects.filter(reserva=reserva).count() == 2  # nada se borra


def test_caso8_anular_un_pago_devuelve_el_dinero_a_la_reserva(zeo, perfil_zeo):
    obligaciones.generar(zeo, 2026)
    reserva = services.crear_reserva(zeo, {"tipo": "IVA"}, None)
    services.registrar_movimiento(reserva, {"tipo": "APARTADO", "fecha": FEB, "valor": D("500")}, None)
    o = ObligacionTributaria.objects.get(empresa=zeo, impuesto="IVA", periodo_inicio=ENE_FEB.inicio)
    pago = services.registrar_pago(o, valor=D("200"), fecha=FEB, reserva=reserva, usuario=None)
    assert services.saldo_reserva(reserva)["saldo"] == D("300")
    with pytest.raises(ValidationError):  # el movimiento de un pago se anula desde el pago
        services.anular_movimiento(pago.movimiento_reserva, "Error", None)
    services.anular_pago(pago, None)
    assert services.saldo_reserva(reserva)["saldo"] == D("500")


def test_caso8_un_egreso_de_impuestos_se_enlaza_una_sola_vez(zeo, perfil_zeo):
    obligaciones.generar(zeo, 2026)
    egreso = EgresoFactory(empresa=zeo, categoria=CategoriaEgreso.objects.get(codigo="IMPUESTOS"), valor=D("1000"))
    o1, o2 = ObligacionTributaria.objects.filter(empresa=zeo, impuesto="IVA").order_by("periodo_inicio")[:2]
    services.registrar_pago(o1, valor=D("1000"), fecha=FEB, egreso=egreso, usuario=None)
    with pytest.raises(ValidationError):
        services.registrar_pago(o2, valor=D("1000"), fecha=FEB, egreso=egreso, usuario=None)


# --- Caso 9: periodos ----------------------------------------------------------------------------------------------


def test_caso9_periodos_legales_no_se_mezclan(zeo):
    documento(subtotal="1000000", fecha=datetime.date(2026, 2, 28))
    documento(subtotal="2000000", fecha=datetime.date(2026, 3, 1))
    assert obligaciones.cuenta_iva(zeo, ENE_FEB)["generado"] == D("190000.00")
    mar_abr = periodo_de(datetime.date(2026, 3, 1), "BIMESTRAL")
    assert obligaciones.cuenta_iva(zeo, mar_abr)["generado"] == D("380000.00")
    ene_abr = periodo_de(datetime.date(2026, 2, 1), "CUATRIMESTRAL")
    assert (ene_abr.inicio, ene_abr.fin) == (datetime.date(2026, 1, 1), datetime.date(2026, 4, 30))
    # Un rango de análisis de dos meses que cruza bimestres suma cada factura una sola vez.
    serie = analisis.serie_mensual(zeo, datetime.date(2026, 2, 1), datetime.date(2026, 3, 31))
    assert [m["iva_generado"] for m in serie] == [D("190000.00"), D("380000.00")]
    assert analisis.cifras(zeo, datetime.date(2026, 2, 1), datetime.date(2026, 3, 31))["iva_generado"] == D("570000.00")


def test_caso9_rango_anterior_para_comparar():
    assert rango_anterior(datetime.date(2026, 3, 1), datetime.date(2026, 4, 30)) == (
        datetime.date(2026, 1, 1), datetime.date(2026, 2, 28)
    )  # fmt: skip
    assert rango_anterior(datetime.date(2026, 1, 1), datetime.date(2026, 3, 31)) == (
        datetime.date(2025, 10, 1), datetime.date(2025, 12, 31)
    )  # fmt: skip
    assert analisis.variacion(D("150"), D("100")) == D("50.0")
    assert analisis.variacion(D("150"), D("0")) is None  # sin base no se inventa un porcentaje


# --- Motor de reglas y calendario ----------------------------------------------------------------------------------


def test_reglas_solo_de_su_vigencia():
    assert reglas.valor_uvt(2026).valor == D("52374")
    assert reglas.valor_uvt(2026).por_validar is False
    assert reglas.valor_uvt(2027).por_validar is True  # proyecto de resolución
    assert reglas.valor_uvt(2019) is None  # sin regla no se inventa un valor
    assert reglas.en_pesos(D("10"), 2026) == D("523740")
    assert reglas.regla("IVA_GENERAL", datetime.date(2026, 5, 1)).valor == D("0.19")


def test_reglas_nueva_version_no_cambia_la_anterior(zeo):
    services.guardar_perfil(zeo, {"responsable_ica": True, "municipio_ica": "Bogotá", "actividad_economica": "7420"},
                            None)  # fmt: skip
    services.registrar_tarifa_ica(
        zeo, tarifa_por_mil=D("9.66"), vigente_desde=datetime.date(2026, 1, 1), fuente="Contador", usuario=None
    )
    services.registrar_tarifa_ica(
        zeo, tarifa_por_mil=D("11.04"), vigente_desde=datetime.date(2026, 7, 1), fuente="Contador", usuario=None
    )
    r1 = reglas.regla("ICA_TARIFA", datetime.date(2026, 3, 1), concepto="7420", jurisdiccion="BOGOTA")
    r2 = reglas.regla("ICA_TARIFA", datetime.date(2026, 8, 1), concepto="7420", jurisdiccion="BOGOTA")
    assert (r1.valor, r2.valor) == (D("0.009660"), D("0.011040"))
    assert ReglaTributaria.objects.filter(codigo="ICA_TARIFA").count() == 2


def test_generar_obligaciones_segun_perfil_y_nit(zeo, jb):
    services.guardar_perfil(zeo, {"periodicidad_iva": "BIMESTRAL", "agente_retenedor": True}, None)
    resultado = obligaciones.generar(zeo, 2026)
    iva = ObligacionTributaria.objects.filter(empresa=zeo, impuesto="IVA").order_by("periodo_inicio")
    assert iva.count() == 6
    assert iva[0].fecha_vencimiento == datetime.date(2026, 3, 10)  # NIT terminado en 1, calendario DIAN 2026
    assert iva[5].fecha_vencimiento == datetime.date(2027, 1, 13)
    assert ObligacionTributaria.objects.filter(empresa=zeo, impuesto="RETEFUENTE").count() == 12
    renta = ObligacionTributaria.objects.filter(empresa=zeo, impuesto="RENTA").order_by("cuota")
    assert [r.fecha_vencimiento for r in renta] == [datetime.date(2026, 5, 12), datetime.date(2026, 7, 9)]
    assert resultado["creadas"] == 20
    assert obligaciones.generar(zeo, 2026)["creadas"] == 0  # idempotente: no duplica
    # JB no es responsable de IVA: no se le activa (ni sin perfil).
    obligaciones.generar(jb, 2026)
    assert not ObligacionTributaria.objects.filter(empresa=jb, impuesto="IVA").exists()


def test_sin_calendario_oficial_la_fecha_queda_vacia(zeo):
    services.guardar_perfil(zeo, {"periodicidad_iva": "BIMESTRAL"}, None)
    obligaciones.generar(zeo, 2027)  # la DIAN aún no publica 2027: no se inventan fechas
    assert all(o.fecha_vencimiento is None for o in ObligacionTributaria.objects.filter(empresa=zeo, impuesto="IVA"))


def test_perfil_dice_que_falta(jb):
    aplicables = {o["impuesto"]: o for o in obligaciones_aplicables(jb, PerfilTributario(empresa=jb))}
    assert aplicables["IVA"]["aplica"] == "no"
    assert aplicables["RENTA"]["aplica"] == "por_validar"
    assert any("NIT" in f for f in aplicables["RENTA"]["falta"])


def test_declarar_guarda_la_foto_del_calculo(zeo, perfil_zeo):
    documento(subtotal="1000000", fecha=FEB)
    obligaciones.generar(zeo, 2026)
    o = ObligacionTributaria.objects.get(empresa=zeo, impuesto="IVA", periodo_inicio=ENE_FEB.inicio)
    services.declarar(o, valor_declarado=D("0"), fecha_presentacion=FEB, numero_formulario="", usuario=None)
    o.refresh_from_db()
    assert o.calculo_al_declarar["estimado"]["valor"] == "190000.00"
    assert calculos.estado_obligacion(o, FEB)["estado"] == "PAGADA"  # declarada en cero: cumplida


def test_alertas_sin_duplicar_y_revisadas(zeo, perfil_zeo, crear_usuario):
    usuario = crear_usuario("revisa")
    documento(subtotal="1000000", fecha=FEB)
    hoy = datetime.date(2026, 2, 20)
    lista = analisis.alertas(zeo, hoy, usuario)
    claves = [a["clave"] for a in lista]
    assert len(claves) == len(set(claves))
    iva = next(a for a in lista if a["clave"].startswith("ZEO|iva_generado"))
    assert "$190.000" in iva["mensaje"]
    services.marcar_alerta_revisada(usuario, zeo, iva["clave"])
    services.marcar_alerta_revisada(usuario, zeo, iva["clave"])  # dos veces no duplica
    assert iva["clave"] not in [a["clave"] for a in analisis.alertas(zeo, hoy, usuario)]


def test_sin_obligaciones_del_anio_avisa_crearlas(zeo, perfil_zeo, crear_usuario):
    usuario = crear_usuario("nuevo")
    hoy = datetime.date(2026, 2, 20)
    assert any(a["clave"] == "ZEO|sin_obligaciones|2026" for a in analisis.alertas(zeo, hoy, usuario))
    assert analisis.tablero(zeo, hoy.replace(day=1), hoy, hoy, usuario)["claves"]["obligaciones_creadas"] is False
    obligaciones.generar(zeo, 2026, usuario)
    assert not any(a["clave"].startswith("ZEO|sin_obligaciones") for a in analisis.alertas(zeo, hoy, usuario))
    assert analisis.tablero(zeo, hoy.replace(day=1), hoy, hoy, usuario)["claves"]["obligaciones_creadas"] is True


def test_simulador_es_proyeccion_con_hipotesis(zeo):
    for mes in (1, 2, 3):
        documento(subtotal="20000000", fecha=datetime.date(2026, mes, 5))
    sim = analisis.simular(zeo, hoy=datetime.date(2026, 4, 10), meses_base=3, horizonte=3, crecimiento=D("15"))
    assert sim["es_proyeccion"] is True
    assert sim["meses"][0]["ventas"] == D("23000000.00")  # 20 millones + 15 %
    assert sim["meses"][0]["iva_generado"] == D("4370000.00")
    assert len(sim["meses"]) == 3 and sim["hipotesis"] and sim["limitaciones"]
