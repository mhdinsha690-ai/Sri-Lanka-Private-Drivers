import {
  LayoutDashboard,
  Kanban,
  FileText,
  CalendarCheck,
  Wallet,
  Car,
  Settings,
  Users,
  Shield,
  MapPin,
  Route,
  Truck,
  UserCog,
  Link,
  MessageSquare,
  ScrollText,
  Bell,
  ChartColumn,
  History,
  type LucideIcon,
} from 'lucide-react'

const MAP: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  cases: Kanban,
  quotations: FileText,
  bookings: CalendarCheck,
  payments: Wallet,
  tours: Car,
  admin: Settings,
  workers: Users,
  roles: Shield,
  places: MapPin,
  templates: Route,
  vehicles: Truck,
  drivers: UserCog,
  invites: Link,
  messages: MessageSquare,
  terms: ScrollText,
  reminders: Bell,
  reports: ChartColumn,
  audit: History,
  settings: Settings,
}

export function NavIcon({ name, className }: { name: string; className?: string }) {
  const Icon = MAP[name] ?? LayoutDashboard
  return <Icon className={className ?? 'size-5'} />
}
