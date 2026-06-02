/**
 * ErrorBoundary Component
 * Catches React errors and displays graceful fallback UI
 * Prevents entire dashboard from crashing during incidents
 */

import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    // Log error for monitoring (can integrate with Sentry, DataDog, etc.)
    console.error('🚨 ErrorBoundary caught an error:', {
      error: error.toString(),
      componentStack: errorInfo.componentStack,
      timestamp: new Date().toISOString()
    });

    this.setState({ errorInfo });

    // In a real app, send to error tracking service:
    // captureException(error, {
    //   contexts: { react: errorInfo },
    //   level: 'error'
    // });
  }

  handleReset = (): void => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null
    });
    // Optionally reload page
    // window.location.reload();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-slate-900 border border-red-900 rounded-2xl p-6 shadow-2xl">
            {/* Header */}
            <div className="flex items-center gap-3 mb-4">
              <div className="bg-red-950/30 p-2 rounded-lg">
                <AlertTriangle className="text-red-500" size={24} />
              </div>
              <div>
                <h2 className="text-lg font-bold text-red-400">Dashboard Error</h2>
                <p className="text-xs text-slate-400 mt-0.5">An unexpected error occurred</p>
              </div>
            </div>

            {/* Error Message */}
            <div className="bg-red-950/20 border border-red-900/40 rounded-lg p-3 mb-4">
              <p className="text-sm text-red-300 font-medium">
                {this.state.error?.message || 'An unknown error occurred'}
              </p>
            </div>

            {/* Development Error Details */}
            {import.meta.env.DEV && this.state.errorInfo && (
              <details className="mb-4 p-3 bg-slate-950 rounded border border-slate-800 text-xs text-slate-300 font-mono whitespace-pre-wrap break-words max-h-48 overflow-auto">
                <summary className="cursor-pointer font-bold text-slate-400 hover:text-slate-200 mb-2">
                  📋 Error Stack (Dev Only)
                </summary>
                <div className="text-[10px] text-slate-400">
                  {this.state.error?.toString()}
                  {'\n\n'}
                  {this.state.errorInfo.componentStack}
                </div>
              </details>
            )}

            {/* Suggestions */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 mb-4 text-xs text-slate-400 space-y-1">
              <p className="font-semibold text-slate-300">Try these steps:</p>
              <ul className="list-disc list-inside space-y-1 text-slate-400">
                <li>Click "Try Again" to recover</li>
                <li>Refresh the page if error persists</li>
                <li>Check backend API is running</li>
                <li>Contact support if issue continues</li>
              </ul>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-2">
              <button
                onClick={this.handleReset}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg transition-all active:scale-[0.98]"
              >
                <RefreshCw size={16} />
                Try Again
              </button>
              <button
                onClick={() => window.location.reload()}
                className="flex-1 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-lg transition-all active:scale-[0.98]"
              >
                Reload
              </button>
            </div>

            {/* Footer */}
            <p className="text-xs text-slate-600 mt-4 text-center border-t border-slate-800 pt-4">
              If this error persists, please contact your system administrator.
            </p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
