import React from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import CourseCard from './CourseCard'

/**
 * One shelf of the catalog: its title and line, "See all" (the shelf as a grid of every course on it), and its courses
 * in a row that scrolls sideways. children: cards of another kind (Continue learning, Badges earned) instead of courses.
 */
export default function Shelf({ id, title, line = '', courses = [], onSeeAll = null, children = null, cardWidth = 280 }) {
  const headingId = `shelf-${String(id).replace(/[^a-z0-9-]/gi, '-')}`
  return (
    <Box component="section" aria-labelledby={headingId} data-course-shelf={id} sx={{ mb: 4 }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 2, mb: 1.5 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="h5" component="h2" id={headingId} sx={{ fontSize: '1.3rem' }}>{title}</Typography>
          {line && <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>{line}</Typography>}
        </Box>
        {onSeeAll && <Button size="small" onClick={onSeeAll} data-course-shelf-all={id} aria-label={`See all: ${title}`}>See all</Button>}
      </Box>
      <Box role="list" sx={{ display: 'flex', gap: 2, overflowX: 'auto', pb: 1, scrollSnapType: 'x proximity', '& > *': { scrollSnapAlign: 'start' } }}>
        {children || courses.map((course) => (
          <Box role="listitem" key={course.id} sx={{ width: cardWidth, flexShrink: 0 }}><CourseCard course={course} width={cardWidth} /></Box>
        ))}
      </Box>
    </Box>
  );
}
