'use client'

import NumberFlow from '@number-flow/react'
import { HugeiconsIcon } from '@hugeicons/react'
import { Film01Icon } from '@hugeicons/core-free-icons'

const SLOTS = 5

export function ExtractionProgress({done, total, label = 'Extracting frames'}: {done: number; total: number; label?: string}) {
  const filled = Math.floor(done * SLOTS / total)
  return <div className="extraction-progress" role="progressbar" aria-label={label} aria-valuemin={0}
    aria-valuemax={total} aria-valuenow={done} aria-valuetext={done + ' of ' + total + ' frames'}>
    <div className="progress-slots" aria-hidden="true">
      {Array.from({length: SLOTS}, (_, index) =>
        <span className="progress-slot" key={index} data-complete={index < filled || undefined}>
          {index < filled && <HugeiconsIcon icon={Film01Icon} size={40} strokeWidth={2} />}
        </span>
      )}
    </div>
    <div className="progress-count" aria-hidden="true"><NumberFlow value={done} suffix={' / ' + total}/></div>
  </div>
}
