import { Package } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

// Placeholder com cor estável por categoria (mesma categoria = mesma cor)
const PALETTE = [
  "from-teal-100 to-emerald-50 text-teal-700 dark:from-teal-900/50 dark:to-emerald-950/40 dark:text-teal-300",
  "from-amber-100 to-orange-50 text-amber-700 dark:from-amber-900/40 dark:to-orange-950/30 dark:text-amber-300",
  "from-sky-100 to-indigo-50 text-sky-700 dark:from-sky-900/40 dark:to-indigo-950/30 dark:text-sky-300",
  "from-rose-100 to-pink-50 text-rose-700 dark:from-rose-900/40 dark:to-pink-950/30 dark:text-rose-300",
  "from-violet-100 to-fuchsia-50 text-violet-700 dark:from-violet-900/40 dark:to-fuchsia-950/30 dark:text-violet-300",
  "from-lime-100 to-green-50 text-lime-700 dark:from-lime-900/40 dark:to-green-950/30 dark:text-lime-300",
];

function hash(value: string) {
  let h = 0;
  for (const ch of value) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

export function ProductImage({ src, name, category, className }: { src: string | null; name: string; category: string; className?: string }) {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return <img src={src} alt={name} loading="lazy" onError={() => setFailed(true)} className={cn("object-cover", className)} />;
  }
  return (
    <div className={cn("flex items-center justify-center bg-gradient-to-br", PALETTE[hash(category) % PALETTE.length], className)} aria-hidden>
      <Package className="size-1/4 max-h-10 max-w-10 opacity-70" strokeWidth={1.5} />
    </div>
  );
}
