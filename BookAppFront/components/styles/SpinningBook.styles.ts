import type { CSSProperties } from 'react';
import type { BookShape } from '@/src/utils/bookShape';

export const spinningBookStyles = {
  // 세로로 밀면 화면이 스크롤되고, 가로로 밀 때만 책이 돈다.
  stage: { perspective: 900, touchAction: 'pan-y', userSelect: 'none', WebkitUserSelect: 'none', WebkitTapHighlightColor: 'transparent' },
  body: { position: 'relative', width: '100%', height: '100%', transformStyle: 'preserve-3d' },
} satisfies Record<string, CSSProperties>;

const face: CSSProperties = { position: 'absolute', top: 0, height: '100%', backfaceVisibility: 'hidden', pointerEvents: 'none' };

export function faceStyles({ width, thickness }: BookShape) {
  const edge: CSSProperties = { ...face, left: (width - thickness) / 2, width: thickness };
  return {
    front: { ...face, left: 0, width, transform: `translateZ(${thickness / 2}px)` },
    back: { ...face, left: 0, width, transform: `rotateY(180deg) translateZ(${thickness / 2}px)` },
    side: { ...edge, transform: `rotateY(-90deg) translateZ(${width / 2}px)` },
    pages: { ...edge, transform: `rotateY(90deg) translateZ(${width / 2}px)`,
      background: 'repeating-linear-gradient(90deg, #f3ecdd 0 1px, #ddd3bf 1px 2px)' },
  } satisfies Record<string, CSSProperties>;
}
