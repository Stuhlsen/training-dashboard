import { Component, type ReactNode } from "react";

interface SceneBoundaryProps {
  onFail: () => void;
  children: ReactNode;
}

/** Fängt ab, was beim Laden oder Zeichnen der 3D-Szene schiefgeht. */
export class SceneBoundary extends Component<SceneBoundaryProps, { hasFailed: boolean }> {
  state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  componentDidCatch() {
    this.props.onFail();
  }

  render() {
    return this.state.hasFailed ? null : this.props.children;
  }
}
