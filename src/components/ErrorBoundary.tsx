import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, LogOut, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  onSignOut?: () => Promise<void> | void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = 'An unexpected error occurred while loading your workspace.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed && parsed.error) {
        readable = `${parsed.error}${parsed.path ? ` (${parsed.operationType || 'access'} on ${parsed.path})` : ''}`;
      }
    } catch {
      if (error.message) readable = error.message;
    }
    return {
      hasError: true,
      message: readable,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('VyaparMantra Workspace ErrorBoundary:', error, info.componentStack);
  }

  handleRetry = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen w-full bg-[#F7F3FF] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-[#E5D9FF] bg-white p-6 text-center shadow-lg space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-[19px] font-bold text-[#171638]">Workspace Error</h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#5D577E]">
              {this.state.message}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#5425B8] px-4 py-2 text-[13.5px] font-semibold text-white hover:bg-[#461D9D]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Retry</span>
            </button>
            {this.props.onSignOut && (
              <button
                type="button"
                onClick={() => void this.props.onSignOut?.()}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#DFD2FF] bg-white px-4 py-2 text-[13.5px] font-semibold text-[#171638] hover:bg-[#FAF8FF]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
