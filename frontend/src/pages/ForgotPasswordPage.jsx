import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button.jsx';
import { Input } from '../components/Input.jsx';
import { AuthLayout } from '../layouts/AuthLayout.jsx';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { forgotPasswordSchema, zodErrorsToFieldMap } from '../validators/schemas.js';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submittedMessage, setSubmittedMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFieldErrors({});
    setServerError('');

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setFieldErrors(zodErrorsToFieldMap(parsed.error));
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/auth/forgot-password', parsed.data);
      setSubmittedMessage(
        res?.message ||
          'If an account matches that email, password reset instructions have been sent.'
      );
    } catch (err) {
      setServerError(getErrorMessage(err, 'Unable to process password reset request'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="Enter your work email and we will send reset instructions if an account exists."
    >
      {submittedMessage ? (
        <div className="space-y-4">
          <div
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-[13.5px] text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            {submittedMessage}
          </div>
          <Link to="/login" className="block w-full">
            <Button className="w-full">Back to Sign in</Button>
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
            id="forgot-email"
            type="email"
            label="Work Email"
            autoComplete="email"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (fieldErrors.email) setFieldErrors({});
            }}
            error={fieldErrors.email}
          />

          <Button type="submit" loading={submitting} className="w-full">
            Send Reset Link
          </Button>

          <div className="text-center">
            <Link to="/login" className="text-[12.5px] font-medium text-accent-ink hover:underline">
              Back to Sign in
            </Link>
          </div>
        </form>
      )}
    </AuthLayout>
  );
}
