import { useRef } from 'react'
import { PHASE_NAMES } from '@shared/labels'
import type { TimerPhase } from '@shared/types'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { SwapIcon } from './icons'

interface ConfirmDialogProps {
  currentPhase: TimerPhase
  nextPhase: TimerPhase
  onCancel: () => void
  onConfirm: () => void
}

export function ConfirmDialog({
  currentPhase,
  nextPhase,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useFocusTrap<HTMLDivElement>(true, cancelRef)

  return (
    <div className="modal-backdrop modal-backdrop--center">
      <div
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-description"
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="confirm-dialog__icon" aria-hidden="true">
          <SwapIcon />
        </div>
        <h2 id="confirm-title" className="confirm-dialog__title">
          切换到{PHASE_NAMES[nextPhase]}？
        </h2>
        <p id="confirm-description" className="confirm-dialog__text">
          当前“{PHASE_NAMES[currentPhase]}”尚未完成。切换后本轮进度不会保留，也不会计入今日统计。
        </p>
        <div className="confirm-dialog__actions">
          <button ref={cancelRef} type="button" className="soft-button" onClick={onCancel}>
            取消
          </button>
          <button
            type="button"
            className="primary-button primary-button--compact"
            onClick={onConfirm}
          >
            切换阶段
          </button>
        </div>
      </div>
    </div>
  )
}
