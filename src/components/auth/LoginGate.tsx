import React, { useState } from 'react';
import { Lock, LogIn } from 'lucide-react';
import { getProviderStatus } from '../../services/authService';

interface DemoAccountOption {
  id: string;
  label: string;
  roleDesc: string;
}

interface LoginGateProps {
  boardName: string;
  demoOptions: DemoAccountOption[];
  onLoginAs: (memberId: string) => void;
}

export const LoginGate: React.FC<LoginGateProps> = ({
  boardName,
  demoOptions,
  onLoginAs,
}) => {
  const [selectedId, setSelectedId] = useState<string>(demoOptions[0]?.id ?? 'm-1');
  const provider = getProviderStatus();

  return (
    <div className="app-outer">
      <main className="app-shell" style={{ justifyContent: 'center' }}>
        <section className="auth-gate-card" aria-labelledby="login-gate-heading">
          <div>
            <h1
              id="login-gate-heading"
              style={{ margin: 0, fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em' }}
            >
              {boardName}
            </h1>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              컴팩트 주간 일정 · 취합 워크스페이스
            </span>
          </div>

          <div
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-light)',
              borderRadius: 'var(--radius-sm)',
              padding: '10px 12px',
              fontSize: 12,
              color: 'var(--text-secondary)',
              display: 'flex',
              gap: 8,
              alignItems: 'flex-start',
            }}
          >
            <Lock size={15} style={{ flexShrink: 0, marginTop: 2, color: 'var(--primary)' }} />
            <span>등록된 멤버 계정으로 로그인한 뒤 일정과 취합 보드를 확인할 수 있습니다.</span>
          </div>

          {!provider.isCloudConfigured && (
            <div className="form-field">
              <label htmlFor="demo-account-select" className="form-label">
                테스트 계정 선택
              </label>
              <select
                id="demo-account-select"
                className="select-field"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                {demoOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} — {opt.roleDesc}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            id="btn-google-login"
            type="button"
            className="google-oauth-btn"
            onClick={() => onLoginAs(selectedId)}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.54-5.17 3.54-8.97z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            <span>Google 계정으로 시작하기</span>
            <LogIn size={14} style={{ color: 'var(--text-muted)' }} />
          </button>

          <div style={{ fontSize: 11, color: 'var(--text-faint)', textAlign: 'center' }}>
            {provider.label}
          </div>
        </section>
      </main>
    </div>
  );
};
