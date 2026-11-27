import React, {useState} from 'react';
import {Eye, EyeOff, Lock, X} from 'lucide-react';
import {verifyOfflinePasscode} from '../utils/storage';

interface AdminPasswordModalProps {
  isOpen: boolean;
  isOnline: boolean;
  onClose: () => void;
  onAuthenticated: (token: string | null) => void;
}

export const AdminPasswordModal: React.FC<AdminPasswordModalProps> = ({
  isOpen,
  isOnline,
  onClose,
  onAuthenticated,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isChecking, setIsChecking] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const candidate = password.trim();
    if (!candidate) {
      setError('Digite a senha para acessar o Painel do Desenhista.');
      return;
    }

    setIsChecking(true);
    try {
      if (isOnline) {
        try {
          const res = await fetch('/api/admin/verify', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({password: candidate}),
          });
          if (res.ok) {
            const data = (await res.json()) as {token?: string};
            setPassword('');
            onAuthenticated(data.token ?? null);
            return;
          }
          if (res.status === 401 || res.status === 400) {
            const data = (await res.json().catch(() => ({}))) as {error?: string};
            setError(data.error || 'Senha incorreta. Tente novamente.');
            return;
          }
        } catch {
          // Network request failed while nominally online -> fallback to offline hash check
        }
      }

      const validOffline = await verifyOfflinePasscode(candidate);
      if (validOffline) {
        setPassword('');
        onAuthenticated(null);
      } else {
        setError('Senha incorreta. Tente novamente.');
      }
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-title"
    >
      <div className="electric-surface w-full max-w-md overflow-hidden rounded-xl shadow-[0_0_48px_-8px_rgba(255,255,255,0.2)]">
        <div className="flex items-center justify-between border-b border-white/12 bg-white/[0.03] px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <Lock className="h-5 w-5 text-white" aria-hidden="true" />
            <h2 id="admin-login-title" className="font-display text-xl font-bold">
              Painel do Desenhista
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de senha"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-neutral-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          <p className="text-base leading-relaxed text-neutral-300">
            Área restrita para cadastrar, editar e sincronizar os diagramas técnicos.
          </p>

          <div>
            <label
              htmlFor="admin-password-input"
              className="block text-sm font-semibold text-neutral-200"
            >
              Senha de Acesso
            </label>
            <div className="relative mt-2">
              <input
                id="admin-password-input"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
                autoFocus
                autoComplete="current-password"
                placeholder="Digite a senha..."
                className="min-h-[52px] w-full rounded-lg border border-white/20 bg-black/70 px-4 pr-14 text-lg font-medium text-white placeholder:text-neutral-500 focus:border-white focus:shadow-[0_0_20px_-4px_rgba(255,255,255,0.3)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                className="absolute right-1.5 top-1/2 inline-flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-lg text-neutral-400 hover:bg-white/10 hover:text-white"
              >
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-white/40 bg-white/[0.08] px-4 py-3 text-sm font-semibold text-white"
            >
              {error}
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="submit"
              disabled={isChecking}
              className="electric-btn-primary min-h-[52px] flex-1 rounded-lg px-5 py-3 text-base font-bold disabled:opacity-50"
            >
              {isChecking ? 'Verificando...' : 'Entrar no Painel'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="electric-btn-secondary min-h-[52px] rounded-lg px-5 py-3 text-base font-semibold"
            >
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
