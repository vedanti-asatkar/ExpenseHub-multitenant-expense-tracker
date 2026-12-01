import { cn } from '@/utils/Helpers';

/**
 * The ExpenseHub star mark, inlined so the dark sidebar can render it on a
 * tinted tile without shipping a second image or fighting the raster logo.
 * The path data is the same mark used by the marketing logo SVG.
 */
export const BrandMark = (props: { className?: string }) => (
  <span
    className={cn(
      'inline-flex size-8 shrink-0 items-center justify-center rounded-[9px]',
      'bg-gradient-to-b from-[#2b2b30] to-[#131316] ring-1 ring-white/12',
      props.className,
    )}
  >
    <svg viewBox="0 0 30 30" className="size-[19px]" aria-hidden="true" focusable="false">
      <path
        fill="#ffffff"
        d="M10.75 8.245a6.57 6.57 0 0 1-4.931 4.93.94.94 0 0 0-.745.915v1.82a.935.935 0 0 0 1.1.92 10.1 10.1 0 0 0 4.013-1.667 10.3 10.3 0 0 0 2.55-2.55 10.1 10.1 0 0 0 1.772-4.744.332.332 0 0 0-.33-.369h-2.515a.94.94 0 0 0-.915.745Zm4.74 13.887a.33.33 0 0 0 .33.368h2.515a.94.94 0 0 0 .915-.745 6.56 6.56 0 0 1 4.93-4.93.94.94 0 0 0 .745-.915v-1.82a.935.935 0 0 0-1.098-.921 10.1 10.1 0 0 0-4.014 1.668 10.3 10.3 0 0 0-2.55 2.549 10.15 10.15 0 0 0-1.772 4.746Z"
      />
      <path
        fill="#ffffff"
        d="M18.335 7.5H15.82a.332.332 0 0 0-.33.369c.185 1.75.814 3.37 1.772 4.743a10.3 10.3 0 0 0 2.55 2.551 10.1 10.1 0 0 0 4.015 1.668.935.935 0 0 0 1.098-.921v-1.82a.94.94 0 0 0-.744-.915 6.57 6.57 0 0 1-4.93-4.93.94.94 0 0 0-.916-.745m-5.597 9.886a10.25 10.25 0 0 0-6.565-4.217.935.935 0 0 0-1.099.921v1.82c0 .443.313.817.745.915a6.56 6.56 0 0 1 4.93 4.93.94.94 0 0 0 .916.745h2.516a.33.33 0 0 0 .328-.368 10.15 10.15 0 0 0-1.771-4.746"
      />
    </svg>
  </span>
);
