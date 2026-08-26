import {
  Baby,
  Cctv,
  Dumbbell,
  Gamepad2,
  Headphones,
  HeartPulse,
  Lamp,
  Laptop,
  Printer,
  Refrigerator,
  Shirt,
  Smartphone,
  Sparkles,
  Sun,
  Tag,
  Tv,
  WashingMachine,
  Wrench,
  type LucideIcon,
} from "lucide-react";

/** Exact icon per top-level category slug. */
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  "mobile-devices": Smartphone,
  "computer-equipment": Laptop,
  tvs: Tv,
  "audio-visual": Headphones,
  appliances: Refrigerator,
  "home-appliances": WashingMachine,
  "home-decor": Lamp,
  "home-security-and-surveillance": Cctv,
  "office-equipment-and-supplies": Printer,
  "solar-energy-and-alternative-power-solutions": Sun,
  "sports-and-fitness": Dumbbell,
  "tools-and-hardware": Wrench,
  fashion: Shirt,
  gaming: Gamepad2,
  "health-and-wellness": HeartPulse,
  "childcare-products": Baby,
  beauty: Sparkles,
};

/** Keyword fallbacks so newly added categories still get a sensible icon. */
const KEYWORD_ICONS: Array<[string, LucideIcon]> = [
  ["phone", Smartphone],
  ["mobile", Smartphone],
  ["computer", Laptop],
  ["laptop", Laptop],
  ["tv", Tv],
  ["audio", Headphones],
  ["appliance", Refrigerator],
  ["decor", Lamp],
  ["security", Cctv],
  ["office", Printer],
  ["solar", Sun],
  ["sport", Dumbbell],
  ["fitness", Dumbbell],
  ["tool", Wrench],
  ["hardware", Wrench],
  ["fashion", Shirt],
  ["gaming", Gamepad2],
  ["game", Gamepad2],
  ["health", HeartPulse],
  ["baby", Baby],
  ["child", Baby],
  ["beauty", Sparkles],
];

export function getCategoryIcon(slug: string, name?: string): LucideIcon {
  const direct = CATEGORY_ICONS[slug];
  if (direct) return direct;
  const haystack = `${slug} ${name ?? ""}`.toLowerCase();
  for (const [kw, icon] of KEYWORD_ICONS) {
    if (haystack.includes(kw)) return icon;
  }
  return Tag;
}
