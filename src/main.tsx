import { Component, type ErrorInfo, type ReactNode, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { phourApi } from './lib/phour-bridge'
import { applyTheme } from './lib/theme'
import './styles/tokens.css'
import './styles/app.css'

// Set default theme immediately before first React paint to prevent logo/surface flash
applyTheme('dark', 'violet')

interface ErrorBoundaryState {
  hasError: boolean
  message: string
}

class WindowErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' }

  static getDerivedStateFromError(err: Error): ErrorBoundaryState {
    return { hasError: true, message: err.message || 'Unexpected rendering error' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Phour window crashed:', error, info)
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return (
      <div
        style={{
          height: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: 20,
          background: '#0B1018',
          color: '#F1EEE8',
          fontFamily: "'Geist', sans-serif",
          textAlign: 'center',
        }}
      >
        <strong style={{ fontSize: 14 }}>Something went wrong in this window</strong>
        <span style={{ fontSize: 12, color: '#A7AAB8', maxWidth: 280 }}>
          {this.state.message}
        </span>
        <button
          type="button"
          onClick={() => void phourApi.closeWindow()}
          style={{
            marginTop: 6,
            height: 32,
            padding: '0 14px',
            borderRadius: 8,
            border: '1px solid rgba(255,255,255,0.16)',
            background: '#171E2B',
            color: '#F1EEE8',
            fontSize: 12.5,
            cursor: 'pointer',
          }}
        >
          Close Window
        </button>
      </div>
    )
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WindowErrorBoundary>
      <App />
    </WindowErrorBoundary>
  </StrictMode>,
)
