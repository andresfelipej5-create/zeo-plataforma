import { Navigate, useSearchParams } from 'react-router'

/**
 * «Costos y pagos» pasó a ser el lado «Por pagar» de Cartera (T-40). Esta ruta solo lleva a la nueva ubicación para
 * que los enlaces guardados sigan funcionando.
 */
export function CostosPage() {
  const [parametros] = useSearchParams()
  const vista = parametros.get('vista')
  const destino =
    vista === 'pagos'
      ? '/cartera?vista=historial&historial=hechos'
      : vista === 'consolidado'
        ? '/cartera?vista=historial&historial=consolidado'
        : '/cartera?vista=pagar'
  return <Navigate to={destino} replace />
}
