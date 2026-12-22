import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react';
import { type BookCovers, type BookShape, RESTING_ANGLE, bookShape, flippedAngle, mayBePlaceholder, restingAngle, showsBack } from '@/src/utils/bookShape';
import { faceStyles, spinningBookStyles as styles } from './styles/SpinningBook.styles';
import type { SpinningBookProps } from './SpinningBook';

const DEGREES_PER_PIXEL = 0.8;
const TAP_DISTANCE = 6;
const placeholderUrl = 'https://image.yes24.com/goods/0/BACK/L';
const turn = (angle: number) => `rotateY(${angle}deg)`;
const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function loadImage(src: string) {
  return new Promise<{ src: string; width: number; height: number }>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ src, width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = reject;
    image.src = src;
  });
}

const byteSize = async (url: string) => (await (await fetch(url)).blob()).size;

async function loadShape(covers: BookCovers, height: number) {
  const images = await Promise.all([covers.front, covers.side, covers.back].map(loadImage));
  const shape = bookShape(images[0], images[1], images[2], height);
  const doubtful = shape ? images.filter(mayBePlaceholder) : [];
  if (!doubtful.length) return shape;
  const [placeholder, ...sizes] = await Promise.all([placeholderUrl, ...doubtful.map(image => image.src)].map(byteSize));
  return sizes.includes(placeholder) ? null : shape;
}

export default function SpinningBook({ covers, title, height, children }: SpinningBookProps) {
  const [loaded, setLoaded] = useState<{ covers: BookCovers; shape: BookShape } | null>(null);

  useEffect(() => {
    if (!covers) return;
    let active = true;
    loadShape(covers, height)
      .then(shape => { if (active && shape) setLoaded({ covers, shape }); })
      .catch(() => { /* 이미지를 받지 못하면 표지만 보여 준다. */ });
    return () => { active = false; };
  }, [covers, height]);

  return covers && loaded?.covers === covers
    ? <Book key={covers.front} covers={covers} shape={loaded.shape} title={title} /> : <>{children}</>;
}

function Book({ covers, shape, title }: { covers: BookCovers; shape: BookShape; title: string }) {
  const body = useRef<HTMLDivElement>(null);
  const intro = useRef<Animation | null>(null);
  const drag = useRef<{ x: number; angle: number; moved: boolean } | null>(null);
  const [angle, setAngle] = useState(RESTING_ANGLE);
  const [dragging, setDragging] = useState(false);
  const faces = faceStyles(shape);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const animation = body.current?.animate(
      [{ transform: turn(0) }, { transform: turn(360 + RESTING_ANGLE) }],
      { duration: 2200, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' });
    intro.current = animation ?? null;
    return () => animation?.cancel();
  }, []);

  /** 도는 중에 잡으면 그 순간의 각도에서 이어서 돌린다. */
  const stopAt = () => {
    const matrix = new DOMMatrix(getComputedStyle(body.current!).transform);
    const visible = Math.atan2(-matrix.m13, matrix.m11) * 180 / Math.PI;
    intro.current?.cancel();
    return visible;
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const visible = stopAt();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, angle: visible, moved: false };
    setAngle(visible);
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    const distance = event.clientX - start.x;
    if (Math.abs(distance) > TAP_DISTANCE) start.moved = true;
    if (start.moved) setAngle(start.angle + distance * DEGREES_PER_PIXEL);
  };
  // 스크롤이 시작되면 pointercancel이 온다. 이때는 뒤집지 않고 제자리로 돌린다.
  const endDrag = (tapped: boolean) => {
    const start = drag.current;
    drag.current = null;
    setDragging(false);
    if (start && !start.moved) setAngle(tapped ? flippedAngle(start.angle) : restingAngle(start.angle));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -30, ArrowRight: 30 }[event.key];
    const flip = event.key === 'Enter' || event.key === ' ';
    if (!step && !flip) return;
    event.preventDefault();
    intro.current?.cancel();
    setAngle(current => step ? current + step : flippedAngle(current));
  };

  return (
    <div style={{ ...styles.stage, width: shape.width, height: shape.height, cursor: dragging ? 'grabbing' : 'grab' }}
      data-testid="spinning-book" role="button" tabIndex={0}
      aria-label={`${title} ${showsBack(angle) ? '뒤표지' : '앞표지'}. 눌러서 뒤집기, 좌우 화살표로 돌리기`}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => endDrag(true)}
      onPointerCancel={() => endDrag(false)} onKeyDown={onKeyDown}>
      <div ref={body} style={{ ...styles.body, transform: turn(angle),
        transition: dragging || prefersReducedMotion() ? 'none' : 'transform 600ms ease-out' }}>
        <img src={covers.front} alt="" draggable={false} style={faces.front} />
        <img src={covers.back} alt="" draggable={false} style={faces.back} />
        <img src={covers.side} alt="" draggable={false} style={faces.side} />
        <div style={faces.pages} />
      </div>
    </div>
  );
}
