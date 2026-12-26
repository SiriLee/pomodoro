import type { ReactNode, SVGProps } from 'react'

export type IconProps = SVGProps<SVGSVGElement>

function Icon({ children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  )
}

export function PlayIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path
        d="M8 5.6v12.8a.9.9 0 0 0 1.38.76l10-6.4a.9.9 0 0 0 0-1.52l-10-6.4A.9.9 0 0 0 8 5.6Z"
        fill="currentColor"
        stroke="none"
      />
    </Icon>
  )
}

export function PauseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="6.6" y="5" width="3.9" height="14" rx="1.3" fill="currentColor" stroke="none" />
      <rect x="13.5" y="5" width="3.9" height="14" rx="1.3" fill="currentColor" stroke="none" />
    </Icon>
  )
}

export function ResetIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </Icon>
  )
}

export function SkipIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 5.4 13.2 12 5 18.6Z" fill="currentColor" stroke="none" />
      <path d="M18.5 5.5v13" />
    </Icon>
  )
}

export function SettingsIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 7h7.4M16.6 7H20M4 12h2.4M11.6 12H20M4 17h9.4M18.6 17H20" />
      <circle cx="14" cy="7" r="2.2" />
      <circle cx="9" cy="12" r="2.2" />
      <circle cx="16" cy="17" r="2.2" />
    </Icon>
  )
}

export function MinusIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 12h12" />
    </Icon>
  )
}

export function PlusIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 6v12M6 12h12" />
    </Icon>
  )
}

export function CloseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />
    </Icon>
  )
}

export function CheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m5 12.6 4.2 4.2L19 7" />
    </Icon>
  )
}

export function LockIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2.5" />
      <path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" />
      <circle cx="12" cy="15.2" r="1" fill="currentColor" stroke="none" />
    </Icon>
  )
}

export function SwapIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4" />
    </Icon>
  )
}

export function CompactIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3.2" y="4.5" width="17.6" height="15" rx="3" />
      <rect x="12.2" y="11.8" width="5.6" height="4.6" rx="1.3" fill="currentColor" stroke="none" />
    </Icon>
  )
}

export function ExpandIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 4H4v5M15 4h5v5M20 15v5h-5M4 15v5h5" />
    </Icon>
  )
}
