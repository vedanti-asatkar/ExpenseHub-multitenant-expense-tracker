const COLORS = ['#3b82f6', '#14b8a6', '#f59e0b', '#8b5cf6', '#f43f5e', '#94a3b8'];

/**
 * Category split as a donut. Values are pre-aggregated by SQL and passed in
 * already ordered, so this component only does geometry.
 */
export const CategoryDonut = (props: {
  slices: { label: string; value: number; formatted: string }[];
  totalFormatted: string;
  totalLabel: string;
  emptyLabel: string;
}) => {
  const radius = 62;
  const stroke = 20;
  const circumference = 2 * Math.PI * radius;
  const total = props.slices.reduce((sum, slice) => sum + slice.value, 0);

  let offset = 0;

  return (
    <div className="flex flex-col items-center">
      {props.slices.length === 0
        ? (
            <div className="flex h-[168px] items-center justify-center text-center text-[12.5px] text-muted-foreground">
              {props.emptyLabel}
            </div>
          )
        : (
            <div className="relative">
              <svg
                viewBox="0 0 160 160"
                className="size-[172px] -rotate-90"
                role="img"
                aria-label="Spending by category"
              >
                <circle
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke="#f1f4f8"
                  strokeWidth={stroke}
                />
                {props.slices.map((slice, index) => {
                  const fraction = total > 0 ? slice.value / total : 0;
                  const length = fraction * circumference;
                  const dash = `${Math.max(length - 2, 0)} ${circumference}`;
                  const element = (
                    <circle
                      key={slice.label}
                      cx="80"
                      cy="80"
                      r={radius}
                      fill="none"
                      stroke={COLORS[index % COLORS.length]}
                      strokeWidth={stroke}
                      strokeDasharray={dash}
                      strokeDashoffset={-offset}
                      strokeLinecap="butt"
                      className="transition-opacity hover:opacity-85"
                    >
                      <title>{`${slice.label}: ${slice.formatted}`}</title>
                    </circle>
                  );
                  offset += length;

                  return element;
                })}
              </svg>

              <div className="
                pointer-events-none absolute inset-0 flex flex-col items-center justify-center
              "
              >
                <span className="text-[10.5px] font-medium text-muted-foreground">
                  {props.totalLabel}
                </span>
                <span className="text-[15px] font-semibold tracking-[-0.01em] tabular-nums">
                  {props.totalFormatted}
                </span>
              </div>
            </div>
          )}

      {props.slices.length > 0 && (
        <ul className="mt-4 flex w-full flex-wrap justify-center gap-x-5 gap-y-2">
          {props.slices.map((slice, index) => (
            <li key={slice.label} className="flex items-center gap-1.5">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: COLORS[index % COLORS.length] }}
                aria-hidden="true"
              />
              <span className="text-[11.5px] font-medium text-muted-foreground">
                {slice.label}
              </span>
              <span className="text-[11.5px] font-semibold tabular-nums">
                {total > 0 ? Math.round((slice.value / total) * 100) : 0}
                %
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
