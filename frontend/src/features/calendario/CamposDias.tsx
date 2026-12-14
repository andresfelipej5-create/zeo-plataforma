import { Aviso } from '../../components/Aviso'
import { CampoFecha } from '../../components/CampoFecha'
import { CampoTexto } from '../../components/CampoTexto'
import { avisoFestivos, fraseDias, type Dias } from './dias'

interface Props {
  valor: Dias
  onCambio: (d: Dias) => void
  errores?: Record<string, string>
}

/** ¿Qué días? Del … al …, hora (opcional) y qué se hace. */
export function CamposDias({ valor, onCambio, errores = {} }: Props) {
  const cambiar = (c: Partial<Dias>) => onCambio({ ...valor, ...c })
  const festivos = avisoFestivos(valor.desde, valor.hasta)
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoFecha
          etiqueta="Primer día"
          obligatorio
          valor={valor.desde}
          onCambio={(v) => cambiar({ desde: v, hasta: !valor.hasta || valor.hasta < v ? v : valor.hasta })}
          error={errores.desde}
        />
        <CampoFecha
          etiqueta="Último día"
          valor={valor.hasta}
          min={valor.desde || undefined}
          onCambio={(v) => cambiar({ hasta: v })}
          error={errores.hasta}
          ayuda="Si es un solo día, deja la misma fecha."
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto
          etiqueta="Hora de inicio (opcional)"
          type="time"
          value={valor.hora_inicio}
          onChange={(e) => cambiar({ hora_inicio: e.target.value })}
          error={errores.hora_inicio}
        />
        <CampoTexto
          etiqueta="Hora de salida (opcional)"
          type="time"
          value={valor.hora_fin}
          onChange={(e) => cambiar({ hora_fin: e.target.value })}
          error={errores.hora_fin}
        />
      </div>
      <CampoTexto
        etiqueta="¿Qué se hace esos días? (opcional)"
        placeholder="Ej.: rodaje, montaje, entrega de fotos"
        value={valor.descripcion}
        onChange={(e) => cambiar({ descripcion: e.target.value })}
        error={errores.descripcion}
        ayuda="Se ve en el calendario y en el recordatorio del día."
      />
      <CampoTexto
        etiqueta="Lugar (opcional)"
        placeholder="Ej.: estudio, dirección o ciudad"
        maxLength={150}
        value={valor.lugar}
        onChange={(e) => cambiar({ lugar: e.target.value })}
        error={errores.lugar}
      />
      <p className="rounded-lg bg-fondo px-3 py-2 text-tinta" aria-live="polite">
        {fraseDias(valor)}
      </p>
      {festivos && <Aviso tono="alerta">{festivos}</Aviso>}
    </div>
  )
}
