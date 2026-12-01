import type { DetailedHTMLProps, HTMLAttributes } from 'react';

// Framer's animated number ticker is emitted as a custom element.
// Declared here so JSX type-checking accepts it without an `any` cast at each use.
declare module 'react' {
  namespace JSX {
    type IntrinsicElements = {
      'number-flow-react': DetailedHTMLProps<
        HTMLAttributes<HTMLElement>,
        HTMLElement
      >;
    };
  }
}
