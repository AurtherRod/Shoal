import { useState, useCallback, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuthStore } from "@/stores/authStore";
import { validateEmail, validatePassword } from "@/lib/validators";
import { getErrorMessage, ERROR_MESSAGES } from "@/lib/errorMessages";
import { ApiClientError } from "@/lib/apiClient";
import { ROUTES, CONFIG } from "@/lib/constants";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

export default function RegisterPage() {
  const navigate = useNavigate();
  const register = useAuthStore((s) => s.register);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState<string | undefined>();
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [generalError, setGeneralError] = useState<string | undefined>();
  const [isLoading, setIsLoading] = useState(false);

  const emailDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const passwordDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  const validateEmailField = useCallback((value: string) => {
    if (emailDebounceRef.current) clearTimeout(emailDebounceRef.current);
    emailDebounceRef.current = setTimeout(() => {
      if (value.length === 0) {
        setEmailError(undefined);
        return;
      }
      const result = validateEmail(value);
      setEmailError(result.valid ? undefined : result.error);
    }, CONFIG.VALIDATION_DEBOUNCE_MS);
  }, []);

  const validatePasswordField = useCallback((value: string) => {
    if (passwordDebounceRef.current) clearTimeout(passwordDebounceRef.current);
    passwordDebounceRef.current = setTimeout(() => {
      if (value.length === 0) {
        setPasswordError(undefined);
        return;
      }
      const result = validatePassword(value);
      setPasswordError(result.valid ? undefined : result.error);
    }, CONFIG.VALIDATION_DEBOUNCE_MS);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(undefined);

    // Validate both fields immediately on submit
    const emailResult = validateEmail(email);
    const passwordResult = validatePassword(password);

    if (!emailResult.valid) {
      setEmailError(emailResult.error);
    }
    if (!passwordResult.valid) {
      setPasswordError(passwordResult.error);
    }
    if (!emailResult.valid || !passwordResult.valid) {
      return;
    }

    setIsLoading(true);
    try {
      await register(email, password);
      navigate(ROUTES.DASHBOARD);
    } catch (error: unknown) {
      if (error instanceof ApiClientError && error.status === 409) {
        setGeneralError(ERROR_MESSAGES.CONFLICT_EMAIL);
      } else {
        setGeneralError(
          getErrorMessage(error instanceof ApiClientError ? error.body : error),
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg-primary px-4">
      <div className="w-full max-w-md">
        {/* Branding */}
        <div className="text-center mb-8">
          <h1 className="text-heading-1 font-bold bg-gradient-to-r from-violet-600 to-blue-500 dark:from-violet-400 dark:to-blue-400 bg-clip-text text-transparent">
            ShoalAI
          </h1>
          <p className="text-content-secondary mt-2">Create your account</p>
        </div>

        <Card>
          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-4"
            noValidate
          >
            <Input
              label="Email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => validateEmailField(email)}
              error={emailError}
              autoComplete="email"
              disabled={isLoading}
            />

            <Input
              label="Password"
              type="password"
              placeholder="Minimum 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onBlur={() => validatePasswordField(password)}
              error={passwordError}
              autoComplete="new-password"
              disabled={isLoading}
            />

            {generalError && (
              <p className="text-sm text-status-error text-center" role="alert">
                {generalError}
              </p>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={isLoading}
              className="w-full mt-2"
            >
              Create Account
            </Button>
          </form>

          <p className="text-sm text-content-secondary text-center mt-6">
            Already have an account?{" "}
            <Link
              to={ROUTES.LOGIN}
              className="text-accent hover:text-accent-hover font-medium transition-colors"
            >
              Log in
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
