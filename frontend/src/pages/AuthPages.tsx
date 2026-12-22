import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { ExtractMeLogo } from './LandingPage';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { refreshAuth } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.login({ email, password });
      await refreshAuth();
      navigate(res.user.onboarding_completed ? '/app' : '/onboarding');
    } catch (err: any) {
      setError(err.message || 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8F9FB] px-4 dark:bg-zinc-950">
      <div className="w-full max-w-sm rounded-lg border border-[#E4E4E7] bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <Link to="/" className="mb-6 flex items-center gap-2 font-semibold text-[#18181B] dark:text-white">
          <ExtractMeLogo className="w-6 h-6" />
          <span>ExtractMe</span>
        </Link>
        <h1 className="text-lg font-semibold">Sign in to your workspace</h1>
        <p className="mt-1 text-xs text-[#71717A] dark:text-zinc-400">Any document. Meaningful data.</p>

        {error && (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#DC2626] dark:border-red-900 dark:bg-red-950/40">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#18181B] dark:text-zinc-300">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none focus:border-[#166534] dark:border-zinc-700 dark:bg-zinc-950"
              placeholder="you@company.com"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#18181B] dark:text-zinc-300">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none focus:border-[#166534] dark:border-zinc-700 dark:bg-zinc-950"
              placeholder="••••••••"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-[#166534] py-2 text-sm font-medium text-white hover:bg-[#14532D] disabled:opacity-50"
          >
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
        <p className="mt-4 text-center text-xs text-[#71717A] dark:text-zinc-400">
          Don&apos;t have an account?{' '}
          <Link to="/register" className="font-medium text-[#166534] hover:underline dark:text-emerald-400">
            Create one
          </Link>
        </p>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const { refreshAuth } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.register({ full_name: fullName, email, password });
      await refreshAuth();
      navigate('/onboarding');
    } catch (err: any) {
      setError(err.message || 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8F9FB] px-4 dark:bg-zinc-950">
      <div className="w-full max-w-sm rounded-lg border border-[#E4E4E7] bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <Link to="/" className="mb-6 flex items-center gap-2 font-semibold text-[#18181B] dark:text-white">
          <ExtractMeLogo className="w-6 h-6" />
          <span>ExtractMe</span>
        </Link>
        <h1 className="text-lg font-semibold">Create your ExtractMe account</h1>
        <p className="mt-1 text-xs text-[#71717A] dark:text-zinc-400">
          The first registered user becomes the instance administrator.
        </p>

        {error && (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#DC2626] dark:border-red-900 dark:bg-red-950/40">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium">Full Name</label>
            <input
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none focus:border-[#166534] dark:border-zinc-700 dark:bg-zinc-950"
              placeholder="Alex Morgan"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Work Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none focus:border-[#166534] dark:border-zinc-700 dark:bg-zinc-950"
              placeholder="alex@company.com"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Password (min 8 characters)</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-2 text-sm outline-none focus:border-[#166534] dark:border-zinc-700 dark:bg-zinc-950"
              placeholder="••••••••"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-[#166534] py-2 text-sm font-medium text-white hover:bg-[#14532D] disabled:opacity-50"
          >
            {submitting ? 'Creating account...' : 'Create account'}
          </button>
        </form>
        <p className="mt-4 text-center text-xs text-[#71717A] dark:text-zinc-400">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-[#166534] hover:underline dark:text-emerald-400">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
};

export const OnboardingPage: React.FC = () => {
  const navigate = useNavigate();
  const { refreshAuth } = useAuth();
  const [docTypes, setDocTypes] = useState<string[]>(['Invoices']);
  const [industry, setIndustry] = useState('Finance & Accounting');
  const [volume, setVolume] = useState('500 - 5,000 / month');
  const [saving, setSaving] = useState(false);

  const toggleType = (t: string) => {
    setDocTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  };

  const submit = async (skipped: boolean) => {
    setSaving(true);
    try {
      await api.onboarding({ document_types: docTypes, industry, monthly_volume: volume, skipped });
      await refreshAuth();
      navigate('/app');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8F9FB] px-4 dark:bg-zinc-950">
      <div className="w-full max-w-lg rounded-lg border border-[#E4E4E7] bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold">
            <ExtractMeLogo className="w-6 h-6" />
            <span>Welcome to ExtractMe</span>
          </div>
          <button
            onClick={() => submit(true)}
            className="text-xs text-[#71717A] hover:text-[#18181B] dark:hover:text-white"
          >
            Skip onboarding
          </button>
        </div>

        <div className="mt-6 space-y-5">
          <div>
            <label className="block text-xs font-semibold">1. What type of documents do you process?</label>
            <div className="mt-2 flex flex-wrap gap-2">
              {['Invoices', 'Marksheets', 'Resumes', 'Receipts', 'Certificates', 'Admission Forms', 'Purchase Orders'].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => toggleType(t)}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
                    docTypes.includes(t)
                      ? 'border-[#166534] bg-[#F0FDF4] text-[#166534] dark:border-emerald-600 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'border-[#E4E4E7] text-[#71717A] dark:border-zinc-700'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold">2. What industry are you working in?</label>
            <select
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            >
              <option>Finance &amp; Accounting</option>
              <option>Education &amp; Universities</option>
              <option>Human Resources &amp; Recruiting</option>
              <option>Logistics &amp; Supply Chain</option>
              <option>Healthcare &amp; Administration</option>
              <option>Legal &amp; Compliance</option>
              <option>Other</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold">3. How many documents do you process monthly?</label>
            <select
              value={volume}
              onChange={(e) => setVolume(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-[#E4E4E7] bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            >
              <option>Under 500 / month</option>
              <option>500 - 5,000 / month</option>
              <option>5,000 - 50,000 / month</option>
              <option>50,000+ / month</option>
            </select>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <button
            onClick={() => submit(true)}
            className="rounded-md border border-[#E4E4E7] px-4 py-2 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            Skip
          </button>
          <button
            onClick={() => submit(false)}
            disabled={saving}
            className="rounded-md bg-[#166534] px-5 py-2 text-xs font-medium text-white hover:bg-[#14532D]"
          >
            {saving ? 'Saving...' : 'Continue to Workspace'}
          </button>
        </div>
      </div>
    </div>
  );
};
