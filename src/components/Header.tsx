import React from 'react';
import {BrandLogo} from './BrandLogo';
import {PWAInstallButton} from './PWAInstallButton';

interface HeaderProps {
  isOnline: boolean;
  isSyncingCloud?: boolean;
  isAdminOpen: boolean;
  onExitAdmin: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  isOnline,
  isSyncingCloud = false,
  isAdminOpen,
  onExitAdmin,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-white/15 bg-[#050505]/90 text-white backdrop-blur-md">
      {/* Subtle luminous hairline along the bottom edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent"
      />
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6 sm:py-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <BrandLogo className="h-10 w-10 shrink-0 sm:h-11 sm:w-11" />
          <h1 className="font-display truncate text-lg font-bold tracking-tight text-white sm:text-2xl">
            Central Técnica
          </h1>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div
            role="status"
            aria-live="polite"
            data-testid="network-status"
            className="flex items-center gap-2.5 text-sm font-medium text-neutral-300 whitespace-nowrap"
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                !isOnline
                  ? 'border border-white/60 bg-transparent'
                  : isSyncingCloud
                    ? 'bg-white/75 shadow-[0_0_8px_rgba(255,255,255,0.85)]'
                    : 'bg-white shadow-[0_0_10px_rgba(255,255,255,0.95)]'
              }`}
            />
            <span className={!isOnline ? 'text-neutral-400' : 'text-white'}>
              {!isOnline
                ? 'Offline · Memória local'
                : isSyncingCloud
                  ? 'Sincronizando...'
                  : 'Online · Sincronizado'}
            </span>
          </div>

          <PWAInstallButton />

          {isAdminOpen && (
            <button
              type="button"
              onClick={onExitAdmin}
              className="electric-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0"
            >
              Voltar à Consulta
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
