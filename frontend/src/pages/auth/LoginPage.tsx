import { useState, useCallback, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuthStore } from "@/stores/authStore";
import { validateEmail, validatePassword } from "@/lib/validators";
import { getErrorMessage } from "@/lib/errorMessages";
import { ApiClientError } from "@/lib/apiClient";
import { ROUTES, CONFIG } from "@/lib/constants";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

export default function LoginPage() {
  const navigate = useNavigate();
  const login = useAuthStore((s) => s.login);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [formError, setFormError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // Debounce timers
  const emailTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const passwordTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const validateEmailField = useCallback((value: string) => {
    if (emailTimerRef.current) clearTimeout(emailTimerRef.current);
    emailTimerRef.current = setTimeout(() => {
      if (value.length === 0) {
        setEmailError("");
        return;
      }
      const result = validateEmail(value);
      setEmailError(result.valid ? "" : (result.error ?? ""));
    }, CONFIG.VALIDATION_DEBOUNCE_MS);
  }, []);

  const validatePasswordField = useCallback((value: string) => {
    if (passwordTimerRef.current) clearTimeout(passwordTimerRef.current);
    passwordTimerRef.current = setTimeout(() => {
      if (value.length === 0) {
        setPasswordError("");
        return;
      }
      const result = validatePassword(value);
      setPasswordError(result.valid ? "" : (result.error ?? ""));
    }, CONFIG.VALIDATION_DEBOUNCE_MS);
  }, []);

  const handleEmailBlur = () => {
    validateEmailField(email);
  };

  const handlePasswordBlur = () => {
    validatePasswordField(password);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    // Immediate validation before submit
    const emailResult = validateEmail(email);
    const passwordResult = validatePassword(password);

    if (!emailResult.valid) {
      setEmailError(emailResult.error ?? "");
    }
    if (!passwordResult.valid) {
      setPasswordError(passwordResult.error ?? "");
    }
    if (!emailResult.valid || !passwordResult.valid) {
      return;
    }

    setIsLoading(true);
    try {
      await login(email, password);
      navigate(ROUTES.DASHBOARD);
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        setFormError("Invalid email or password");
      } else {
        setFormError(
          getErrorMessage(error instanceof ApiClientError ? error.body : error),
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg-primary p-4">
      <div className="w-full max-w-md">
        {/* Branding */}
        <div className="text-center mb-8">
          <h1 className="text-display bg-gradient-to-r from-violet-600 to-blue-500 dark:from-violet-400 dark:to-blue-400 bg-clip-text text-transparent">
            ShoalAI
          </h1>
          <p className="text-content-secondary mt-2">Sign in to your account</p>
        </div>

        <Card>
          <form onSubmit={handleSubmit} noValidate>
            {/* Form-level error */}
            {formError && (
              <div
                className="mb-4 p-3 rounded-lg bg-status-error/10 border border-status-error/20 text-status-error text-sm"
                role="alert"
              >
                {formError}
              </div>
            )}

            <div className="space-y-4">
              <Input
                label="Email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (emailError) setEmailError("");
                }}
                onBlur={handleEmailBlur}
                error={emailError}
                placeholder="you@example.com"
                autoComplete="email"
                disabled={isLoading}
                required
              />

              <Input
                label="Password"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (passwordError) setPasswordError("");
                }}
                onBlur={handlePasswordBlur}
                error={passwordError}
                placeholder="••••••••"
                autoComplete="current-password"
                disabled={isLoading}
                required
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={isLoading}
              className="w-full mt-6"
            >
              Sign in
            </Button>
          </form>

          {/* Register link */}
          <p className="mt-6 text-center text-sm text-content-secondary">
            Don&apos;t have an account?{" "}
            <Link
              to={ROUTES.REGISTER}
              className="text-accent hover:text-accent-hover font-medium transition-colors"
            >
              Register
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
