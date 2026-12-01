'use client';

import {
  interactionDefinitions,
  motionDefinitions,
} from '@/components/Home/Home/Home.motion';
import { MotionRuntime } from '@/ui/MotionRuntime';

/**
 * Keeps the captured motion data inside the client bundle.
 *
 * Passing these maps as props from the server page serialises every keyframe
 * into the HTML document and the RSC payload. Importing them here keeps the
 * document small and lets the data live in a cacheable chunk.
 */
export function HomeRuntime() {
  return (
    <MotionRuntime
      definitions={motionDefinitions}
      interactions={interactionDefinitions}
    />
  );
}
