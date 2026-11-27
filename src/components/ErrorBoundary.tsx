import React from 'react';
import {AlertTriangle, RotateCcw} from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  {children: React.ReactNode},
  ErrorBoundaryState
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, errorMessage: ''};
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Erro inesperado no aplicativo.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('ErrorBoundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#050505] p-6 text-white">
          <div className="electric-surface w-full max-w-lg rounded-xl p-6 shadow-[0_0_40px_-8px_rgba(255,255,255,0.16)]">
            <div className="flex items-center gap-3 text-white">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h1 className="font-display text-2xl font-bold text-white">Algo deu errado</h1>
            </div>
            <p className="mt-3 text-base leading-relaxed text-neutral-300">
              Ocorreu uma falha temporária ao carregar os dados. Os diagramas salvos offline
              continuam seguros na memória do aparelho.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="electric-btn-primary mt-6 inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-lg px-5 py-3 text-base font-bold"
            >
              <RotateCcw className="h-5 w-5" />
              <span>Recarregar</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
