import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoDinero } from '../../components/CampoDinero'
import { CampoSelect } from '../../components/CampoSelect'
import { CampoTexto } from '../../components/CampoTexto'
import { ErrorCarga } from '../../components/ErrorCarga'
import { CargandoBloque } from '../../components/Esqueleto'
import { Insignia } from '../../components/Insignia'
import { notificar } from '../../components/notificar'
import { PanelLateral } from '../../components/PanelLateral'
import { Pestanas } from '../../components/Pestanas'
import { Tabla } from '../../components/Tabla'
import { Tarjeta } from '../../components/Tarjeta'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import { usePermisosTributario, useRetenciones, useVerificarRetencion } from './api'
import { Cifra, ListaObligaciones, Seccion } from './comunes'
import type { Rango } from './filtros'
import { ESTADO_OBLIGACION, ESTADO_VERIFICACION, GLOSARIO, textoTarifa } from './textos'
import type { EstadoVerificacion, Obligacion, RetencionRecibida } from './types'

export function VistaRetenciones({
  empresa,
  rango,
  hoy,
  abrirObligacion,
}: {
  empresa: CodigoEmpresa
  rango: Rango
  hoy: string
  abrirObligacion: (o: Obligacion) => void
}) {
  const { data, isPending, isError, error, refetch, isFetching } = useRetenciones(empresa, rango)
  const [sub, setSub] = useState<'favor' | 'pagar'>('favor')
  const [elegida, setElegida] = useState<RetencionRecibida | null>(null)
  const permisos = usePermisosTributario()
  if (isError) return <ErrorCarga error={error} que="las retenciones" onReintentar={refetch} />
  if (isPending) return <CargandoBloque filas={6} />
  const r = data.recibidas
  const p = data.practicadas

  return (
    <div className={`space-y-5 ${isFetching ? 'opacity-80' : ''}`}>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Tarjeta titulo="Retenciones a tu favor" valor={formatoPesos(r.total)} tono="exito" icono="exito" detalle="Te las practicaron tus clientes" />
        <Tarjeta
          titulo="Sin verificar"
          valor={r.sin_verificar}
          tono={r.sin_verificar > 0 ? 'alerta' : 'exito'}
          detalle="Pide el certificado a cada cliente"
        />
        <Tarjeta titulo="Practicadas a proveedores" valor={formatoPesos(p.total)} detalle="Dinero de la DIAN que tú guardas" />
        <Tarjeta
          titulo="Por pagar a la DIAN"
          valor={formatoPesos(data.por_pagar)}
          tono={Number(data.por_pagar) > 0 ? 'alerta' : 'neutro'}
          detalle="Saldo de las declaraciones de retención"
        />
      </div>

      <Pestanas
        etiqueta="Tipo de retención"
        variante="filtro"
        valor={sub}
        onCambio={setSub}
        opciones={[
          { valor: 'favor', etiqueta: 'A tu favor', conteo: r.retenciones.length },
          { valor: 'pagar', etiqueta: 'Por pagar', conteo: p.retenciones.length },
        ]}
      />

      {sub === 'favor' ? (
        <Seccion titulo="Retenciones que te practicaron" ayuda={GLOSARIO.retenciones_recibidas}>
          {Number(r.otras_sin_clasificar) > 0 && (
            <div className="mb-3">
              <Aviso tono="neutro">
                Hay {formatoPesos(r.otras_sin_clasificar)} en «otras deducciones» de pagos de clientes sin clasificar. Si
                alguna fue retención de IVA, indícalo al verificar ese pago.
              </Aviso>
            </div>
          )}
          <Tabla
            titulo="Retenciones a favor"
            filas={r.retenciones}
            claveFila={(f) => f.aplicacion}
            onFilaClick={permisos.verificarRetencion ? setElegida : undefined}
            vacio="Ningún cliente te practicó retenciones en estas fechas."
            columnas={[
              {
                clave: 'cli',
                titulo: 'Cliente',
                render: (f) => (
                  <span className="block">
                    <span className="block font-medium">{f.cliente}</span>
                    <span className="block text-sm text-tinta-suave">
                      {f.documento} · {formatoFecha(f.fecha)}
                    </span>
                  </span>
                ),
              },
              { clave: 'base', titulo: 'Base', alinear: 'derecha', render: (f) => formatoPesos(f.base), valorOrden: (f) => Number(f.base) },
              {
                clave: 'fte',
                titulo: 'Renta',
                alinear: 'derecha',
                render: (f) => (
                  <span className="block">
                    {formatoPesos(f.retencion_fuente)}
                    <span className="block text-sm text-tinta-suave">{textoTarifa(f.tarifa_fuente)}</span>
                  </span>
                ),
                total: () => formatoPesos(r.fuente),
              },
              { clave: 'ica', titulo: 'ICA', alinear: 'derecha', render: (f) => formatoPesos(f.retencion_ica), total: () => formatoPesos(r.ica) },
              { clave: 'iva', titulo: 'IVA', alinear: 'derecha', render: (f) => formatoPesos(f.retencion_iva), total: () => formatoPesos(r.iva) },
              {
                clave: 'est',
                titulo: 'Estado',
                render: (f) => <Insignia tono={ESTADO_VERIFICACION[f.estado].tono}>{ESTADO_VERIFICACION[f.estado].etiqueta}</Insignia>,
              },
            ]}
          />
        </Seccion>
      ) : (
        <div className="space-y-5">
          {!data.agente_retenedor && p.retenciones.length === 0 && (
            <Aviso tono="neutro">
              Tu perfil no dice que seas agente retenedor. Si les retienes a tus proveedores, márcalo en «Mi perfil».
            </Aviso>
          )}
          <Seccion titulo="Declaraciones de retención pendientes" ayuda={GLOSARIO.retenciones_por_pagar}>
            <ListaObligaciones obligaciones={data.obligaciones} hoy={hoy} onElegir={abrirObligacion} vacio="No tienes declaraciones de retención pendientes." />
          </Seccion>
          <Seccion titulo="Retenciones que practicaste" ayuda={GLOSARIO.retenciones_practicadas}>
            <Tabla
              titulo="Retenciones practicadas"
              filas={p.retenciones}
              claveFila={(f) => `${f.origen}-${f.id}`}
              vacio="No practicaste retenciones en estas fechas."
              columnas={[
                {
                  clave: 'ben',
                  titulo: 'A quién',
                  render: (f) => (
                    <span className="block">
                      <span className="block font-medium">{f.beneficiario}</span>
                      <span className="block text-sm text-tinta-suave">
                        {f.documento} · {formatoFecha(f.fecha)}
                      </span>
                    </span>
                  ),
                },
                { clave: 'con', titulo: 'Concepto', render: (f) => f.concepto },
                { clave: 'base', titulo: 'Base', alinear: 'derecha', render: (f) => formatoPesos(f.base) },
                {
                  clave: 'fte',
                  titulo: 'Retención',
                  alinear: 'derecha',
                  render: (f) => (
                    <span className="block">
                      {formatoPesos(Number(f.retencion_fuente) + Number(f.retencion_ica))}
                      <span className="block text-sm text-tinta-suave">{textoTarifa(f.tarifa_fuente)}</span>
                    </span>
                  ),
                  total: () => formatoPesos(p.total),
                },
                {
                  clave: 'est',
                  titulo: 'Declaración del mes',
                  render: (f) =>
                    f.estado === 'SIN_OBLIGACION' ? (
                      <Insignia tono="neutro">Sin obligación creada</Insignia>
                    ) : (
                      <Insignia tono={ESTADO_OBLIGACION[f.estado].tono}>{ESTADO_OBLIGACION[f.estado].etiqueta}</Insignia>
                    ),
                },
              ]}
            />
          </Seccion>
        </div>
      )}
      <PanelLateral
        abierto={elegida !== null}
        titulo="Verificar retención"
        subtitulo={elegida ? `${elegida.cliente} · ${elegida.documento}` : undefined}
        onCerrar={() => setElegida(null)}
      >
        {elegida && <FormVerificar key={elegida.aplicacion} r={elegida} empresa={empresa} onListo={() => setElegida(null)} />}
      </PanelLateral>
    </div>
  )
}

function FormVerificar({ r, empresa, onListo }: { r: RetencionRecibida; empresa: CodigoEmpresa; onListo: () => void }) {
  const verificar = useVerificarRetencion(empresa)
  const [estado, setEstado] = useState<EstadoVerificacion>(r.estado)
  const [reteIva, setReteIva] = useState(Number(r.retencion_iva) > 0 ? r.retencion_iva : '')
  const [soporte, setSoporte] = useState(r.soporte)
  const otras = Number(r.retencion_iva) + Number(r.otras_sin_clasificar)
  const errores = verificar.error ? erroresDeApi(verificar.error) : null
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        verificar.mutate(
          { id: r.aplicacion, estado, retencion_iva: reteIva || '0', soporte },
          {
            onSuccess: () => {
              notificar('Retención actualizada.')
              onListo()
            },
          },
        )
      }}
    >
      <div className="rounded-lg bg-sutil p-3">
        <Cifra etiqueta="Valor facturado" valor={r.valor_facturado} />
        <Cifra etiqueta="Retención en la fuente" valor={r.retencion_fuente} />
        <Cifra etiqueta="Retención de ICA" valor={r.retencion_ica} />
        <Cifra etiqueta="Neto recibido" valor={r.neto_recibido} fuerte />
      </div>
      <CampoSelect
        etiqueta="Estado"
        value={estado}
        onChange={(e) => setEstado(e.target.value as EstadoVerificacion)}
        opciones={(Object.keys(ESTADO_VERIFICACION) as EstadoVerificacion[]).map((k) => ({ valor: k, etiqueta: ESTADO_VERIFICACION[k].etiqueta }))}
        ayuda="«Certificado recibido» cuando el cliente te envía el certificado; «Verificada» cuando tu contador lo compara con la DIAN."
      />
      {otras > 0 && (
        <CampoDinero
          etiqueta="¿Cuánto de «otras deducciones» fue retención de IVA?"
          valor={reteIva}
          onCambio={setReteIva}
          error={errores?.campos.retencion_iva}
          nota={`Otras deducciones de este pago: ${formatoPesos(otras)}`}
        />
      )}
      <CampoTexto
        etiqueta="Soporte"
        value={soporte}
        onChange={(e) => setSoporte(e.target.value)}
        ayuda="Número o nombre del certificado de retención."
      />
      {errores?.general && <Aviso tono="peligro">{errores.general}</Aviso>}
      <Boton type="submit" cargando={verificar.isPending}>
        Guardar
      </Boton>
    </form>
  )
}
