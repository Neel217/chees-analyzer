import { Component } from 'react';

/** Keeps one broken page (or a failed lazy chunk after a deploy / lost connection) from blanking the whole app. */
export class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    console.error(error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const chunk = /dynamically imported module|Loading chunk|Importing a module script failed/i.test(String(this.state.error?.message));
    return (
      <main className="page">
        <h1 className="page-title">{chunk ? "Couldn't load this page" : 'Something went wrong'}</h1>
        <p className="muted">{chunk ? 'The connection dropped or the app was updated. Reload to get the latest version.' : 'This page hit an unexpected error. Your saved games and training data are safe.'}</p>
        <div className="row wrap">
          <button className="btn primary" type="button" onClick={() => window.location.reload()}>Reload</button>
          <button className="btn" type="button" onClick={() => this.setState({ error: null })}>Try again</button>
        </div>
      </main>
    );
  }
}
