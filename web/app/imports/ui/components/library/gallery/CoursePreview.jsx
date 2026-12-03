import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import ButtonBase from '@mui/material/ButtonBase'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import LibraryStill from './LibraryStill'
import { coursePreviewFacts } from './galleryCopy.mjs'
import { STEP_KIND_WORDS } from '../../../../api/common/learn/course-model.mjs'

/**
 * A library course, read before starting it (Slatebox Learn): what it takes and earns, its path, and each step's slate
 * as a picture, walked with Back and Next ("Step 4 of 24"). Nothing is made: Start course (on the item page) makes the
 * person's own copy, where progress and the badge are kept. A check's answers are never in what the library sends.
 */
export default function CoursePreview({ item, content }) {
  const path = content?.course?.path || []
  const [at, setAt] = useState(0)
  if (!path.length) return null
  const step = path[Math.min(at, path.length - 1)]
  const slate = content.steps?.[step.stepId]?.slate
  const facts = coursePreviewFacts(content.course)
  return (
    <Box data-course-preview="">
      <Stack direction="row" spacing={1} sx={{ mb: 1, alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}>
        <Typography variant="body2" color="text.secondary">{facts.line}</Typography>
        {facts.badge && <Chip size="small" label={facts.badge} sx={{ bgcolor: content.course.badge?.color, color: '#fff' }} data-course-badge="" />}
      </Stack>
      <LibraryStill
        itemId={`${item.id}#${step.stepId}`}
        content={slate ? { kind: 'slate', slate } : null}
        title={step.title}
        label={`${STEP_KIND_WORDS[step.kind] || 'Step'}: ${step.title}`}
        height={{ xs: 260, sm: 380, md: 440 }}
        eager
      />
      <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: 'center' }}>
        <Button size="small" startIcon={<ArrowBackIcon />} disabled={at === 0} onClick={() => setAt(at - 1)} data-course-back="">Back</Button>
        <Typography variant="body2" sx={{ flex: 1, textAlign: 'center' }} data-course-place="">
          Step {at + 1} of {path.length} · {STEP_KIND_WORDS[step.kind]}: {step.title}
        </Typography>
        <Button size="small" endIcon={<ArrowForwardIcon />} disabled={at >= path.length - 1} onClick={() => setAt(at + 1)} data-course-next="">Next</Button>
      </Stack>
      <Typography id="course-path-heading" variant="h6" component="h2" sx={{ fontSize: '1rem', mt: 2.5, mb: 1 }}>The path</Typography>
      <Box component="ol" aria-labelledby="course-path-heading" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 0.25 }}>
        {path.map((own, i) => (
          <Box component="li" key={own.stepId} sx={{ pl: own.parentStepId ? 3 : 0 }}>
            <ButtonBase
              onClick={() => setAt(i)}
              aria-current={i === at ? 'step' : undefined}
              sx={{ width: '100%', justifyContent: 'flex-start', textAlign: 'left', px: 1, py: 0.5, borderRadius: 1, bgcolor: i === at ? 'action.selected' : 'transparent' }}
            >
              <Typography variant="body2">
                <Box component="span" sx={{ color: 'text.secondary', mr: 1 }}>{i + 1}.</Box>
                {own.title}
                <Box component="span" sx={{ color: 'text.secondary' }}>{` · ${STEP_KIND_WORDS[own.kind]}${own.required === false ? ', optional' : ''}`}</Box>
              </Typography>
            </ButtonBase>
          </Box>
        ))}
      </Box>
    </Box>
  )
}
