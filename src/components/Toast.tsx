import { AnimatePresence, m } from 'motion/react'

interface ToastProps {
  message: string | null
}

export function Toast({ message }: ToastProps) {
  return (
    <AnimatePresence>
      {message && (
        <m.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 6, scale: 0.98 }}
          transition={{ type: 'spring', bounce: 0, duration: 0.22 }}
          style={{
            position: 'fixed',
            right: 22,
            bottom: 20,
            zIndex: 280,
            padding: '10px 14px',
            borderRadius: 11,
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border-strong)',
            boxShadow: 'var(--shadow-pop)',
            color: 'var(--text-primary)',
            fontSize: 12.5,
            fontWeight: 500,
            pointerEvents: 'none',
          }}
        >
          {message}
        </m.div>
      )}
    </AnimatePresence>
  )
}
