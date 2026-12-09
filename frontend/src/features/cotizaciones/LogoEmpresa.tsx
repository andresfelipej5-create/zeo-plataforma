import { useState } from 'react'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'

/**
 * Logo de la empresa en el documento de cotización.
 * Usa el archivo `frontend/public/logos/<codigo>.png` (zeo.png, jb.png) si existe; si no, el nombre en letras.
 * TODO(P-16): poner los logos oficiales en esa carpeta (no hay que tocar código).
 */
export function LogoEmpresa({ codigo, nombre }: { codigo: CodigoEmpresa; nombre: string }) {
  const [sinArchivo, setSinArchivo] = useState(false)
  if (sinArchivo) {
    return (
      <span className="text-4xl font-semibold tracking-tight" aria-label={nombre}>
        {codigo === 'ZEO' ? 'ZËO' : nombre}
      </span>
    )
  }
  return (
    <img
      src={`/logos/${codigo.toLowerCase()}.png`}
      alt={nombre}
      className="max-h-20 max-w-56 object-contain"
      onError={() => setSinArchivo(true)}
    />
  )
}
