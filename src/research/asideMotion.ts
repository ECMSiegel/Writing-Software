import { spacePx } from "../motion";

export function asideHidden(): Keyframe {
  return { transform: `translateX(${spacePx(4)}px)`, opacity: 0 };
}

export function cardHidden(): Keyframe {
  return { transform: `translateY(-${spacePx(2)}px)`, opacity: 0 };
}
