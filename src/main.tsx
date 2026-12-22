import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import './styles/scrollbar.css';

document.addEventListener('contextmenu', (e) => {
  e.preventDefault();
});

class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('SkyFOV render error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 24, fontFamily: 'sans-serif', color: '#0f172a', background: '#eef2f8', minHeight: '100vh' }}>
          <h2 style={{ margin: '0 0 8px' }}>SkyFOV encountered an error</h2>
          <pre style={{ background: '#fff', padding: 12, borderRadius: 8, overflow: 'auto', fontSize: 12 }}>
            {this.state.error.message}
          </pre>
          <button
            type="button"
            onClick={() => {
              localStorage.clear();
              window.location.href = window.location.pathname;
            }}
            style={{ marginTop: 12, padding: '8px 14px', borderRadius: 6, background: '#1d4ed8', color: '#fff', border: 'none', cursor: 'pointer' }}
          >
            Reset Saved Data &amp; Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
