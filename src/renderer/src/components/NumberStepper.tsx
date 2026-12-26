import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent } from 'react'
import { MinusIcon, PlusIcon } from './icons'

interface NumberStepperProps {
  id: string
  value: number
  min: number
  max: number
  unit: string
  ariaLabel: string
  onChange: (value: number) => void
}

export function NumberStepper({
  id,
  value,
  min,
  max,
  unit,
  ariaLabel,
  onChange,
}: NumberStepperProps) {
  const [draft, setDraft] = useState(String(value))
  // A ref avoids re-rendering on focus, which would otherwise disturb a text selection
  // made immediately after the input receives focus.
  const focusedRef = useRef(false)

  useEffect(() => {
    if (!focusedRef.current) setDraft(String(value))
  }, [value])

  const clamp = (next: number) => Math.min(max, Math.max(min, next))

  const commit = (raw: string) => {
    const parsed = Number.parseInt(raw, 10)
    if (!Number.isFinite(parsed)) {
      setDraft(String(value))
      return
    }

    const next = clamp(parsed)
    setDraft(String(next))
    if (next !== value) onChange(next)
  }

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const digits = event.target.value.replace(/\D/g, '').slice(0, 3)
    setDraft(digits)

    // Valid values save immediately; out-of-range drafts are clamped on blur.
    if (digits !== '') {
      const parsed = Number.parseInt(digits, 10)
      if (parsed >= min && parsed <= max) onChange(parsed)
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') event.currentTarget.blur()
  }

  const stepBy = (delta: number) => {
    const next = clamp(value + delta)
    setDraft(String(next))
    if (next !== value) onChange(next)
  }

  return (
    <div className="stepper">
      <button
        type="button"
        className="stepper__button"
        aria-label={`减少${ariaLabel}`}
        disabled={value <= min}
        onClick={() => stepBy(-1)}
      >
        <MinusIcon />
      </button>
      <input
        id={id}
        className="stepper__input"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={3}
        value={draft}
        aria-label={ariaLabel}
        onChange={handleChange}
        onFocus={() => {
          focusedRef.current = true
        }}
        onBlur={(event) => {
          focusedRef.current = false
          commit(event.target.value)
        }}
        onKeyDown={handleKeyDown}
      />
      <button
        type="button"
        className="stepper__button"
        aria-label={`增加${ariaLabel}`}
        disabled={value >= max}
        onClick={() => stepBy(1)}
      >
        <PlusIcon />
      </button>
      <span className="stepper__unit" aria-hidden="true">
        {unit}
      </span>
    </div>
  )
}
