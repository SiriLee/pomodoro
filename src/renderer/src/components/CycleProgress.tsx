interface CycleProgressProps {
  completed: number
  total: number
}

export function CycleProgress({ completed, total }: CycleProgressProps) {
  const filled = Math.min(total, Math.max(0, completed))
  const dots = Array.from({ length: total }, (_, index) => index < filled)

  return (
    <div className="cycle" role="group" aria-label={`本轮已完成 ${filled} 个番茄，共 ${total} 个`}>
      <span className="cycle__label" aria-hidden="true">
        本轮
      </span>
      <span className="cycle__dots" aria-hidden="true">
        {dots.map((isDone, index) => (
          <span key={index} className={`dot${isDone ? ' dot--done' : ''}`} />
        ))}
      </span>
      <span className="cycle__count" aria-hidden="true">
        {filled} / {total}
      </span>
    </div>
  )
}
