import React from 'react'
import Stack from '@mui/material/Stack'
import Chip from '@mui/material/Chip'
import Box from '@mui/material/Box'
import { topicChips } from './catalogCopy.mjs'

/** All, then each topic that holds a course: choosing one shows that topic's courses (choosing it again, or All, shows every shelf). */
export default function TopicChips({ topics, value, onChange }) {
  return (
    <Stack direction="row" spacing={1} role="group" aria-label="Topic" sx={{ flexWrap: 'wrap', rowGap: 1, flex: 1 }}>
      {topicChips(topics).map((chip) => {
        const on = value === chip.slug
        return (
          <Chip
            key={chip.slug ?? 'all'}
            label={Number.isInteger(chip.count) ? <><span>{chip.label}</span><Box component="span" sx={{ ml: 0.75, opacity: 0.7 }}>{chip.count}</Box></> : chip.label}
            aria-label={Number.isInteger(chip.count) ? `${chip.label}, ${chip.count} ${chip.count === 1 ? 'course' : 'courses'}` : chip.label}
            data-course-topic={chip.slug ?? 'all'}
            clickable
            color={on ? 'primary' : 'default'}
            variant={on ? 'filled' : 'outlined'}
            aria-pressed={on}
            onClick={() => onChange(on && chip.slug ? null : chip.slug)}
          />
        )
      })}
    </Stack>
  )
}
