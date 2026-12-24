// The words of the older agent settings (how long, how detailed, which tone), beside the names they are kept under. Apart
// from constants.js, which every page's first load holds: only the panels that list them read these.
export const AI_WORDS = Object.freeze({
  layoutStrategy: {
    mindmap: {
      name: 'mindmap',
      display: 'Mind Map',
      description:
        'Engage the unicorns: Provide a concept you would like automagically mind-mapped',
    },
    url: {
      name: 'url',
      display: 'URL to Diagram',
      description: 'Engage the unicorns: Turn a URL into a diagram',
    },
  },
  wordsPerNode: {
    5: {
      display: '5 words',
      description: 'Leave lots to the imagination',
    },
    15: {
      display: '15 words',
      description: 'Provide a brief level of detail',
    },
    25: {
      display: '25 words',
      description: 'Provide a moderate level of detail',
    },
    35: {
      display: '35 words',
      description: 'Provide a comprehensive level of detail',
    },
    45: {
      display: '45 words',
      description: 'Provide a throrough level of detail',
    },
    55: {
      display: '55 words',
      description: 'Provide a meticulous level of detail',
    },
    65: {
      display: '65 words',
      description: 'Provide a exhaustive level of detail',
    },
  },
  levelOfDetail: {
    1: {
      display: 'Minimal',
      description: 'Provide a minimal level of detail',
    },
    2: { display: 'Basic', description: 'Digs in a little more' },
    3: {
      display: 'Moderate',
      description: 'Moderately deep information',
    },
    4: {
      display: 'Comprehensive',
      description: 'A pretty deep understanding',
    },
    5: {
      display: 'Thorough',
      description: 'Attempting to cover all the information',
    },
    6: {
      display: 'Meticulous',
      description: 'OCD Much? Here you go.',
    },
    7: {
      display: 'Exhaustive',
      description: 'OK. This is the best we can do.',
    },
  },
  tone: {
    neutral: {
      name: 'neutral',
      display: 'Neutral',
      description:
        'A straightforward and factual tone, without any particular emotional connotation.',
    },
    informative: {
      name: 'informative',
      display: 'Informative',
      description:
        'A helpful and explanatory tone, geared towards conveying information clearly and accurately.',
    },
    playful: {
      name: 'playful',
      display: 'Playful',
      description:
        'A lighthearted and whimsical tone, aimed at making the conversation more fun and enjoyable.',
    },
    enthusiastic: {
      name: 'enthusiastic',
      display: 'Enthusiastic',
      description:
        'A tone of excitement and enthusiasm, designed to convey a sense of energy and positivity.',
    },
    satirical: {
      name: 'satirical',
      display: 'Satirical',
      description:
        'A tone that satirizes the subject matter as "legitimate".',
    },
    cynical: {
      name: 'cynical',
      display: 'Cynical',
      description:
        'A tone that expresses skepticism and doubt, often with a touch of irony or sarcasm.',
    },
    empathetic: {
      name: 'empathetic',
      display: 'Empathetic',
      description:
        "A tone that conveys understanding and compassion, geared towards acknowledging the emotions and concerns of the person you're speaking with.",
    },
    philosophical: {
      name: 'philosophical',
      display: 'Philosophical',
      description:
        'A tone that explores abstract ideas and concepts, often with a contemplative and reflective quality.',
    },
    witty: {
      name: 'witty',
      display: 'Witty',
      description:
        'A tone that uses clever wordplay and humor to make a point or lighten the mood.',
    },
    confident: {
      name: 'confident',
      display: 'Confident',
      description:
        'A tone that conveys certainty and authority, designed to inspire trust and confidence in your ideas.',
    },
    creative: {
      name: 'creative',
      display: 'Creative',
      description:
        'A tone that encourages experimentation and innovation, geared towards exploring new and unconventional ideas.',
    },
  },
})
