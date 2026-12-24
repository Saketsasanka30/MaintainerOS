import { useEffect, useRef, useState } from 'react';
import { Github } from 'lucide-react';
import { isTrustedOAuthOrigin } from '../lib/oauthOrigin.ts';
import type { GitHubStatus } from '../types.ts';

interface GitHubConnectButtonProps {
  status: GitHubStatus | null;
  onChanged: () => void;
}

export function GitHubConnectButton({ status, onChanged }: GitHubConnectButtonProps) {
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        onChanged();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(event.data.error || 'GitHub authorization failed.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onChanged]);

  const handleConnect = async () => {
    setError(null);
    setConnecting(true);
    try {
      const response = await fetch('/api/auth/url', { credentials: 'include' });
      const data = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !data.url) {
        setConnecting(false);
        setError(
          data.error ||
            'GitHub OAuth is not configured yet. Configure GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets.',
        );
        return;
      }

      const popup = window.open(data.url, 'oauth_popup', 'width=600,height=700');
      if (!popup) {
        setConnecting(false);
        setError('Please allow popups for this site to connect GitHub.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        try {
          const statusRes = await fetch('/api/auth/status', { credentials: 'include' });
          if (statusRes.ok) {
            const st = (await statusRes.json()) as { connected: boolean };
            if (st.connected) onChanged();
          }
        } catch {
          // Ignore transient polling failure on manual close
        }
      }, 500);
    } catch (err) {
      setConnecting(false);
      setError(err instanceof Error ? err.message : 'Unable to start GitHub OAuth flow.');
    }
  };

  const handleDisconnect = async () => {
    setError(null);
    try {
      const res = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) {
        setError('Failed to disconnect GitHub session.');
        return;
      }
      onChanged();
    } catch {
      setError('Failed to disconnect GitHub session.');
    }
  };

  if (status?.connected) {
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {status.avatarUrl ? (
              <img
                src={status.avatarUrl}
                alt={status.login || 'GitHub user'}
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-full border border-[#1E2638]"
              />
            ) : (
              <Github className="h-5 w-5 text-[#E6EBF5]" aria-hidden="true" />
            )}
            <div className="text-sm">
              <p className="font-medium text-[#E6EBF5]">Connected as {status.login}</p>
              <p className="text-xs text-[#93A0B8]">Scopes: {status.scope || 'read:user public_repo'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDisconnect}
            className="rounded-md border border-[#1E2638] bg-[#141925] px-4 py-2 text-xs font-medium text-[#E6EBF5] hover:border-rose-500/50 hover:text-rose-300 transition-colors cursor-pointer"
          >
            Disconnect GitHub
          </button>
        </div>
        {error && <p role="alert" className="text-xs text-rose-400">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleConnect}
        disabled={connecting}
        className="inline-flex items-center gap-2 rounded-md bg-[#6366F1] px-4 py-2 text-sm font-medium text-white hover:bg-[#5558E6] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Github className="h-4 w-4" aria-hidden="true" />
        <span>{connecting ? 'Waiting for GitHub...' : 'Connect GitHub'}</span>
      </button>
      {error && <p role="alert" className="text-xs text-amber-300">{error}</p>}
    </div>
  );
}
