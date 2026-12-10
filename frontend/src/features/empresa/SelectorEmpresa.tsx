import { OPCIONES_EMPRESA, useEmpresa } from './EmpresaContext'

/** Selector ZËO / JB / Ambas, siempre visible en la barra superior (UX_UI.md §2.5). Control segmentado. */
export function SelectorEmpresa() {
  const { empresa, setEmpresa } = useEmpresa()
  return (
    <div role="radiogroup" aria-label="Empresa" className="inline-flex rounded-lg bg-hundido p-0.5">
      {OPCIONES_EMPRESA.map((o) => {
        const activa = o.valor === empresa
        return (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={activa}
            onClick={() => setEmpresa(o.valor)}
            className={`min-h-9 rounded-md px-2.5 text-sm font-medium transition-[background-color,color,box-shadow] duration-150 sm:px-3.5 ${
              activa ? 'bg-superficie text-tinta shadow-tarjeta' : 'text-tinta-suave hover:text-tinta'
            }`}
          >
            {o.etiqueta}
          </button>
        )
      })}
    </div>
  )
}
