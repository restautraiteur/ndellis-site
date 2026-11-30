import { Building2, Check } from "lucide-react";
import type { DeliveryCompany } from "@/features/delivery-zones/api";
import { formatPrice } from "@core/lib/format";
import { cn } from "@core/lib/utils";

/** Cartes logo + nom : le client choisit l'entreprise où il se fait livrer. */
export function CompanyPicker({
  companies,
  value,
  onChange,
  error,
}: {
  companies: DeliveryCompany[];
  value: string;
  onChange: (id: string) => void;
  error?: string | undefined;
}) {
  return (
    <div className="space-y-2">
      <p id="company-label" className="text-sm font-medium">
        Choisissez votre entreprise *
      </p>
      <div
        role="radiogroup"
        aria-labelledby="company-label"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3"
      >
        {companies.map((c) => {
          const selected = c.id === value;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(c.id)}
              className={cn(
                "relative flex flex-col items-center gap-2 rounded-xl border bg-card p-3 text-center transition-colors",
                selected
                  ? "border-primary bg-primary/5 ring-2 ring-primary"
                  : "border-border hover:border-primary/50",
              )}
            >
              {selected && (
                <span className="absolute right-2 top-2 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Check className="size-3.5" />
                </span>
              )}
              <span className="flex h-14 w-full items-center justify-center rounded-lg bg-white p-1.5">
                {c.logo_url ? (
                  <img
                    src={c.logo_url}
                    alt=""
                    loading="lazy"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <Building2 className="size-8 text-primary" aria-hidden="true" />
                )}
              </span>
              <span className="w-full break-words text-sm font-semibold leading-tight">
                {c.name}
              </span>
              <span className="text-xs text-muted-foreground">
                {c.fee === 0 ? "Livraison offerte" : `Livraison ${formatPrice(c.fee)}`}
              </span>
            </button>
          );
        })}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
