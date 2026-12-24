import React from 'react';

interface Props {
  children: React.ReactNode;
  section: string;
}

export class RenderErrorBoundary extends React.Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error(`Unable to display ${this.props.section}`, error, info);
  }

  render() {
    if (this.state.failed) {
      return (
        <div role="alert" className="m-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-slate-900">
          <p className="font-semibold">Unable to display {this.props.section}.</p>
          <p className="text-sm">The display encountered an error. Details are available in the browser console.</p>
          <button type="button" className="mt-2 rounded bg-slate-800 px-3 py-1 text-white"
            onClick={() => this.setState({ failed: false })}>Retry display</button>
        </div>
      );
    }
    return this.props.children;
  }
}
