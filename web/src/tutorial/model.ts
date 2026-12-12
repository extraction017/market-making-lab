export const tutorialLessons = [
  { id: 'markout', title: 'From quote to markout' },
  { id: 'queue', title: 'Price and queue priority' },
  { id: 'inventory', title: 'Inventory and risk' },
  { id: 'research', title: 'Test a trading rule' },
] as const

export type LessonId = typeof tutorialLessons[number]['id']
export type TutorialProgress =
  | { status: 'new' | 'exploring' | 'finished' }
  | { status: 'learning'; lesson: LessonId }

const storageKey = 'market-making-lab.tutorial.v1'

export function readTutorialProgress(): TutorialProgress {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (saved !== null && typeof saved === 'object' && 'status' in saved) {
      if (saved.status === 'exploring' || saved.status === 'finished') return { status: saved.status }
      if (saved.status === 'learning' && 'lesson' in saved) {
        const lesson = tutorialLessons.find(item => item.id === saved.lesson)
        if (lesson) return { status: 'learning', lesson: lesson.id }
      }
    }
  } catch {
    // The tutorial remains available when the browser blocks storage.
  }
  return { status: 'new' }
}

export function storeTutorialProgress(progress: TutorialProgress) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(progress))
  } catch {
    // The current tab still keeps progress in memory.
  }
}
