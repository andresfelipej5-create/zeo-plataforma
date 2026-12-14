import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Ban,
  Banknote,
  Bell,
  Calculator,
  CalendarDays,
  CalendarPlus,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsUpDown,
  CircleCheck,
  CircleExclamationPoint,
  CircleQuestionMark,
  Clock,
  Coins,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileText,
  House,
  Inbox,
  MapPin,
  Info,
  Landmark,
  ListChecks,
  LoaderCircle,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  PiggyBank,
  Plus,
  Printer,
  ReceiptText,
  RotateCw,
  Search,
  Send,
  SlidersHorizontal,
  Sun,
  Trash,
  TrendingUp,
  TriangleExclamationPoint,
  Truck,
  Upload,
  User,
  Users,
  Volume2,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'

/**
 * Iconos de la plataforma: una sola familia (Lucide, trazo 1,75, puntas redondas). Heredan el color del texto.
 * Siempre por nombre de negocio (`<Icono nombre="cartera" />`), nunca importando Lucide en las pantallas: así el
 * mismo concepto lleva el mismo dibujo en todas partes. Para agregar uno: sumarlo a ICONOS.
 */
const ICONOS = {
  // Módulos
  inicio: House,
  clientes: Users,
  proveedores: Truck,
  cotizaciones: FileText,
  proyectos: Camera,
  calendario: CalendarDays,
  costos: Coins,
  facturacion: ReceiptText,
  cartera: Wallet,
  egresos: Banknote,
  rentabilidad: TrendingUp,
  impuestos: Landmark,
  reservas: PiggyBank,
  simulador: Calculator,
  tareas: ListChecks,
  // Estructura
  'menu-ocultar': PanelLeftClose,
  'menu-mostrar': PanelLeftOpen,
  menu: Menu,
  salir: LogOut,
  usuario: User,
  buscar: Search,
  filtros: SlidersHorizontal,
  // Acciones
  mas: Plus,
  copiar: Copy,
  basura: Trash,
  editar: Pencil,
  ver: Eye,
  imprimir: Printer,
  descargar: Download,
  enviar: Send,
  subir: Upload,
  abrir: ExternalLink,
  aprobar: Check,
  rechazar: X,
  cerrar: X,
  anular: Ban,
  agendar: CalendarPlus,
  altavoz: Volume2,
  // Dirección
  'flecha-arriba': ChevronUp,
  'flecha-abajo': ChevronDown,
  'flecha-izquierda': ChevronLeft,
  'flecha-derecha': ChevronRight,
  volver: ArrowLeft,
  ir: ArrowRight,
  ordenar: ArrowUpDown,
  desplegar: ChevronsUpDown,
  // Estados
  exito: CircleCheck,
  alerta: TriangleExclamationPoint,
  peligro: CircleExclamationPoint,
  info: Info,
  ayuda: CircleQuestionMark,
  campana: Bell,
  reloj: Clock,
  dia: Sun,
  vacio: Inbox,
  lugar: MapPin,
  archivo: FileArchive,
  reintentar: RotateCw,
  cargando: LoaderCircle,
} satisfies Record<string, LucideIcon>

export type NombreIcono = keyof typeof ICONOS

interface Props {
  nombre: NombreIcono
  className?: string
  /** Si el icono va solo (sin texto al lado), su descripción para lectores de pantalla. */
  titulo?: string
}

export function Icono({ nombre, className = 'size-5', titulo }: Props) {
  const Dibujo = ICONOS[nombre]
  return (
    <Dibujo
      strokeWidth={1.75}
      className={`shrink-0 ${className}`}
      aria-hidden={titulo ? undefined : true}
      role={titulo ? 'img' : undefined}
      aria-label={titulo}
      focusable={false}
    />
  )
}
