export function Field({
  label,
  value,
  onChange,
  type = 'text',
}: {
  label: string;
  value: unknown;
  onChange: (value: string) => void;
  type?: string;
}) {
  return (
    <label className="block min-w-0 text-xs font-semibold text-slate-600">
      {label}
      <input
        type={type}
        step={type === 'number' ? 'any' : undefined}
        value={value == null ? '' : String(value)}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
      />
    </label>
  );
}

export function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: unknown;
  options: Array<string | { value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  const selected = value == null ? '' : String(value);
  const normalized = options.map((option) => (typeof option === 'string' ? { value: option, label: option } : option));
  return (
    <label className="block min-w-0 text-xs font-semibold text-slate-600">
      {label}
      <select
        aria-label={label}
        value={selected}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
      >
        <option value="">Tidak dipilih</option>
        {[
          ...normalized,
          ...(selected && !normalized.some((option) => option.value === selected)
            ? [{ value: selected, label: selected }]
            : []),
        ].map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
