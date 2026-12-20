
import { useState, type FormEvent } from "react";
import { Activity, ArrowRight, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { apiRequest } from "../lib/api";
import "./AuthPage.css";

interface AuthPageProps {
  onAuthenticated: (user: {
    id: string;
    name: string;
    email: string;
  }) => void;
}

interface AuthResponse {
  success: boolean;
  message: string;
  data: {
    id: string;
    name: string;
    email: string;
    token?: string;
  };
}

export default function AuthPage({ onAuthenticated }: AuthPageProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);

    try {
      if (mode === "register") {
        const result = await apiRequest<AuthResponse>("/auth/register", {
          method: "POST",
          body: JSON.stringify({ name, email, password }),
        });

        setMode("login");
        setPassword("");
        setNotice(result.message || "Account created. Please log in.");
      } else {
        const result = await apiRequest<AuthResponse>("/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });

        if (!result.data.token) {
          throw new Error("Login response did not include an authentication token.");
        }

        localStorage.setItem("veylix_token", result.data.token);

        onAuthenticated({
          id: result.data.id,
          name: result.data.name,
          email: result.data.email,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  function switchMode() {
    setMode(mode === "login" ? "register" : "login");
    setError("");
    setNotice("");
  }

  return (
    <main className="auth-page">
      <div className="auth-glow auth-glow-one" />
      <div className="auth-glow auth-glow-two" />

      <div className="auth-brand">
        <div className="auth-brand-icon"><Activity size={22} /></div>
        <span>veylix<span>.</span></span>
      </div>

      <section className="auth-card">
        <div className="auth-icon"><ShieldCheck size={24} /></div>

        <div className="auth-eyebrow">APPLICATION RELIABILITY PLATFORM</div>
        <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p className="auth-description">
          {mode === "login"
            ? "Sign in to monitor your services and manage incidents."
            : "Create your workspace and start monitoring your services."}
        </p>

        {error && <div className="auth-message error">{error}</div>}
        {notice && <div className="auth-message success">{notice}</div>}

        <form onSubmit={handleSubmit}>
          {mode === "register" && (
            <label className="auth-field">
              <span>Full name</span>
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Your name"
                autoComplete="name"
                required
                minLength={2}
              />
            </label>
          )}

          <label className="auth-field">
            <span>Email address</span>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </label>

          <label className="auth-field">
            <span>Password</span>
            <div className="password-input-wrap">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                required
                minLength={8}
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </label>

          <button className="auth-submit" type="submit" disabled={loading}>
            {loading
              ? "Please wait..."
              : mode === "login"
                ? "Sign in"
                : "Create account"}
            {!loading && <ArrowRight size={17} />}
          </button>
        </form>

        <div className="auth-switch">
          {mode === "login" ? "Don't have an account?" : "Already have an account?"}
          <button type="button" onClick={switchMode}>
            {mode === "login" ? "Create account" : "Sign in"}
          </button>
        </div>
      </section>

      <footer className="auth-footer">
        <span><ShieldCheck size={13} /> Secure authentication</span>
        <span>© 2026 Veylix</span>
      </footer>
    </main>
  );
}
