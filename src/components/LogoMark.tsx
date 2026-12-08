/** The logo: the two letters of the locked mark (logo/mark.svg), no tile and no words, in the text colour. */
const LOGO_PATHS = {
  w: "M205 754L335 267L495 754L651 754L811 267L941 754L1146 754L921 0L721 0L573 437L425 0L225 0L0 754Z",
  s: "M493 561Q461 587 429 599.5Q397 612 367 612Q329 612 305 594Q281 576 281 547Q281 527 293 514Q305 501 324.5 491.5Q344 482 368.5 475Q393 468 417 460Q513 428 557.5 374.5Q602 321 602 235Q602 177 582.5 130Q563 83 525.5 49.5Q488 16 433.5 -2.5Q379 -21 310 -21Q167 -21 45 64L129 222Q173 183 216 164Q259 145 301 145Q349 145 372.5 167Q396 189 396 217Q396 234 390 246.5Q384 259 370 269.5Q356 280 333.5 289Q311 298 279 309Q241 321 204.5 335.5Q168 350 139.5 374Q111 398 93.5 434.5Q76 471 76 527Q76 583 94.5 628.5Q113 674 146.5 706.5Q180 739 228.5 757Q277 775 337 775Q393 775 454 759.5Q515 744 571 714Z",
};
export function LogoMark({ height = 24 }: { height?: number }) {
  return (
    <svg className="brand-mark" viewBox="192 268.32 640.3 488.21" height={height} aria-hidden="true" focusable="false">
      <g transform="translate(192.00 582.94) scale(0.41727)" fill="currentColor">
        <path transform="translate(0 0) rotate(0) skewX(0) scale(1 -1)" d={LOGO_PATHS.w} />
        <path transform="translate(752 395) rotate(0) skewX(-16.5) scale(1 -1)" d={LOGO_PATHS.s} />
      </g>
    </svg>
  );
}
