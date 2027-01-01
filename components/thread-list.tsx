/** The stretch of thread between two knots: strands that twist and meet again. */
export function Fibre() {
  return (
    <svg
      viewBox="0 0 36 100"
      preserveAspectRatio="none"
      aria-hidden
      fill="none"
      className="stream absolute left-0 top-4 h-full w-9"
    >
      {[0, 1, 2, 3, 4].map((i) => {
        const x = 14 + i * 2
        const swing = 26 - i * 4
        return (
          <path
            key={i}
            d={`M${x},0 C${swing},28 ${36 - swing},72 ${x},100`}
            vectorEffect="non-scaling-stroke"
            strokeWidth={1.3}
            style={{ stroke: `var(--stream-${(i % 3) + 1})`, opacity: 0.95 - i * 0.12 }}
          />
        )
      })}
    </svg>
  )
}
