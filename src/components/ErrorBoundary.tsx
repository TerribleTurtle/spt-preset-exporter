import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  readonly children: ReactNode;
}

interface ErrorBoundaryState {
  readonly hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled workbench error:', error, info.componentStack);
  }

  public override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-6 text-[var(--text-primary)]">
          <div
            role="alert"
            className="w-full max-w-md space-y-3 rounded-xl border border-[var(--danger-border)] bg-[var(--bg-panel)] p-6"
          >
            <h1 className="text-base font-semibold text-[var(--danger-text)]">
              Something went wrong while rendering this profile
            </h1>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Your file stays local in your browser. Reset the workbench to load another SPT profile
              JSON file.
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false });
              }}
              className="btn-press inline-flex min-h-[40px] items-center rounded-md bg-[var(--accent-amber)] px-4 py-2 text-xs font-semibold text-[var(--accent-amber-ink)] hover:bg-[var(--accent-amber-hover)]"
            >
              Reset Workbench
            </button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
