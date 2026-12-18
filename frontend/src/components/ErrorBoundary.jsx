import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Component } from 'react';
import { Button } from './Button.jsx';
import { ThemeToggle } from './ThemeToggle.jsx';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="relative flex min-h-screen items-center justify-center bg-canvas p-6">
          <div className="absolute top-4 right-4">
            <ThemeToggle />
          </div>
          <main className="w-full max-w-md rounded-xl border border-line bg-surface p-7 text-center shadow-sm">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-danger-ink dark:bg-red-950/60">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="text-[18px] font-semibold text-ink">
              Something went wrong
            </h1>
            <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">
              {this.state.message}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <Button variant="secondary" onClick={() => window.location.reload()}>
                <RefreshCw className="h-3.5 w-3.5" />
                Reload
              </Button>
              <Button onClick={() => window.location.assign('/')}>Go to home</Button>
            </div>
          </main>
        </div>
      );
    }

    return this.props.children;
  }
}
