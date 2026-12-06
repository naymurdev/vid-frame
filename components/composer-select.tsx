'use client'

import { Select } from '@base-ui/react/select'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowDown01Icon, Tick02Icon } from '@hugeicons/core-free-icons'

type Option = { value: string; label: string }
type Props = {
  label: string
  value: string
  options: readonly Option[]
  onValueChange: (value: string) => void
  disabled?: boolean
  compactLabel?: string
}

export const intervalOptions: Option[] = [
  ...['0.1','0.25','0.5','1','2','5'].map(value => ({ value, label: 'Every ' + value + 's' })),
]
export const formatOptions: Option[] = [
  { value: 'image/png', label: 'PNG' },
  { value: 'image/jpeg', label: 'JPEG' },
  { value: 'image/webp', label: 'WebP' }
]

export function ComposerSelect({ label, value, options, onValueChange, disabled, compactLabel }: Props) {
  const selectedLabel = options.find(option => option.value === value)?.label ?? value
  return <Select.Root<string> value={value} disabled={disabled}
    onValueChange={next => { if (next !== null) onValueChange(next) }}>
    <Select.Trigger className="composer-select-trigger" aria-label={label}>
      <Select.Value>{compactLabel ? <>
        <span className="composer-full-label">{selectedLabel}</span>
        <span className="composer-compact-label">{compactLabel}</span>
      </> : selectedLabel}</Select.Value>
      <Select.Icon className="composer-select-chevron"><HugeiconsIcon icon={ArrowDown01Icon} size={18} strokeWidth={1.8} aria-hidden="true"/></Select.Icon>
    </Select.Trigger>
    <Select.Portal>
      <Select.Positioner className="composer-select-positioner" side="top" align="start" sideOffset={8} alignItemWithTrigger={false}>
        <Select.Popup className="composer-select-popup">
          <Select.List className="composer-select-list">
            {options.map(option => <Select.Item key={option.value} value={option.value} className="composer-select-item">
              <Select.ItemText>{option.label}</Select.ItemText>
              <Select.ItemIndicator className="composer-select-indicator">
                <HugeiconsIcon icon={Tick02Icon} size={18} strokeWidth={1.8} aria-hidden="true"/>
              </Select.ItemIndicator>
            </Select.Item>)}
          </Select.List>
        </Select.Popup>
      </Select.Positioner>
    </Select.Portal>
  </Select.Root>
}
