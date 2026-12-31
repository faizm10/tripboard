import type { LucideIcon } from "lucide-react";
import { categoryClass, type PlaceCategory } from "@/lib/types";

/** A place's category icon, in the spot a small photo would take. Google bills for every photo it serves. */
export function PlaceTile({ category, icon: Icon }: { category: PlaceCategory; icon: LucideIcon }) {
  return <div aria-hidden="true" className={`place-photo place-tile ${categoryClass(category)}`}><Icon size={20} /></div>;
}
