import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('UI error', error, info.componentStack);
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ padding: '4rem 1.5rem', maxWidth: 560, margin: '0 auto' }}>
        <div className="alert alert--danger" role="alert">
          <div className="alert__body">
            <div className="alert__title">This page failed to render</div>
            <p>An unexpected error occurred. Reload the page; if it keeps happening, contact PARTLINK support.</p>
            <p className="code" style={{ marginTop: 8 }}>{this.state.error.message}</p>
            <button type="button" className="btn btn--sm" style={{ marginTop: 12 }} onClick={() => window.location.reload()}>
              Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
