import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import BrandMark from '../components/BrandMark';
import { api } from '../lib/api';

export default function JoinGroupPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState({ status: 'loading', message: '', groupId: null });

  useEffect(() => {
    if (!token) return;
    api
      .acceptInvitation(token)
      .then((res) => {
        setState({
          status: 'success',
          message: res.message || `Joined ${res.group_name}!`,
          groupId: res.group_id,
        });
      })
      .catch((err) => {
        setState({
          status: 'error',
          message: err.message || 'This invitation link is invalid or expired.',
          groupId: null,
        });
      });
  }, [token]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 dark:bg-navy-950">
      <div className="slate-card w-full max-w-md p-8 text-center">
        <div className="mb-6 flex justify-center">
          <BrandMark size={38} />
        </div>
        {state.status === 'loading' && (
          <>
            <div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
            <p className="mt-4 text-sm text-slate-500">Validating group invitation...</p>
          </>
        )}
        {state.status === 'success' && (
          <>
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <h1 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">
              Welcome to the group!
            </h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{state.message}</p>
            <button
              onClick={() => navigate(`/groups/${state.groupId}`)}
              className="btn-primary mt-6 w-full"
            >
              Go to Group
            </button>
          </>
        )}
        {state.status === 'error' && (
          <>
            <XCircle className="mx-auto h-12 w-12 text-rose-500" />
            <h1 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">
              Invitation Unavailable
            </h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{state.message}</p>
            <Link to="/groups" className="btn-secondary mt-6 w-full">
              Back to Groups
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
