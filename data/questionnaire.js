// Post-condition questionnaire.
// LIKERT: 7-point agreement items written for this study.
// SUS: System Usability Scale (Brooke, 1996), standard 10 items, 5-point.

export const LIKERT = [
  { id: 'readability', text: 'The text was easy to read in every posture.' },
  { id: 'comfort', text: 'I could read comfortably without straining my eyes or changing how I sat.' },
  { id: 'distraction', text: 'Changes to the text distracted me from reading.' },
  { id: 'lostPlace', text: 'I lost my place in the text while reading.' },
  { id: 'control', text: 'I felt in control of how the text looked.' },
];
export const LIKERT_POINTS = 7;
export const LIKERT_ANCHORS = ['Strongly disagree', 'Strongly agree'];

export const SUS = [
  'I think that I would like to use this system frequently.',
  'I found the system unnecessarily complex.',
  'I thought the system was easy to use.',
  'I think that I would need the support of a technical person to be able to use this system.',
  'I found the various functions in this system were well integrated.',
  'I thought there was too much inconsistency in this system.',
  'I would imagine that most people would learn to use this system very quickly.',
  'I found the system very cumbersome to use.',
  'I felt very confident using the system.',
  'I needed to learn a lot of things before I could get going with this system.',
];

// Standard SUS scoring: odd items contribute (x − 1), even items (5 − x);
// the sum is multiplied by 2.5 to give 0–100.
export function susScore(responses) {
  if (responses.length !== 10 || responses.some((x) => !(x >= 1 && x <= 5))) return null;
  const sum = responses.reduce((acc, x, i) => acc + (i % 2 === 0 ? x - 1 : 5 - x), 0);
  return sum * 2.5;
}
