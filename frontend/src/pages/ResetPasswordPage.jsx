import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '../components/Button.jsx';
import { Input } from '../components/Input.jsx';
import { AuthLayout } from '../layouts/AuthLayout.jsx';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { resetPasswordSchema, zodErrorsToFieldMap } from '../validators/schemas.js';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [doneMessage, setDoneMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFieldErrors({});
    setServerError('');

    const parsed = resetPasswordSchema.safeParse({
      token,
      newPassword,
      confirmPassword,
    });
    if (!parsed.success) {
      setFieldErrors(zodErrorsToFieldMap(parsed.error));
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/auth/reset-password', {
        token: parsed.data.token,
        newPassword: parsed.data.newPassword,
      });
      setDoneMessage(
        res?.message || 'Password updated successfully. You can now sign in.'
      );
    } catch (err) {
      setServerError(getErrorMessage(err, 'Unable to reset password'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle="Enter a strong new password for your ProjectFlow account."
    >
      {doneMessage ? (
        <div className="space-y-4">
          <div
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-[13.5px] text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            {doneMessage}
          </div>
          <Link to="/login" className="block w-full">
            <Button className="w-full">Sign in with new password</Button>
          </Link>
        </div>
      ) : !token ? (
        <div className="space-y-4 text-center">
          <p className="text-[13.5px] text-danger-ink">
            This password reset link is missing a valid token.
          </p>
          <Link to="/forgot-password" className="block w-full">
            <Button variant="secondary" className="w-full">
              Request a new reset link
            </Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {serverError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-center text-[13px] text-[#991B1B] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              {serverError}
            </div>
          )}

          <Input
            id="reset-new-password"
            type="password"
            label="New Password"
            hint="Minimum 8 characters with letters and numbers"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            error={fieldErrors.newPassword}
          />

          <Input
            id="reset-confirm-password"
            type="password"
            label="Confirm New Password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            error={fieldErrors.confirmPassword}
          />

          <Button type="submit" loading={submitting} className="w-full">
            Update Password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
