import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('App ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      const displayMsg = this.state.message;

      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAF7] p-6">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-[#DCE4DA] p-8">
            <h2 className="text-xl font-bold text-[#111B14]">Something went wrong</h2>
            <p className="mt-3 text-sm text-[#4A5D50] leading-relaxed break-words">{displayMsg}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="mt-6 min-h-[48px] px-5 py-2.5 rounded-xl bg-[#15663A] text-white text-sm font-semibold hover:bg-[#11522E] transition-colors"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
