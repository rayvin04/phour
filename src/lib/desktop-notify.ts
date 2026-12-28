import type { Task } from '@/types/phour'

export type NotificationStatus = 'granted' | 'denied' | 'default' | 'unsupported'

export function getNotificationPermission(): NotificationStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  return Notification.permission as NotificationStatus
}

export async function requestDesktopNotificationPermission(): Promise<NotificationStatus> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  if (Notification.permission === 'granted') return 'granted'
  try {
    const res = await Notification.requestPermission()
    return res as NotificationStatus
  } catch {
    return 'denied'
  }
}

export function sendDesktopNotification(title: string, body: string): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false
  if (Notification.permission !== 'granted') return false
  try {
    new Notification(title, {
      body,
      silent: false,
    })
    return true
  } catch {
    return false
  }
}

/**
 * Returns open tasks scheduled for today whose dueTime matches the current HH:MM
 * and have not yet fired in `firedKeys`.
 */
export function findDueTaskReminders(
  tasks: Task[],
  todayIso: string,
  nowHHMM: string,
  firedKeys: Set<string>,
): { key: string; task: Task }[] {
  const due: { key: string; task: Task }[] = []
  for (const t of tasks) {
    if (t.archived || t.completed) continue
    if (t.dueDate !== todayIso || !t.dueTime) continue
    if (t.dueTime.slice(0, 5) !== nowHHMM) continue
    const key = `${t.id}::${todayIso}::${nowHHMM}`
    if (!firedKeys.has(key)) {
      due.push({ key, task: t })
    }
  }
  return due
}
