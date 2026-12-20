import { useMemo } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { colorOptions } from "@/lib/selection";
import type { Order } from "@/lib/sheet-types";

export const ALL = "all";

export interface FilterOption {
  value: string;
  label: string;
}

export function Filter({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | undefined;
  options: FilterOption[];
  onChange: (value: string) => void;
}) {
  const current = options.find((o) => o.value === value);
  return (
    <Select dir="rtl" value={current ? current.value : ALL} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="h-11 min-w-0 px-2 text-xs sm:text-sm">
        <SelectValue>{current ? current.label : `${label}: الكل`}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{label}: الكل</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Colours present in the given orders, each with its total doors. */
export function ColorFilter({
  orders,
  value,
  onChange,
}: {
  orders: Order[];
  value: string | undefined;
  onChange: (value: string) => void;
}) {
  const options = useMemo(
    () => colorOptions(orders).map((c) => ({ value: c.key, label: `${c.label} · ${c.doors} باب` })),
    [orders],
  );
  return <Filter label="اللون" value={value} options={options} onChange={onChange} />;
}
