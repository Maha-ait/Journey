const STUDY_PROFILE_KEY = 'study-profile-v1';
const STUDY_PROGRESS_KEY = 'study-progress-v1';

const studyGoals = [
  { id: 'intuition', label: 'Build intuition', detail: 'Connect what you read with real situations.' },
  { id: 'exam', label: 'Prepare for an exam', detail: 'Short, targeted recall and practice.' },
  { id: 'course', label: 'Finish a course', detail: 'Work through every lab in a steady order.' },
  { id: 'curiosity', label: 'Follow curiosity', detail: 'Jump between the topics that interest you.' },
];

const studyTimes = [5, 10, 15, 30];

const studySpacing = [
  { id: 'light', label: 'Light', detail: '1 day, then 3, 7, 14 days.' },
  { id: 'standard', label: 'Standard', detail: '10 minutes, then 1, 3, 7, 14, 30 days.' },
  { id: 'intensive', label: 'Intensive', detail: '1 minute, 10 minutes, then 1, 2, 4, 8 days.' },
  { id: 'automatic', label: 'Automatic', detail: 'Adapt the next review to your recall history.' },
];

function readStudyProfile() {
  try {
    const value = JSON.parse(localStorage.getItem(STUDY_PROFILE_KEY));
    return value && typeof value.name === 'string' && value.name.trim() ? value : null;
  } catch {
    return null;
  }
}

function saveStudyProfile(profile) {
  try { localStorage.setItem(STUDY_PROFILE_KEY, JSON.stringify(profile)); }
  catch { /* The profile still works for this session. */ }
}

function clearStudyProfile() {
  try { localStorage.removeItem(STUDY_PROFILE_KEY); }
  catch { /* Nothing else to clear. */ }
}

function clearLessonProgress() {
  try { localStorage.removeItem(STUDY_PROGRESS_KEY); }
  catch { /* Nothing else to clear. */ }
}

function studyGoalLabel(id) {
  return studyGoals.find(goal => goal.id === id)?.label || 'Build intuition';
}

function studyProfileSummary(profile) {
  if (!profile) return '';
  return `${profile.name} · ${studyGoalLabel(profile.goal)} · ${profile.dailyMinutes || 10} min/day`;
}
