import {
  Baby,
  BookOpen,
  Car,
  Coffee,
  Dumbbell,
  Fuel,
  Gift,
  HeartPulse,
  House,
  PawPrint,
  Plane,
  Repeat,
  Shirt,
  ShoppingCart,
  Smartphone,
  Tag,
  Ticket,
  Utensils,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export const CATEGORY_ICONS: Record<string, { icon: LucideIcon; label: string }> = {
  utensils: { icon: Utensils, label: "Comida" },
  coffee: { icon: Coffee, label: "Café" },
  "shopping-cart": { icon: ShoppingCart, label: "Súper" },
  car: { icon: Car, label: "Auto" },
  fuel: { icon: Fuel, label: "Gasolina" },
  plane: { icon: Plane, label: "Viajes" },
  home: { icon: House, label: "Casa" },
  "heart-pulse": { icon: HeartPulse, label: "Salud" },
  dumbbell: { icon: Dumbbell, label: "Deporte" },
  ticket: { icon: Ticket, label: "Salidas" },
  shirt: { icon: Shirt, label: "Ropa" },
  repeat: { icon: Repeat, label: "Suscripción" },
  smartphone: { icon: Smartphone, label: "Teléfono" },
  book: { icon: BookOpen, label: "Estudio" },
  gift: { icon: Gift, label: "Regalos" },
  "paw-print": { icon: PawPrint, label: "Mascotas" },
  baby: { icon: Baby, label: "Hijos" },
  wallet: { icon: Wallet, label: "Finanzas" },
  tag: { icon: Tag, label: "Otro" },
};

export function CategoryIcon({ name, size = 18 }: { name?: string | null; size?: number }) {
  const Icon = CATEGORY_ICONS[name ?? "tag"]?.icon ?? Tag;
  return <Icon size={size} strokeWidth={1.75} aria-hidden />;
}

/** Ícono en un círculo, para listas. */
export function CategoryBadge({ name }: { name?: string | null }) {
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-track text-ink">
      <CategoryIcon name={name} />
    </span>
  );
}
