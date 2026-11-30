import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SrhLogo } from '../components/SrhLogo';
import { HOME_ROUTE } from '../types/models';

const Shell: React.FC<{ overline: string; title: string; intro: string; children: React.ReactNode }> = ({
  overline,
  title,
  intro,
  children,
}) => (
  <div className="min-h-screen bg-[#F5F4F3] text-[#575756] flex flex-col">
    <div className="h-1 w-full bg-gradient-to-r from-[#D54407] via-[#D54407] to-[#37484E] shrink-0" />
    <header className="bg-white h-[68px] px-4 sm:px-8 flex items-center shadow-[1px_1px_1px_1px_rgba(0,0,0,0.05)]">
      <Link to="/login" aria-label="Back to login">
        <SrhLogo variant="dark-text" subtitle="system" />
      </Link>
    </header>
    <main className="flex-1 flex items-start justify-center px-4 py-10">
      <div className="w-full max-w-[440px] bg-white rounded-[20px_20px_20px_0px] shadow-[0_24px_60px_rgba(0,0,0,0.15)] border border-[#DDDAD8] p-7 sm:p-9">
        <span className="srh-overline block mb-1.5">{overline}</span>
        <h1 className="font-srh-headline text-[28px] leading-[34px] font-bold text-[#171717]">{title}</h1>
        <p className="text-[15px] leading-[22px] text-[#575756] mt-1 mb-6">{intro}</p>
        {children}
      </div>
    </main>
  </div>
);

const Label: React.FC<{ id: string; children: React.ReactNode }> = ({ id, children }) => (
  <label htmlFor={id} className="text-[14px] leading-[20px] text-[#575756] mx-[10px] mb-[5px] inline-flex items-center">
    <span>{children}</span>
    <span className="text-[#D54407] ml-0.5 font-bold">*</span>
  </label>
);

const ErrorBox: React.FC<{ text: string }> = ({ text }) => (
  <div role="alert" className="mb-5 p-3.5 rounded-[10px] bg-red-50 border border-[#E60000]/40 flex items-start gap-2.5 text-[13px] text-[#B91C1C]">
    <AlertCircle className="w-4 h-4 text-[#E60000] shrink-0 mt-0.5" />
    <span>{text}</span>
  </div>
);

/** /forgot-password: asks for the SRH email and sends the reset link. */
export const ForgotPasswordPage: React.FC = () => {
  const { isLive, requestPasswordReset } = useApp();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!isLive) return <Navigate to="/login" replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await requestPasswordReset(email);
    setBusy(false);
    if (!res.ok) return setError(res.error || 'Could not send the email.');
    setNotice(res.message || 'Check your inbox.');
  };

  return (
    <Shell
      overline="mySRH Campus Portal • Password"
      title="Forgot your password?"
      intro="Enter your SRH email address. We will send you a link to choose a new password."
    >
      {notice ? (
        <div role="status" className="p-4 rounded-[10px] bg-green-50 border border-green-300 text-[14px] text-green-900">
          <p>{notice}</p>
          <p className="mt-2 text-[13px]">Open the link in this same browser.</p>
          <Link to="/login" className="inline-block mt-3 font-bold underline underline-offset-2">
            Back to log in
          </Link>
        </div>
      ) : (
        <>
          {error && <ErrorBox text={error} />}
          <form onSubmit={submit} className="space-y-4" noValidate>
            <div className="flex flex-col">
              <Label id="fp-email">SRH email address</Label>
              <input
                id="fp-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@srh-berlin.de"
                required
                className="srh-textinput"
              />
            </div>
            <button type="submit" disabled={busy} className="srh-btn-primary w-full cursor-pointer disabled:opacity-60">
              {busy ? 'Sending…' : 'Send reset link'}
            </button>
          </form>
          <p className="mt-5 text-[14px] text-center">
            <Link to="/login" className="font-bold text-[#171717] hover:text-[#C12D00] underline underline-offset-2">
              Back to log in
            </Link>
          </p>
        </>
      )}
    </Shell>
  );
};

/** /reset-password: the page the emailed link opens. The link signs the person in; here they pick a new password. */
export const ResetPasswordPage: React.FC = () => {
  const { isLive, ready, currentUser, updatePassword } = useApp();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!isLive) return <Navigate to="/login" replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirm) return setError('Passwords do not match.');
    setBusy(true);
    const res = await updatePassword(password);
    setBusy(false);
    if (!res.ok) return setError(res.error || 'Could not change the password.');
    navigate(HOME_ROUTE[currentUser!.role], { replace: true });
  };

  return (
    <Shell
      overline="mySRH Campus Portal • Password"
      title="Choose a new password"
      intro="Use at least 8 characters. You will be signed in afterwards."
    >
      {!ready ? (
        <p className="text-[14px]">Checking your link…</p>
      ) : !currentUser ? (
        <div role="alert" className="p-4 rounded-[10px] bg-red-50 border border-[#E60000]/40 text-[14px] text-[#B91C1C]">
          <p>This link is invalid or has expired. Reset links work once, for one hour, in the browser that requested them.</p>
          <Link to="/forgot-password" className="inline-block mt-3 font-bold underline underline-offset-2">
            Request a new link
          </Link>
        </div>
      ) : (
        <>
          {error && <ErrorBox text={error} />}
          <form onSubmit={submit} className="space-y-4" noValidate>
            <div className="flex flex-col">
              <Label id="rp-pass">New password</Label>
              <div className="relative">
                <input
                  id="rp-pass"
                  type={show ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="srh-textinput pr-12"
                />
                <button
                  type="button"
                  onClick={() => setShow(!show)}
                  className="absolute inset-y-0 right-0 px-4 flex items-center text-[#575756] hover:text-[#171717] cursor-pointer"
                  aria-label={show ? 'Hide password' : 'Show password'}
                >
                  {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div className="flex flex-col">
              <Label id="rp-confirm">Repeat new password</Label>
              <input
                id="rp-confirm"
                type={show ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
                className="srh-textinput"
              />
            </div>
            <button type="submit" disabled={busy} className="srh-btn-primary w-full cursor-pointer disabled:opacity-60">
              {busy ? 'Saving…' : 'Save new password'}
            </button>
          </form>
        </>
      )}
    </Shell>
  );
};
