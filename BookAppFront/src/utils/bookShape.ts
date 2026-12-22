export type BookCovers = { front: string; side: string; back: string };
export type ImageSize = { width: number; height: number };
export type BookShape = { width: number; height: number; thickness: number };

export const RESTING_ANGLE = 35;
const PLACEHOLDER: ImageSize = { width: 280, height: 400 };

/** 예스24의 "이미지 준비중" 그림과 크기가 같으면 진짜 표지인지 한 번 더 확인해야 한다. */
export const mayBePlaceholder = ({ width, height }: ImageSize) =>
  width === PLACEHOLDER.width && height === PLACEHOLDER.height;

/** 예스24의 두께 값은 20mm로만 적힌 책이 많아, 책등 사진의 비율로 두께를 정한다. 책 모양이 아니면 null. */
export function bookShape(front: ImageSize, side: ImageSize, back: ImageSize, height: number): BookShape | null {
  if ([front, side, back].some(size => !(size.width > 0 && size.height > 0))) return null;
  const ratio = front.width / front.height;
  const sideRatio = side.width / side.height;
  const backRatio = back.width / back.height;
  if (ratio < 0.5 || ratio > 1.1 || sideRatio > 0.4 || Math.abs(backRatio - ratio) > 0.15) return null;
  return { width: Math.round(height * ratio), height, thickness: Math.max(4, Math.round(height * sideRatio)) };
}

export const showsBack = (angle: number) => Math.cos(angle * Math.PI / 180) < 0;

/** 지금 각도에서 가장 가까운, 앞표지가 보이는 자리. */
export const restingAngle = (angle: number) => Math.round((angle - RESTING_ANGLE) / 360) * 360 + RESTING_ANGLE;

/** 앞이 보이면 뒤로, 뒤가 보이면 앞으로. 늘 같은 방향으로 넘긴다. */
export function flippedAngle(angle: number) {
  const front = restingAngle(angle);
  if (!showsBack(angle)) return front + 180;
  return front > angle ? front : front + 360;
}
