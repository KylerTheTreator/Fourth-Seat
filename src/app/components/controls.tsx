import type { ReactNode } from 'react';
import { SegmentedControl } from '../../ui/kit';

export { Toggle } from '../../ui/kit';

interface SegmentedProps<T> {
  legend: ReactNode;
  /** Name for screen readers, when the legend is not plain text. */
  label?: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}

/** The kit's segmented control with a visible legend, and with any kind of value (null: no limit). */
export function Segmented<T extends string | number | null>({ legend, label, value, options, onChange }: SegmentedProps<T>) {
  return (
    <div className="app-seg">
      <div className="app-legend" aria-hidden="true">
        {legend}
      </div>
      <SegmentedControl
        label={label ?? String(legend)}
        value={options.findIndex((option) => option.value === value)}
        options={options.map((option, index) => ({ value: index, label: option.label }))}
        onChange={(index) => onChange(options[index]!.value)}
      />
    </div>
  );
}
