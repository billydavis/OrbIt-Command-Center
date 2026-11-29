import { useId } from "react";
import {
  SCREEN_SIZE,
  arcPath,
  cssColor,
  fontHeight,
  textAnchoring,
  type Drawing,
  type Shape,
} from "../../lib/drawing";

// A drawing as the orb would show it, on a round 240x240 screen. Lines are
// kept one pixel wide however small it's drawn, so a thumbnail still shows
// outlines. Text is approximate (see FONT_HEIGHTS in lib/drawing.ts).
export function DrawingView({ drawing, className }: { drawing: Drawing; className?: string }) {
  const clipId = useId();
  const half = SCREEN_SIZE / 2;
  return (
    <svg
      className={className}
      viewBox={`0 0 ${SCREEN_SIZE} ${SCREEN_SIZE}`}
      role="img"
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx={half} cy={half} r={half} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width={SCREEN_SIZE} height={SCREEN_SIZE} fill={cssColor(drawing.background, "#000")} />
        {drawing.shapes.map((shape, i) => (
          <ShapeView key={i} shape={shape} background={drawing.background} />
        ))}
      </g>
    </svg>
  );
}

export function ShapeView({ shape, background }: { shape: Shape; background: string }) {
  const color = cssColor(shape.color, "#fff");
  const stroke = { stroke: color, strokeWidth: 1, vectorEffect: "non-scaling-stroke" as const, fill: "none" };
  const paint = (filled: boolean | undefined) => (filled ? { fill: color } : stroke);

  switch (shape.type) {
    case "text": {
      const { anchor, baseline } = textAnchoring(shape.alignment);
      return (
        <text
          x={shape.x}
          y={shape.y}
          fill={color}
          fontSize={fontHeight(shape.font, shape.size)}
          fontFamily={shape.font === 7 ? "ui-monospace, monospace" : "system-ui, sans-serif"}
          fontWeight={600}
          textAnchor={anchor}
          dominantBaseline={baseline}
          // The board fills behind its text with the text's background; a
          // stroke in that colour stands in for it well enough here.
          stroke={shape.background ? cssColor(shape.background, cssColor(background, "#000")) : undefined}
          strokeWidth={shape.background ? 2 : undefined}
          paintOrder="stroke"
        >
          {shape.text}
        </text>
      );
    }
    case "line":
      return <line x1={shape.x} y1={shape.y} x2={shape.x2} y2={shape.y2} {...stroke} />;
    case "rectangle":
      return (
        <rect
          x={Math.min(shape.x, shape.x + shape.width)}
          y={Math.min(shape.y, shape.y + shape.height)}
          width={Math.abs(shape.width)}
          height={Math.abs(shape.height)}
          {...paint(shape.filled)}
        />
      );
    case "circle":
      return <circle cx={shape.x} cy={shape.y} r={Math.max(0, shape.radius)} {...paint(shape.filled)} />;
    case "triangle":
      return (
        <polygon
          points={`${shape.x},${shape.y} ${shape.x2},${shape.y2} ${shape.x3},${shape.y3}`}
          {...paint(shape.filled)}
        />
      );
    case "arc":
      return <path d={arcPath(shape)} fill={color} fillRule="evenodd" />;
  }
}
