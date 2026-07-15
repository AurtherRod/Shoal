import { Component, type ReactNode, type ErrorInfo } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error("ErrorBoundary caught:", error, errorInfo);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-bg-primary p-4">
          <div className="text-center max-w-md">
            <h1 className="text-2xl font-bold text-content-primary mb-2">
              Something went wrong
            </h1>
            <p className="text-content-secondary mb-6">
              An unexpected error occurred. Please reload the page.
            </p>
            <button
              onClick={this.handleReload}
              className="px-6 py-2.5 rounded-lg bg-gradient-to-r from-violet-600 to-blue-500 text-white font-medium hover:opacity-90 transition-opacity"
            >
              Reload
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
