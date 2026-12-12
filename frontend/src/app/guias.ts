/**
 * Guía de cada módulo (UX_UI.md §7): las instrucciones largas viven aquí y se abren con «Guía» en la barra superior,
 * en vez de ocupar la pantalla. Cada guía: para qué sirve, cómo se hace lo de todos los días y lo que conviene saber.
 * Textos cortos, en español sencillo. La clave es la ruta del módulo (ver `modulos.ts`).
 */
export interface Guia {
  /** Para qué sirve, en una frase. */
  resumen: string
  /** Cómo se hace lo de todos los días, en orden. */
  pasos: { titulo: string; texto: string }[]
  /** Reglas y detalles que conviene saber (se abren uno por uno). */
  preguntas: { pregunta: string; respuesta: string }[]
}

export const GUIAS: Record<string, Guia> = {
  '/': {
    resumen: 'Su día: lo que está agendado hoy y lo que pide atención (facturas y pagos vencidos o por vencer).',
    pasos: [
      { titulo: 'Mire lo de hoy', texto: 'Arriba están los trabajos agendados para hoy y los próximos días.' },
      { titulo: 'Atienda los avisos', texto: 'Los recordatorios llevan a la factura o al pago que hay que revisar.' },
    ],
    preguntas: [
      {
        pregunta: '¿Cuándo suenan los recordatorios?',
        respuesta: 'Solo con la plataforma abierta. La campana de la barra superior muestra los pendientes.',
      },
    ],
  },
  '/calendario': {
    resumen: 'Todos los días agendados de los trabajos, por mes, semana o día.',
    pasos: [
      { titulo: 'Elija cómo verlo', texto: 'Mes, Semana o Día arriba; «Hoy» lo trae de vuelta a la fecha de hoy.' },
      { titulo: 'Agende', texto: 'Toque «+» en un día para crear un trabajo nuevo o agendar uno que ya existe.' },
      { titulo: 'Corrija', texto: 'Toque un trabajo para cambiar la hora, el lugar, lo que se hace o moverlo de fecha.' },
    ],
    preguntas: [
      {
        pregunta: '¿Qué significan los colores?',
        respuesta:
          'El color es el estado del trabajo: programado, en curso, realizado o cancelado (tachado). Los festivos van en morado con su nombre.',
      },
      {
        pregunta: '¿Puedo agendar en un festivo?',
        respuesta: 'Sí. El sistema solo le avisa que ese día es festivo, por si hay que confirmar con el cliente o el equipo.',
      },
      {
        pregunta: '¿Cómo veo el detalle de un trabajo?',
        respuesta: 'Pase el mouse sobre él: muestra cliente, lugar, hora y estado. En el celular, tóquelo.',
      },
      {
        pregunta: '¿Del 1 al 3 agenda tres días?',
        respuesta: 'Sí: se agenda un día por cada fecha, incluidos el primero y el último. Los que ya estaban no se repiten.',
      },
      { pregunta: '¿Quitar un día lo borra?', respuesta: 'No: deja de verse en el calendario, pero queda en el historial.' },
    ],
  },
  '/cotizaciones': {
    resumen: 'Cotizar un trabajo, enviarlo al cliente y, al aprobarlo, crear el proyecto solo.',
    pasos: [
      { titulo: 'Cree la cotización', texto: 'Elija la empresa (ZËO o JB) y el cliente; si no está, se crea ahí mismo.' },
      { titulo: 'Agregue lo que se cobra', texto: 'Una línea por cada cosa: cantidad, valor y días de viaje si hay.' },
      { titulo: 'Envíela y apruébela', texto: 'Al aprobarla se crea el proyecto con su valor y desglose.' },
    ],
    preguntas: [
      {
        pregunta: '¿Cómo se calcula el día de viaje?',
        respuesta: 'Cada día de viaje suma el 50 % del valor de la línea. Los días normales son solo informativos.',
      },
      {
        pregunta: 'El cliente cambió algo después de aprobar',
        respuesta:
          'Use «Ajustar»: se crea la versión siguiente con los mismos ítems. Al aprobarla, el proyecto toma el valor nuevo.',
      },
    ],
  },
  '/proyectos': {
    resumen: 'Cada trabajo aprobado: cuándo es, cuánto vale, sus costos, sus facturas y lo que falta por cobrar.',
    pasos: [
      { titulo: 'Agende los días', texto: 'En la ficha del trabajo, «Agendar días» lo pone en el calendario.' },
      { titulo: 'Registre los costos', texto: 'Lo que cobran los proveedores; se pueden traer de la cotización.' },
      { titulo: 'Facture y cobre', texto: 'Desde la ficha se registran la factura y los pagos del cliente.' },
    ],
    preguntas: [
      {
        pregunta: '¿Qué estados tiene un trabajo?',
        respuesta: 'Programado → En curso → Realizado. Se puede cancelar si no tiene facturas vigentes.',
      },
      {
        pregunta: '¿Cómo busco un trabajo?',
        respuesta: 'Escriba como hablaría: cliente, marca, mes o año (por ejemplo «rio septiembre»).',
      },
    ],
  },
  '/facturacion': {
    resumen: 'Las facturas (y las cuentas de cobro de JB), su estado y cuánto falta por cobrar de cada una.',
    pasos: [
      { titulo: 'Registre las facturas', texto: '«Registrar facturas» y arrastre los archivos de la DIAN (.zip o .xml).' },
      { titulo: 'Vea el detalle', texto: 'Toque una fila: al lado se abre todo (valores, impuestos, saldo y pagos).' },
      { titulo: 'Registre el pago', texto: '«Registrar pago» en la fila o en el detalle: ya viene lleno con lo que falta.' },
    ],
    preguntas: [
      {
        pregunta: '¿Qué significa cada estado?',
        respuesta:
          'Pendiente: no ha pagado nada. Abonada: pagó una parte. Vencida (en negro): pasó la fecha y falta algo. Pagada: está al día. Anulada: no cuenta.',
      },
      {
        pregunta: 'El cliente pagó menos (un abono)',
        respuesta: 'Cambie el valor sugerido por lo que entró. La factura queda abonada y muestra lo que falta.',
      },
      {
        pregunta: 'El cliente pagó varias facturas juntas',
        respuesta: 'En el pago de una de ellas toque «¿Pagó varias facturas juntas?» y marque las que cubre.',
      },
      {
        pregunta: '¿Y si no tengo el archivo?',
        respuesta: 'Use «Escribirla a mano». Basta el número: el sistema le pone el prefijo (124 → ZEO124).',
      },
      {
        pregunta: '¿Por qué una factura no se puede registrar?',
        respuesta:
          'El mensaje en rojo lo dice: la DIAN no la validó, ya estaba registrada, el IVA no cuadra… Corrija eso y vuelva a cargarla.',
      },
      {
        pregunta: 'Una factura cubre varios trabajos',
        respuesta: 'Ábrala con «Ajustar en el formulario» y reparta cuánto corresponde a cada trabajo.',
      },
    ],
  },
  '/cartera': {
    resumen: 'El centro de control del dinero: lo que le deben, lo que debe y lo que entró y salió.',
    pasos: [
      { titulo: 'Resumen', texto: 'Las cifras del momento, lo que vence pronto y las alertas.' },
      { titulo: 'Por cobrar', texto: 'Facturas con saldo; «Registrar pago» cuando el cliente paga.' },
      { titulo: 'Por pagar', texto: 'Lo que se debe a proveedores: costos de trabajos y facturas de gastos de la empresa.' },
    ],
    preguntas: [
      {
        pregunta: '¿Por qué el cliente pagó menos que la factura?',
        respuesta: 'Por las retenciones (fuente e ICA). Al registrar el pago se sugieren para que cuadre.',
      },
      {
        pregunta: 'Un pago quedó mal',
        respuesta: 'El Administrador lo anula y los saldos vuelven solos. Nada se borra.',
      },
      {
        pregunta: '¿Y si el cliente pagó en efectivo o con un canje?',
        respuesta:
          'En «Registrar pago», elija cómo pagó. Si el trabajo no tiene factura, toque «Cobrar un trabajo sin factura». Un canje salda la deuda pero no cuenta como dinero que entró.',
      },
      {
        pregunta: '¿Qué es «Por confirmar»?',
        respuesta:
          'Costos que el Excel daba por pagados sin un pago que lo pruebe. No suman en lo que se debe. Ábralo y diga si ya se pagó (registre el pago) o si se le sigue debiendo.',
      },
      {
        pregunta: '¿Puedo retenerle al proveedor?',
        respuesta: 'Sí: al pagar, toque «Le retuve algo» en el costo. La retención baja lo que se le debe y el dinero se ajusta solo.',
      },
    ],
  },
  '/rentabilidad': {
    resumen: 'Cuánto deja cada trabajo y, sumado, cada mes, cada cliente y cada empresa.',
    pasos: [
      { titulo: 'Elija el periodo', texto: 'Arriba, el año y el mes. Sin elegir nada se ve el año actual.' },
      { titulo: 'Mire las cifras', texto: 'Lo vendido, los costos, la ganancia y cuántos trabajos dieron pérdida.' },
      { titulo: 'Busque el detalle', texto: 'Toque un cliente para ver solo sus trabajos, o un trabajo para abrir su ficha.' },
    ],
    preguntas: [
      {
        pregunta: '¿Cómo se calcula la ganancia?',
        respuesta: 'Valor del trabajo antes de IVA menos los costos de proveedores registrados en ese trabajo.',
      },
      {
        pregunta: '¿Y el arriendo, la nómina o los impuestos?',
        respuesta: 'No entran aquí: son gastos de la empresa (Egresos), no de un trabajo.',
      },
      {
        pregunta: '¿Por qué un trabajo no tiene costos?',
        respuesta: 'Porque se hizo con equipo propio o porque aún no se han registrado. Lo que no está realizado puede recibir más costos.',
      },
      {
        pregunta: '¿Qué mes cuenta?',
        respuesta: 'El mes del trabajo, no el de la factura. Los trabajos cancelados no cuentan.',
      },
    ],
  },
  '/impuestos': {
    resumen:
      'Cuánto has generado en impuestos, cuánto debes reservar y qué obligaciones vienen. Son estimados: el valor que se declara lo confirma tu contador.',
    pasos: [
      { titulo: 'Completa «Mi perfil»', texto: 'Con el NIT, la periodicidad del IVA y si eres agente retenedor, la plataforma sabe qué impuestos te tocan.' },
      { titulo: 'Crea las obligaciones del año', texto: 'En «Calendario», un clic crea cada obligación con su fecha oficial de la DIAN.' },
      { titulo: 'Aparta el dinero', texto: 'En «Mi dinero reservado», anota lo que apartas o registra la transferencia a otra cuenta.' },
      { titulo: 'Declara y paga', texto: 'Abre la obligación y toca «Ya la declaré» y «Registrar pago». Puedes pagar desde la reserva.' },
    ],
    preguntas: [
      {
        pregunta: '¿Por qué debo IVA de facturas que no me han pagado?',
        respuesta: 'Porque el IVA se declara cuando se factura, no cuando se cobra. Por eso conviene reservarlo desde que facturas.',
      },
      {
        pregunta: '¿Qué es el IVA descontable?',
        respuesta: 'El IVA que pagaste en compras de la empresa con factura electrónica. Solo baja tu IVA cuando tu contador lo valida.',
      },
      {
        pregunta: '¿Las retenciones que me hacen son una deuda?',
        respuesta: 'No: son anticipos a tu favor. Las que tú les haces a tus proveedores sí son dinero de la DIAN que debes pagar cada mes.',
      },
      {
        pregunta: '¿Qué significa «por validar»?',
        respuesta: 'Que el dato no se confirmó con una fuente oficial vigente o depende de algo que tu contador debe confirmar.',
      },
      {
        pregunta: '¿El filtro de fechas cambia cuándo declaro?',
        respuesta: 'No. Solo cambia lo que ves. Los periodos para declarar los fija tu perfil tributario.',
      },
      {
        pregunta: '¿Apartar dinero lo mueve del banco?',
        respuesta: 'No. «Apartar» solo lo anota. Si de verdad lo pasas a otra cuenta, usa «Transferí» con la referencia del banco.',
      },
    ],
  },
  '/egresos': {
    resumen: 'Lo que sale de la empresa y no es el costo de un trabajo: impuestos, nómina, arriendo, servicios…',
    pasos: [
      {
        titulo: 'Toque «Registrar egresos»',
        texto: 'Arrastre las facturas de los proveedores (.zip o .xml), o «Registrarlo a mano» si no hay factura.',
      },
      { titulo: 'Elija a dónde va', texto: 'Gasto de la empresa (queda por pagar) o costo de un trabajo.' },
      { titulo: 'Pague', texto: 'En «Facturas por pagar», toque la factura y registre el pago.' },
    ],
    preguntas: [
      {
        pregunta: '¿El pago a un proveedor por un trabajo va aquí?',
        respuesta: 'No: va en Cartera › Por pagar. Si se registra aquí también, se contaría dos veces.',
      },
      {
        pregunta: '¿Qué es la retención al pagar?',
        respuesta: 'Lo que se le descuenta al proveedor para la DIAN. Baja lo que se debe, pero no es dinero que salió.',
      },
      {
        pregunta: '¿Para qué son los gastos fijos?',
        respuesta: 'Para planear lo que se paga cada mes (arriendo, internet…) y ver qué falta o está atrasado.',
      },
    ],
  },
  '/clientes': {
    resumen: 'Los clientes con su NIT, contactos y plazo de pago.',
    pasos: [
      { titulo: 'Cree el cliente', texto: 'Nombre, documento y, si lo sabe, en cuántos días suele pagar.' },
      { titulo: 'Agregue contactos', texto: 'Las personas a quienes se les envían cotizaciones y facturas.' },
    ],
    preguntas: [
      { pregunta: '¿El dígito de verificación?', respuesta: 'Con NIT se calcula solo.' },
      { pregunta: 'Sin plazo de pago', respuesta: 'Las facturas vencen a los 30 días.' },
    ],
  },
  '/proveedores': {
    resumen: 'Las personas y empresas que prestan servicios o equipos.',
    pasos: [
      { titulo: 'Cree el proveedor', texto: 'Con solo el nombre basta; el resto se completa después.' },
      { titulo: 'Ponga los días de crédito', texto: 'Con eso se sabe cuándo vence lo que se le debe.' },
    ],
    preguntas: [
      {
        pregunta: '¿Se crean solos?',
        respuesta: 'Sí, al cargar la factura de un proveedor nuevo en Egresos, con los datos de la factura.',
      },
    ],
  },
}
