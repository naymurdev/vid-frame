'use client'

import { Select } from '@base-ui/react/select'

type Option = { value: string; label: string }
type Props = {
  label: string
  value: string
  options: readonly Option[]
  onValueChange: (value: string) => void
  disabled?: boolean
}

export const intervalOptions: Option[] = [
  ...['0.1','0.25','0.5','1','2','5'].map(value => ({ value, label: 'Every ' + value + 's' })),
  { value: 'frame', label: 'Frame step' }
]
export const formatOptions: Option[] = [
  { value: 'image/png', label: 'PNG' },
  { value: 'image/jpeg', label: 'JPEG' },
  { value: 'image/webp', label: 'WebP' }
]

function Chevron() {
  return <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
}

export function ComposerSelect({ label, value, options, onValueChange, disabled }: Props) {
  return <Select.Root<string> value={value} disabled={disabled}
    onValueChange={next => { if (next !== null) onValueChange(next) }}>
    <Select.Trigger className="composer-select-trigger" aria-label={label}>
      <Select.Value>{options.find(option => option.value === value)?.label ?? value}</Select.Value>
      <Select.Icon className="composer-select-chevron"><Chevron/></Select.Icon>
    </Select.Trigger>
    <Select.Portal>
      <Select.Positioner className="composer-select-positioner" side="top" align="start" sideOffset={8} alignItemWithTrigger={false}>
        <Select.Popup className="composer-select-popup">
          <Select.List className="composer-select-list">
            {options.map(option => <Select.Item key={option.value} value={option.value} className="composer-select-item">
              <Select.ItemText>{option.label}</Select.ItemText>
              <Select.ItemIndicator className="composer-select-indicator">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3 8 3 3 7-7"/></svg>
              </Select.ItemIndicator>
            </Select.Item>)}
          </Select.List>
        </Select.Popup>
      </Select.Positioner>
    </Select.Portal>
  </Select.Root>
}
