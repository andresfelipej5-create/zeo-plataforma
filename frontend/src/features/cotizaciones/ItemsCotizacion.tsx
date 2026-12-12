import type { ReactNode } from 'react'
import { Ayuda } from '../../components/Ayuda'
import { Boton } from '../../components/Boton'
import { EntradaDinero } from '../../components/CampoDinero'
import { Desplegable } from '../../components/Desplegable'
import { claseEntrada } from '../../components/estilos'
import { Icono, type NombreIcono } from '../../components/Icono'
import { limpiarNumero } from '../../lib/dinero'
import { formatoPesos } from '../../lib/formato'
import { useCategorias } from '../catalogos/api'
import { useProveedores } from '../proveedores/api'
import { nuevaClave, textoNumero } from './datosEditor'
import { FUENTES, ITEM_VACIO, type FilaItem, type Fuente, type ItemCotizacion } from './types'

interface Props {
  filas: FilaItem[]
  onCambio: (filas: FilaItem[]) => void
  /** Total de cada fila calculado por el servidor (vista previa), en el mismo orden. */
  totales?: string[]
  /** Errores aplanados: 'items.0.proveedor' → mensaje. */
  errores: Record<string, string>
  soloLectura?: boolean
}

/** Etiqueta del campo con su ⓘ opcional al lado (UX_UI.md §7). */
function Etiqueta({ children, htmlFor, ayuda }: { children: string; htmlFor: string; ayuda?: ReactNode }) {
  return (
    <div className="mb-1 flex min-h-6 items-center gap-1">
      <label htmlFor={htmlFor} className="text-sm font-medium text-tinta">
        {children}
      </label>
      {ayuda && <Ayuda sobre={children}>{ayuda}</Ayuda>}
    </div>
  )
}

/** Al hacer clic en un número, se selecciona todo: lo que se escriba reemplaza el valor (no se pega al "1"). */
const seleccionarTodo = (e: { currentTarget: HTMLInputElement }) => e.currentTarget.select()

/**
 * La operación del ítem en palabras: "2 unidades × $ 500.000 = $ 1.000.000" (los días de trabajo no entran, T-27).
 * Con días de viaje se agrega "+ 1 día de viaje al 50 %" (D-31).
 * El total lo calcula el servidor; aquí solo se muestran los datos escritos.
 */
function Operacion({ fila, total }: { fila: ItemCotizacion; total: string | undefined }) {
  const unidades = `${textoNumero(fila.cantidad)} ${Number(fila.cantidad) === 1 ? 'unidad' : 'unidades'}`
  const viaje = Number(fila.dias_viaje) || 0
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-lg bg-fondo px-4 py-3">
      <p className="text-sm text-tinta-suave">
        {unidades} × {formatoPesos(fila.valor_unitario || '0')}
        {viaje > 0 && ` + ${textoNumero(fila.dias_viaje)} ${viaje === 1 ? 'día' : 'días'} de viaje al 50 %`}
      </p>
      <p className="text-lg font-semibold tabular-nums">
        <span className="sr-only">Total del ítem: </span>
        <span aria-hidden="true" className="mr-2 text-sm font-normal text-tinta-suave">
          =
        </span>
        {total === undefined ? '…' : formatoPesos(total)}
      </p>
    </div>
  )
}

/**
 * Ítems de la cotización, cada uno en una tarjeta: qué es, cuánto se cobra (con la operación a la vista) y,
 * para uso interno, quién lo presta y cuánto cuesta. Agregar, duplicar, subir, bajar y quitar.
 */
export function ItemsCotizacion({
  filas,
  onCambio,
  totales = [],
  errores,
  soloLectura = false,
}: Props) {
  const { data: categorias = [] } = useCategorias()
  const { data: proveedores } = useProveedores({ activo: 'true' })

  const cambiar = (i: number, cambios: Partial<ItemCotizacion>) =>
    onCambio(filas.map((f, j) => (j === i ? { ...f, ...cambios } : f)))
  const mover = (i: number, destino: number) => {
    const copia = [...filas]
    const [fila] = copia.splice(i, 1)
    copia.splice(destino, 0, fila)
    onCambio(copia)
  }
  const agregar = () => onCambio([...filas, { ...ITEM_VACIO, clave: nuevaClave() }])

  return (
    <section aria-label="Ítems de la cotización">
      <ol className="space-y-4">
        {filas.map((fila, i) => {
          const id = (campo: string) => `${fila.clave}-${campo}`
          const err = (campo: string) => errores[`items.${i}.${campo}`]
          const errorFila = Object.entries(errores)
            .filter(([k]) => k.startsWith(`items.${i}.`))
            .map(([, v]) => v)
          const todos = proveedores?.results ?? []
          const prestan = fila.categoria ? todos.filter((p) => p.categorias.includes(fila.categoria!)) : []
          const otros = todos.filter((p) => !prestan.includes(p))
          const nombreCategoria = categorias.find((c) => c.id === fila.categoria)?.nombre
          return (
            <li
              key={fila.clave}
              className="rounded-xl border border-borde bg-superficie p-4 shadow-sm motion-safe:animate-aparecer sm:p-5"
              aria-label={`Ítem ${i + 1}`}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 font-semibold">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-acento-suave text-sm font-semibold text-acento tabular-nums">
                    {i + 1}
                  </span>
                  {fila.descripcion.trim() || nombreCategoria || 'Ítem nuevo'}
                </h3>
                {!soloLectura && (
                  <div className="flex gap-0.5">
                    <BotonIcono
                      icono="flecha-arriba"
                      texto={`Subir ítem ${i + 1}`}
                      disabled={i === 0}
                      onClick={() => mover(i, i - 1)}
                    />
                    <BotonIcono
                      icono="flecha-abajo"
                      texto={`Bajar ítem ${i + 1}`}
                      disabled={i === filas.length - 1}
                      onClick={() => mover(i, i + 1)}
                    />
                    <BotonIcono
                      icono="copiar"
                      texto={`Duplicar ítem ${i + 1}`}
                      onClick={() => {
                        const copia = [...filas]
                        copia.splice(i + 1, 0, { ...fila, id: undefined, clave: nuevaClave() })
                        onCambio(copia)
                      }}
                    />
                    <BotonIcono
                      icono="basura"
                      texto={`Quitar ítem ${i + 1}`}
                      peligro
                      onClick={() => onCambio(filas.filter((_, j) => j !== i))}
                    />
                  </div>
                )}
              </div>

              <fieldset disabled={soloLectura} className="space-y-4">
                {/* ¿Qué es? */}
                <div className="grid gap-4 sm:grid-cols-[14rem_1fr]">
                  <div>
                    <Etiqueta htmlFor={id('categoria')} ayuda="Qué es: asistencia, equipos, transporte…">
                      Concepto
                    </Etiqueta>
                    <Desplegable
                      id={id('categoria')}
                      error={err('categoria')}
                      value={fila.categoria ?? ''}
                      onChange={(e) => {
                        const categoria = e.target.value ? Number(e.target.value) : null
                        const nombre = categorias.find((c) => c.id === categoria)?.nombre ?? ''
                        // Si aún no hay descripción, se propone el nombre del concepto (se puede cambiar).
                        cambiar(i, fila.descripcion.trim() ? { categoria } : { categoria, descripcion: nombre })
                      }}
                    >
                      <option value="">Elija qué es…</option>
                      {categorias.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre}
                        </option>
                      ))}
                    </Desplegable>
                  </div>
                  <div>
                    <Etiqueta htmlFor={id('descripcion')} ayuda="Así lo verá el cliente en la cotización.">
                      Descripción
                    </Etiqueta>
                    <input
                      id={id('descripcion')}
                      className={claseEntrada(err('descripcion'))}
                      value={fila.descripcion}
                      maxLength={200}
                      placeholder="p. ej. Asistente de fotografía"
                      onChange={(e) => cambiar(i, { descripcion: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Etiqueta htmlFor={id('notas')}>Detalle o accesorios (opcional)</Etiqueta>
                    <input
                      id={id('notas')}
                      className={claseEntrada(err('notas'))}
                      value={fila.notas}
                      maxLength={200}
                      placeholder="p. ej. Incluye cables y trípodes"
                      onChange={(e) => cambiar(i, { notas: e.target.value })}
                    />
                  </div>
                </div>

                {/* ¿Cuánto se cobra? cantidad × valor */}
                <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
                  <div>
                    <Etiqueta htmlFor={id('cantidad')} ayuda="¿Cuántos? (personas, equipos…)">
                      Cantidad
                    </Etiqueta>
                    <input
                      id={id('cantidad')}
                      inputMode="decimal"
                      className={`${claseEntrada(err('cantidad'))} text-right tabular-nums`}
                      value={fila.cantidad}
                      onFocus={seleccionarTodo}
                      onChange={(e) => cambiar(i, { cantidad: limpiarNumero(e.target.value) })}
                    />
                  </div>
                  <div>
                    <Etiqueta
                      htmlFor={id('valor_unitario')}
                      ayuda="En pesos colombianos. Escriba solo el número: los puntos se ponen solos."
                    >
                      Valor por unidad
                    </Etiqueta>
                    <EntradaDinero
                      id={id('valor_unitario')}
                      valor={fila.valor_unitario}
                      error={err('valor_unitario')}
                      onCambio={(v) => cambiar(i, { valor_unitario: v })}
                    />
                  </div>
                </div>

                <Operacion fila={fila} total={totales[i] ?? fila.valor_total} />

                {/* Días de trabajo: informativos (T-27). Días de viaje: se cobran al 50 % (D-31). */}
                <div className="grid grid-cols-2 gap-4 sm:max-w-md">
                  {(
                    [
                      ['dias', 'Días de trabajo', 'Solo le informan al cliente cuánto dura el trabajo: no cambian el valor.'],
                      ['dias_viaje', 'Días de viaje', 'Cada día de viaje suma el 50 % del valor del ítem.'],
                    ] as const
                  ).map(([campo, texto, ayuda]) => (
                    <div key={campo}>
                      <Etiqueta htmlFor={id(campo)} ayuda={ayuda}>
                        {texto}
                      </Etiqueta>
                      <input
                        id={id(campo)}
                        inputMode="decimal"
                        className={`${claseEntrada(err(campo))} text-right tabular-nums`}
                        value={fila[campo]}
                        onFocus={seleccionarTodo}
                        onChange={(e) => cambiar(i, { [campo]: limpiarNumero(e.target.value) })}
                      />
                    </div>
                  ))}
                </div>

                {/* Uso interno: quién lo presta y cuánto cuesta (no sale en el documento del cliente). */}
                <div className="rounded-lg border border-dashed border-borde p-4">
                  <p className="mb-3 text-xs font-medium tracking-wide text-tinta-suave uppercase">
                    Solo para ZËO · el cliente no ve esto
                  </p>
                  <div className="grid gap-4 md:grid-cols-[16rem_1fr_12rem]">
                    <div>
                      <Etiqueta
                        htmlFor={id('fuente')}
                        ayuda="Si lo presta un proveedor, elíjalo y ponga lo que cobra: así se calcula la ganancia."
                      >
                        ¿Quién lo presta?
                      </Etiqueta>
                      <Desplegable
                        id={id('fuente')}
                        error={err('fuente')}
                        value={fila.fuente}
                        onChange={(e) => {
                          const fuente = e.target.value as Fuente
                          cambiar(
                            i,
                            fuente === 'PROVEEDOR'
                              ? { fuente }
                              : { fuente, proveedor: null, costo_unitario_estimado: null },
                          )
                        }}
                      >
                        <option value="">Todavía no sé</option>
                        {FUENTES.map((f) => (
                          <option key={f.valor} value={f.valor}>
                            {f.etiqueta}
                          </option>
                        ))}
                      </Desplegable>
                    </div>
                    {fila.fuente === 'PROVEEDOR' ? (
                      <>
                        <div>
                          <Etiqueta htmlFor={id('proveedor')}>Proveedor</Etiqueta>
                          <Desplegable
                            id={id('proveedor')}
                            error={err('proveedor')}
                            value={fila.proveedor ?? ''}
                            onChange={(e) =>
                              cambiar(i, { proveedor: e.target.value ? Number(e.target.value) : null })
                            }
                          >
                            <option value="">Elija el proveedor…</option>
                            {fila.proveedor && !todos.some((p) => p.id === fila.proveedor) && (
                              <option value={fila.proveedor}>{fila.proveedor_nombre}</option>
                            )}
                            {prestan.length > 0 && (
                              <optgroup label={`Prestan ${nombreCategoria?.toLowerCase() ?? 'este concepto'}`}>
                                {prestan.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.nombre}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            <optgroup label={prestan.length ? 'Otros proveedores' : 'Proveedores'}>
                              {otros.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.nombre}
                                </option>
                              ))}
                            </optgroup>
                          </Desplegable>
                        </div>
                        <div>
                          <Etiqueta htmlFor={id('costo')}>Lo que nos cobra (por unidad)</Etiqueta>
                          <EntradaDinero
                            id={id('costo')}
                            valor={fila.costo_unitario_estimado ?? ''}
                            error={err('costo_unitario_estimado')}
                            onCambio={(v) => cambiar(i, { costo_unitario_estimado: v || null })}
                          />
                        </div>
                      </>
                    ) : (
                      fila.fuente === 'PROPIO' && (
                        <p className="self-center text-sm text-tinta-suave md:col-span-2">
                          Es de ZËO: no hay que pagarle a nadie.
                        </p>
                      )
                    )}
                  </div>
                </div>

                {errorFila.length > 0 && (
                  <p className="text-sm text-peligro" role="alert">
                    {errorFila.join(' ')}
                  </p>
                )}
              </fieldset>
            </li>
          )
        })}
      </ol>
      {filas.length === 0 && (
        <p className="rounded-xl border border-dashed border-borde p-6 text-center text-tinta-suave">
          Todavía no hay ítems. Use «Agregar ítem» para empezar.
        </p>
      )}
      {!soloLectura && (
        <Boton variante="secundario" className="mt-4 w-full border-dashed sm:w-auto" onClick={agregar}>
          <Icono nombre="mas" className="size-4" />
          Agregar ítem
        </Boton>
      )}
    </section>
  )
}

function BotonIcono({
  icono,
  texto,
  onClick,
  disabled,
  peligro,
}: {
  icono: NombreIcono
  texto: string
  onClick: () => void
  disabled?: boolean
  peligro?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={texto}
      title={texto}
      onClick={onClick}
      disabled={disabled}
      className={`flex size-10 items-center justify-center rounded-lg text-tinta-suave transition-colors hover:bg-sutil disabled:opacity-30 ${
        peligro ? 'hover:text-peligro' : 'hover:text-tinta'
      }`}
    >
      <Icono nombre={icono} />
    </button>
  )
}
