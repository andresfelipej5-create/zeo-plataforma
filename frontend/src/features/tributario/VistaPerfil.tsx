import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoFecha } from '../../components/CampoFecha'
import { CampoSelect } from '../../components/CampoSelect'
import { AreaTexto, CampoTexto } from '../../components/CampoTexto'
import { Casilla } from '../../components/Casilla'
import { ErrorCarga } from '../../components/ErrorCarga'
import { CargandoBloque } from '../../components/Esqueleto'
import { Insignia } from '../../components/Insignia'
import { notificar } from '../../components/notificar'
import { formatoFecha } from '../../lib/formato'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import { useGuardarPerfil, usePerfil, usePermisosTributario, useReglas, useTarifaIca } from './api'
import { Seccion } from './comunes'
import { isoLocal } from './filtros'
import type { DatosPerfil, Perfil, ReglaExplicada } from './types'

/** Campos que se pueden marcar «por validar con el contador» (se guardan en `campos_por_validar`). */
const VALIDABLES: { campo: keyof Perfil | 'numero_documento'; etiqueta: string }[] = [
  { campo: 'numero_documento', etiqueta: 'NIT' },
  { campo: 'regimen', etiqueta: 'Régimen' },
  { campo: 'gran_contribuyente', etiqueta: 'Gran contribuyente' },
  { campo: 'periodicidad_iva', etiqueta: 'Periodicidad del IVA' },
  { campo: 'agente_retenedor', etiqueta: 'Agente retenedor' },
  { campo: 'autorretenedor', etiqueta: 'Autorretenedor' },
  { campo: 'responsable_ica', etiqueta: 'Responsable de ICA' },
  { campo: 'actividad_economica', etiqueta: 'Actividad económica' },
  { campo: 'responsabilidades_rut', etiqueta: 'Responsabilidades del RUT' },
]

const APLICA = {
  si: { etiqueta: 'Aplica', tono: 'exito' },
  no: { etiqueta: 'No aplica', tono: 'neutro' },
  por_validar: { etiqueta: 'Por confirmar', tono: 'alerta' },
} as const

export function VistaPerfil({ empresa }: { empresa: CodigoEmpresa }) {
  const { data, isPending, isError, error, refetch } = usePerfil(empresa)
  if (isError) return <ErrorCarga error={error} que="tu perfil tributario" onReintentar={refetch} />
  if (isPending) return <CargandoBloque filas={8} />
  return <Formulario key={data.perfil.actualizado_en ?? 'nuevo'} datos={data} empresa={empresa} />
}

function Formulario({ datos, empresa }: { datos: DatosPerfil; empresa: CodigoEmpresa }) {
  const permisos = usePermisosTributario()
  const guardar = useGuardarPerfil(empresa)
  const [p, setP] = useState<Perfil>(datos.perfil)
  const [nit, setNit] = useState(datos.empresa.numero_documento)
  const [dv, setDv] = useState(datos.empresa.digito_verificacion)
  const [hoy] = useState(() => isoLocal(new Date()))
  const errores = guardar.error ? erroresDeApi(guardar.error) : null
  const editable = permisos.perfil
  const cambiar = <K extends keyof Perfil>(k: K, v: Perfil[K]) => setP((x) => ({ ...x, [k]: v }))
  const alternar = (lista: string[], valor: string) =>
    lista.includes(valor) ? lista.filter((x) => x !== valor) : [...lista, valor]
  const faltan = datos.aplicables.flatMap((a) => a.falta)

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault()
        const { creado: _c, actualizado_en: _a, ...campos } = p
        guardar.mutate(
          { ...campos, ...(permisos.nit ? { numero_documento: nit, digito_verificacion: dv } : {}) },
          { onSuccess: () => notificar('Perfil guardado. Las obligaciones y alertas se recalcularon.') },
        )
      }}
    >
      {!datos.perfil.creado && (
        <Aviso tono="alerta" titulo="Completa tu perfil tributario">
          Con estos datos la plataforma sabe qué impuestos te tocan y cuándo vencen. Si no estás seguro de alguno, márcalo
          «por validar» y pregúntale a tu contador.
        </Aviso>
      )}
      {faltan.length > 0 && datos.perfil.creado && (
        <Aviso tono="alerta" titulo="Faltan datos">
          {[...new Set(faltan)].join(' ')}
        </Aviso>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <Seccion titulo="Datos del contribuyente">
          <p className="mb-3">
            <strong>{datos.empresa.nombre}</strong> · {datos.empresa.tipo_persona === 'JURIDICA' ? 'Persona jurídica' : 'Persona natural'}
            {datos.empresa.responsable_iva ? ' · Responsable de IVA' : ' · No responsable de IVA'}
          </p>
          <div className="grid gap-3 sm:grid-cols-[1fr_6rem]">
            <CampoTexto
              etiqueta="NIT (sin dígito de verificación)"
              inputMode="numeric"
              value={nit}
              onChange={(e) => setNit(e.target.value.replace(/\D/g, ''))}
              disabled={!permisos.nit}
              error={errores?.campos.numero_documento}
              ayuda="Las fechas de la DIAN dependen del último dígito (o los dos últimos) del NIT."
            />
            <CampoTexto
              etiqueta="DV"
              inputMode="numeric"
              maxLength={1}
              value={dv}
              onChange={(e) => setDv(e.target.value.replace(/\D/g, ''))}
              disabled={!permisos.nit}
            />
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <CampoSelect
              etiqueta="Régimen"
              value={p.regimen}
              disabled={!editable}
              onChange={(e) => cambiar('regimen', e.target.value as Perfil['regimen'])}
              opciones={[
                { valor: 'ORDINARIO', etiqueta: 'Ordinario' },
                { valor: 'SIMPLE', etiqueta: 'Simple de tributación' },
              ]}
            />
            <CampoTexto
              etiqueta="Actividad económica (CIIU)"
              value={p.actividad_economica}
              disabled={!editable}
              onChange={(e) => cambiar('actividad_economica', e.target.value)}
            />
            <CampoFecha
              etiqueta="Fecha del RUT"
              valor={p.fecha_rut ?? ''}
              onCambio={(v) => cambiar('fecha_rut', v || null)}
              disabled={!editable}
              max={hoy}
            />
          </div>
        </Seccion>

        <Seccion titulo="IVA y retenciones">
          <div className="flex flex-col gap-3">
            <CampoSelect
              etiqueta="Periodicidad del IVA"
              value={p.periodicidad_iva}
              disabled={!editable || !datos.empresa.responsable_iva}
              onChange={(e) => cambiar('periodicidad_iva', e.target.value as Perfil['periodicidad_iva'])}
              opcionVacia="Sin confirmar"
              opciones={[
                { valor: 'BIMESTRAL', etiqueta: 'Bimestral' },
                { valor: 'CUATRIMESTRAL', etiqueta: 'Cuatrimestral' },
              ]}
              ayuda={
                datos.umbral_iva_bimestral
                  ? `Bimestral si los ingresos del año anterior fueron de ${Number(datos.umbral_iva_bimestral.valor).toLocaleString('es-CO')} UVT o más (${datos.umbral_iva_bimestral.fuente}). Tu contador lo confirma.`
                  : 'Tu contador sabe si declaras cada dos o cada cuatro meses.'
              }
            />
            <Casilla etiqueta="Gran contribuyente" checked={p.gran_contribuyente} disabled={!editable} onChange={(e) => cambiar('gran_contribuyente', e.target.checked)} />
            <Casilla etiqueta="Agente retenedor (les retengo a mis proveedores)" checked={p.agente_retenedor} disabled={!editable} onChange={(e) => cambiar('agente_retenedor', e.target.checked)} />
            <Casilla etiqueta="Autorretenedor de renta" checked={p.autorretenedor} disabled={!editable} onChange={(e) => cambiar('autorretenedor', e.target.checked)} />
            <Casilla etiqueta="Responsable del impuesto al consumo (INC)" checked={p.responsable_inc} disabled={!editable} onChange={(e) => cambiar('responsable_inc', e.target.checked)} />
          </div>
        </Seccion>

        <Seccion titulo="ICA (impuesto municipal)">
          <div className="flex flex-col items-start gap-3">
            <Casilla etiqueta="Responsable de ICA" checked={p.responsable_ica} disabled={!editable} onChange={(e) => cambiar('responsable_ica', e.target.checked)} />
            {p.responsable_ica && (
              <div className="grid w-full gap-3 sm:grid-cols-2">
                <CampoTexto etiqueta="Municipio" value={p.municipio_ica} disabled={!editable} onChange={(e) => cambiar('municipio_ica', e.target.value)} placeholder="Bogotá" />
                <CampoSelect
                  etiqueta="Periodicidad del ICA"
                  value={p.periodicidad_ica}
                  disabled={!editable}
                  onChange={(e) => cambiar('periodicidad_ica', e.target.value as Perfil['periodicidad_ica'])}
                  opcionVacia="Sin confirmar"
                  opciones={[
                    { valor: 'BIMESTRAL', etiqueta: 'Bimestral' },
                    { valor: 'ANUAL', etiqueta: 'Anual' },
                  ]}
                />
              </div>
            )}
            <Casilla etiqueta="Agente de retención de ICA" checked={p.agente_reteica} disabled={!editable} onChange={(e) => cambiar('agente_reteica', e.target.checked)} />
            {p.responsable_ica && permisos.tarifaIca && datos.perfil.creado && <TarifaIca empresa={empresa} />}
          </div>
        </Seccion>

        <Seccion titulo="Responsabilidades del RUT" ayuda="Están en la casilla 53 de tu RUT. Marca las que aparecen.">
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(datos.responsabilidades_conocidas).map(([codigo, nombre]) => (
              <Casilla
                key={codigo}
                etiqueta={`${codigo} · ${nombre}`}
                checked={p.responsabilidades_rut.includes(codigo)}
                disabled={!editable}
                onChange={() => cambiar('responsabilidades_rut', alternar(p.responsabilidades_rut, codigo))}
              />
            ))}
          </div>
        </Seccion>

        <Seccion titulo="Por validar con el contador" ayuda="Marca los datos de los que no estás seguro. Las cifras que dependan de ellos se mostrarán como «por validar».">
          <div className="grid gap-2 sm:grid-cols-2">
            {VALIDABLES.map((v) => (
              <Casilla
                key={v.campo}
                etiqueta={v.etiqueta}
                checked={p.campos_por_validar.includes(v.campo)}
                disabled={!editable}
                onChange={() => cambiar('campos_por_validar', alternar(p.campos_por_validar, v.campo))}
              />
            ))}
          </div>
          <div className="mt-3">
            <AreaTexto etiqueta="Notas" value={p.notas} disabled={!editable} onChange={(e) => cambiar('notas', e.target.value)} />
          </div>
        </Seccion>

        <Seccion titulo="Qué impuestos te aplican">
          <ul className="divide-y divide-borde">
            {datos.aplicables.map((a) => (
              <li key={a.impuesto} className="flex items-start justify-between gap-3 py-2">
                <span>
                  <span className="block font-medium">{a.impuesto}</span>
                  <span className="block text-sm text-tinta-suave">{a.motivo}</span>
                </span>
                <Insignia tono={APLICA[a.aplica].tono}>{APLICA[a.aplica].etiqueta}</Insignia>
              </li>
            ))}
          </ul>
        </Seccion>
      </div>

      {errores?.general && <Aviso tono="peligro">{errores.general}</Aviso>}
      {editable ? (
        <Boton type="submit" cargando={guardar.isPending}>
          Guardar perfil
        </Boton>
      ) : (
        <Aviso tono="neutro">Solo puedes ver el perfil. Para cambiarlo pide el permiso al administrador.</Aviso>
      )}
      {datos.perfil.actualizado_en && (
        <p className="text-sm text-tinta-suave">Última actualización: {formatoFecha(datos.perfil.actualizado_en.slice(0, 10))}</p>
      )}

      <ReglasVigentes empresa={empresa} uvt={datos.uvt} />
    </form>
  )
}

function TarifaIca({ empresa }: { empresa: CodigoEmpresa }) {
  const registrar = useTarifaIca(empresa)
  const [tarifa, setTarifa] = useState('')
  const [desde, setDesde] = useState(() => `${new Date().getFullYear()}-01-01`)
  const [fuente, setFuente] = useState('')
  const errores = registrar.error ? erroresDeApi(registrar.error) : null
  return (
    <div className="space-y-3 rounded-lg border border-borde p-3">
      <p className="text-sm text-tinta-suave">
        La tarifa de ICA depende de tu actividad y municipio: pídesela a tu contador. Queda «por validar» hasta que se
        confirme.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoTexto
          etiqueta="Tarifa (por mil)"
          inputMode="decimal"
          value={tarifa}
          onChange={(e) => setTarifa(e.target.value.replace(',', '.'))}
          placeholder="Ej.: 9.66"
          error={errores?.campos.tarifa_por_mil}
        />
        <CampoFecha etiqueta="Desde" valor={desde} onCambio={setDesde} />
      </div>
      <CampoTexto etiqueta="Fuente" value={fuente} onChange={(e) => setFuente(e.target.value)} placeholder="Ej.: confirmado por el contador" />
      {errores?.general && <Aviso tono="peligro">{errores.general}</Aviso>}
      <Boton
        type="button"
        variante="secundario"
        tamano="sm"
        cargando={registrar.isPending}
        disabled={!tarifa}
        onClick={() =>
          registrar.mutate(
            { tarifa_por_mil: tarifa, vigente_desde: desde, fuente },
            {
              onSuccess: () => {
                setTarifa('')
                notificar('Tarifa de ICA guardada (por validar).')
              },
            },
          )
        }
      >
        Guardar tarifa
      </Boton>
    </div>
  )
}

const UNIDAD = { PORCENTAJE: (v: string) => `${(Number(v) * 100).toLocaleString('es-CO', { maximumFractionDigits: 3 })} %`, PESOS: (v: string) => `$ ${Number(v).toLocaleString('es-CO')}`, UVT: (v: string) => `${Number(v).toLocaleString('es-CO')} UVT` }

function ReglasVigentes({ empresa, uvt }: { empresa: CodigoEmpresa; uvt: ReglaExplicada | null }) {
  const { data } = useReglas(empresa)
  return (
    <Seccion
      titulo="Reglas que usa la plataforma hoy"
      ayuda="Cada tarifa y umbral sale de una regla con su fuente y su vigencia. Las marcadas «por validar» no se han confirmado con una fuente oficial vigente."
    >
      {uvt && (
        <p className="mb-3">
          UVT {uvt.vigente_desde.slice(0, 4)}: <strong>$ {Number(uvt.valor).toLocaleString('es-CO')}</strong> ({uvt.fuente})
        </p>
      )}
      <ul className="divide-y divide-borde text-sm">
        {(data?.reglas ?? []).map((r) => (
          <li key={`${r.codigo}-${r.version}`} className="flex flex-wrap items-start justify-between gap-2 py-2">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{r.nombre}</span>
              <span className="block text-tinta-suave">
                {r.fuente}
                {r.url && (
                  <>
                    {' · '}
                    <a className="text-acento underline" href={r.url} target="_blank" rel="noreferrer">
                      fuente
                    </a>
                  </>
                )}
                {' · '}desde {formatoFecha(r.vigente_desde)}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <span className="tabular-nums">{UNIDAD[r.unidad](r.valor)}</span>
              <Insignia tono={r.estado === 'VERIFICADA' ? 'exito' : 'alerta'}>{r.estado === 'VERIFICADA' ? 'Verificada' : 'Por validar'}</Insignia>
            </span>
          </li>
        ))}
      </ul>
    </Seccion>
  )
}
