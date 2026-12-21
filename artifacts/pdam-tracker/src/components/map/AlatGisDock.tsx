import {
  Activity,
  Layers3,
  Printer,
  Ruler,
  Table2,
} from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

export type AlatGis = 'table' | 'measure' | 'layer' | 'print' | 'impact';

const tools = [
  { id: 'table', label: 'Tabel atribut', Icon: Table2 },
  { id: 'measure', label: 'Ukur', Icon: Ruler },
  { id: 'layer', label: 'Layer', Icon: Layers3 },
  { id: 'print', label: 'Cetak layout', Icon: Printer },
  { id: 'impact', label: 'Analisis terdampak', Icon: Activity },
] as const;

export function AlatGisDock({
  activeTool,
  onSelect,
}: {
  activeTool: AlatGis | null;
  onSelect: (tool: AlatGis) => void;
}) {
  return (
    <TooltipProvider delayDuration={250}>
      <nav
        aria-label="Alat GIS"
        className="absolute left-3 top-28 z-[40] hidden flex-col gap-1.5 rounded-2xl border border-white/80 bg-white/90 p-1.5 shadow-lg shadow-slate-900/10 backdrop-blur-xl lg:flex dark:border-zinc-700/80 dark:bg-zinc-900/90"
      >
        {tools.map(({ id, label, Icon }) => (
          <Tooltip key={id}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={label}
                aria-pressed={activeTool === id}
                onClick={() => onSelect(id)}
                className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                  activeTool === id
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 dark:text-zinc-300 dark:hover:bg-emerald-950/50 dark:hover:text-emerald-300'
                }`}
              >
                <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" className="font-medium">
              {label}
            </TooltipContent>
          </Tooltip>
        ))}
      </nav>
    </TooltipProvider>
  );
}
