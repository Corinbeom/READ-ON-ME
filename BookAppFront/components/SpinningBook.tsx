import type { ReactNode } from 'react';
import type { BookCovers } from '@/src/utils/bookShape';

export type SpinningBookProps = { covers?: BookCovers | null; title: string; height: number; children: ReactNode };

/** CSS 3D는 웹에서만 쓸 수 있어, 앱에서는 받은 표지를 그대로 보여 준다. */
export default function SpinningBook({ children }: SpinningBookProps) {
  return <>{children}</>;
}
