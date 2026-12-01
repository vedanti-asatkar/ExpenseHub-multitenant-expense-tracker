import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { cn } from '@/utils/Helpers';

const TONES = {
  blue: 'bg-[#3b82f6]/10 text-[#2563eb]',
  teal: 'bg-[#14b8a6]/12 text-[#0d9488]',
  amber: 'bg-[#f59e0b]/14 text-[#b45309]',
  rose: 'bg-[#f43f5e]/12 text-[#be123c]',
} as const;

/**
 * A KPI tile. `delta` is optional on purpose: showing "0%" when there is no
 * previous month would be a made-up number, so the caller passes `null` and the
 * chip disappears.
 */
export const StatCard = (props: {
  label: string;
  value: string;
  icon: ReactNode;
  tone: keyof typeof TONES;
  delta?: {
    percent: number;
    /** Whether a rise is good (costs) or bad (savings). */
    goodWhen: 'up' | 'down';
  } | null;
  footnote?: string;
}) => {
  const delta = props.delta;
  const rising = delta ? delta.percent >= 0 : false;
  const isGood = delta ? (rising ? delta.goodWhen === 'up' : delta.goodWhen === 'down') : false;

  return (
    <div
      className="
        group rounded-2xl border border-[#e7ecf2] bg-white p-5
        shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-shadow
        hover:shadow-[0_4px_16px_rgba(16,24,40,0.07)]
      "
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            'flex size-10 items-center justify-center rounded-xl',
            TONES[props.tone],
          )}
        >
          {props.icon}
        </span>

        {delta && (
          <span
            className={cn(
              'flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold',
              isGood ? 'bg-[#e7f8f0] text-[#0f7a52]' : 'bg-[#fdecef] text-[#b4233c]',
            )}
          >
            {rising ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
            {Math.abs(delta.percent).toFixed(1)}
            %
          </span>
        )}
      </div>

      <p className="mt-4 text-[12.5px] font-medium text-muted-foreground">{props.label}</p>
      <p className="mt-0.5 text-[25px] leading-tight font-semibold tracking-[-0.02em] tabular-nums">
        {props.value}
      </p>
      {props.footnote && (
        <p className="mt-1 text-[11.5px] text-muted-foreground/85">{props.footnote}</p>
      )}
    </div>
  );
};
