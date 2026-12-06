import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";

import { Button } from "./Button";
import styles from "./ErrorBoundary.module.css";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { error: null };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("GlassBox Web OS UI error", error, info);
  }

  private readonly handleReload = (): void => {
    window.location.reload();
  };

  public render(): ReactNode {
    if (this.state.error) {
      return (
        <main className={styles.fallback} role="alert">
          <div className={styles.card}>
            <p className={styles.eyebrow}>GlassBox Web OS</p>
            <h1 className={styles.title}>The shell hit an unexpected error.</h1>
            <p className={styles.message}>
              The simulation stopped before it could damage its state. Reload to start a clean
              session.
            </p>
            <pre className={styles.detail}>{this.state.error.message}</pre>
            <Button variant="primary" onClick={this.handleReload}>
              Reload application
            </Button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
