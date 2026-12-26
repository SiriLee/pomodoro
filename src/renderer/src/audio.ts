import type { TimerPhase } from '@shared/types'

let audioContext: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!audioContext) {
    try {
      audioContext = new AudioContext()
    } catch (error) {
      console.warn('Web Audio is not available', error)
      return null
    }
  }
  return audioContext
}

const CHIMES: Record<'focus' | 'break', number[]> = {
  // Ascending C-major arpeggio when focus is done; descending when a break ends.
  focus: [523.25, 659.25, 783.99, 1046.5],
  break: [783.99, 659.25, 523.25],
}

/**
 * Plays a soft, synthesized bell-like arpeggio. Generating the sound avoids shipping
 * binary audio assets and keeps the chime identical on every machine. The main process
 * allows autoplay so tray-started timers can still finish with a sound.
 */
export function playCompletionChime(completedPhase: TimerPhase): void {
  const context = getAudioContext()
  if (!context) return

  try {
    if (context.state === 'suspended') void context.resume()

    const notes = completedPhase === 'focus' ? CHIMES.focus : CHIMES.break
    const startAt = context.currentTime + 0.04
    const spacing = completedPhase === 'focus' ? 0.14 : 0.18
    const noteLength = 0.72

    notes.forEach((frequency, index) => {
      const start = startAt + index * spacing
      const end = start + noteLength

      const voiceGain = context.createGain()
      voiceGain.gain.setValueAtTime(0.0001, start)
      voiceGain.gain.exponentialRampToValueAtTime(0.075, start + 0.025)
      voiceGain.gain.exponentialRampToValueAtTime(0.0001, end)
      voiceGain.connect(context.destination)

      const fundamental = context.createOscillator()
      fundamental.type = 'sine'
      fundamental.frequency.setValueAtTime(frequency, start)
      fundamental.connect(voiceGain)
      fundamental.start(start)
      fundamental.stop(end + 0.05)

      // A quiet octave above adds a glassy sparkle without making the chime harsh.
      const shimmerGain = context.createGain()
      shimmerGain.gain.setValueAtTime(0.18, start)
      shimmerGain.connect(voiceGain)

      const shimmer = context.createOscillator()
      shimmer.type = 'triangle'
      shimmer.frequency.setValueAtTime(frequency * 2, start)
      shimmer.connect(shimmerGain)
      shimmer.start(start)
      shimmer.stop(end + 0.05)
    })
  } catch (error) {
    console.warn('Unable to play the completion chime', error)
  }
}
