import { Store } from "lucide-react";
import { cn } from "@/lib/utils";

export function Logo({ className, withText = true }: { className?: string; withText?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div className="flex size-8 items-center justify-center rounded-lg bg-brand-700 text-white shadow-sm shadow-brand-900/20">
        <Store className="size-4.5" strokeWidth={2.2} />
      </div>
      {withText && <span className="text-[15px] font-semibold tracking-tight">Balcão</span>}
    </div>
  );
}
