import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Loader2, AlertCircle } from 'lucide-react';
import { AmbientSpotlight } from '@/components/AmbientSpotlight';
import { api } from '@/lib/api';

export function JoinPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    api.post(`/join/${token}`)
      .then((res) => navigate(`/boards/${res.data.id}`, { replace: true }))
      .catch((err) => setError(err?.response?.data?.error || 'Share link is invalid, expired, or revoked.'));
  }, [token, navigate]);

  return (
    <AmbientSpotlight className="flex min-h-screen items-center justify-center p-6">
      <div className="glass-panel max-w-md rounded-2xl p-6 text-center">
        {error ? (
          <>
            <AlertCircle className="mx-auto h-10 w-10 text-rose-400" />
            <h1 className="mt-3 font-display text-lg font-bold text-white">Unable to Join Board</h1>
            <p className="mt-1 text-xs text-slate-300">{error}</p>
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Return to Studio
            </button>
          </>
        ) : (
          <>
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-indigo-400" />
            <p className="mt-3 text-sm text-slate-200">Joining shared board…</p>
          </>
        )}
      </div>
    </AmbientSpotlight>
  );
}

