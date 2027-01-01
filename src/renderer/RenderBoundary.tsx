import { Component, type ReactNode } from "react";
import { Button } from "../ui";

type RenderBoundaryProps = {
  /** Identifies the failed surface in the log. */
  name: string;
  /** A new value means new code (a hot-reloaded module), so a past failure is retried. */
  resetKey?: unknown;
  fallback: (error: unknown, retry: () => void) => ReactNode;
  children: ReactNode;
};

type RenderBoundaryState = { failure: { error: unknown } | null };

// React unmounts the whole root on an uncaught render error, which leaves the
// popover blank until the app is quit. Agent-authored code is expected to break
// while it is being written, so every surface it renders sits behind one of these.
export class RenderBoundary extends Component<RenderBoundaryProps, RenderBoundaryState> {
  state: RenderBoundaryState = { failure: null };

  static getDerivedStateFromError(error: unknown): RenderBoundaryState {
    return { failure: { error } };
  }

  componentDidCatch(error: unknown) {
    console.error(`[baby-menu] ${this.props.name} failed to render`, error);
  }

  componentDidUpdate(previous: RenderBoundaryProps) {
    if (previous.resetKey !== this.props.resetKey && this.state.failure) this.retry();
  }

  retry = () => this.setState({ failure: null });

  render() {
    return this.state.failure ? this.props.fallback(this.state.failure.error, this.retry) : this.props.children;
  }
}

// Calls an extension's plain `render()` as a component, so what it throws (and
// any hooks it uses) belong to the boundary around it rather than to the host.
export function RenderSlot({ render }: { render: () => ReactNode }) {
  return <>{render()}</>;
}

function errorMessage(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)) || "Unknown error";
}

type RenderFailureProps = {
  title: string;
  /** Set when the host already draws the title above this surface. */
  hideTitle?: boolean;
  error: unknown;
  retry: () => void;
};

export function RenderFailure({ title, hideTitle = false, error, retry }: RenderFailureProps) {
  return (
    <div role="alert" className="flex min-w-0 max-w-80 flex-col items-start gap-2 [overflow-wrap:anywhere]">
      {hideTitle ? null : <span className="text-xxs uppercase tracking-caps text-ink-label">{title}</span>}
      <span className="text-sm text-signal-danger">could not be displayed</span>
      <span className="text-xs text-ink-soft">{errorMessage(error)}</span>
      <Button size="sm" aria-label={`retry ${title}`} onClick={retry}>
        retry
      </Button>
    </div>
  );
}

// Last resort for a failure in the host's own UI: still a readable popover with a
// way out, never an empty window.
export function AppFailure({ error }: { error: unknown }) {
  return (
    <main className="app-shell" aria-label="baby_menu tray popover">
      <div role="alert" className="flex flex-col items-start gap-3 p-4">
        <span className="text-sm text-signal-danger">baby_menu hit an error</span>
        <span className="max-w-full text-xs text-ink-soft [overflow-wrap:anywhere]">{errorMessage(error)}</span>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => window.location.reload()}>
            reload
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void window.babyMenu?.app.quit()}>
            quit
          </Button>
        </div>
      </div>
    </main>
  );
}
