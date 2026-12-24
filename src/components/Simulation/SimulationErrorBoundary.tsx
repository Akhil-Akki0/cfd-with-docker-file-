/**
 * Error Boundary to prevent a single component crash from blanking the entire
 * simulation page. Catches render errors and shows a recovery UI instead of a
 * blank screen.
 */
import React, { Component, ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class SimulationErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(_error: Error): ErrorBoundaryState {
    return { hasError: true, error: _error, errorInfo: null };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    this.setState({ errorInfo });
    console.error('[SimulationErrorBoundary] Caught error:', error, errorInfo);
  }

  reset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="flex-1 flex flex-col items-center justify-center p-8 bg-[#FEF2F2] border border-[#FECACA] rounded-2xl text-center"
        >
          <div className="text-[#991B1B] font-bold text-lg mb-2">
            Simulation Display Error
          </div>
          <div className="text-[#78350F] text-sm mb-4 max-w-md">
            {this.state.error?.message || 'An unexpected error occurred while rendering the simulation results.'}
          </div>
          <button
            onClick={this.reset}
            className="bg-[#0284C7] hover:bg-[#0369A1] text-white px-6 py-2 rounded-lg text-sm font-bold shadow-xs transition-colors"
          >
            Try Again
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
