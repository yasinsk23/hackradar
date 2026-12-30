"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { AuthLayout } from "@/components/auth-layout";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const schema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

type FormValues = z.infer<typeof schema>;

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { email: "", password: "" } });

  async function onSubmit(values: FormValues) {
    setServerError(null);
    try {
      await login(values.email, values.password);
      router.push("/discover");
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Could not log in. Try again.");
    }
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Log in to see your matches, saved events and deadlines."
      footer={
        <>
          New to HackRadar?{" "}
          <Link href="/signup" className="link font-medium">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div>
          <label htmlFor="email" className="label">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            className="input"
            placeholder="you@college.edu"
            aria-invalid={errors.email ? "true" : "false"}
            {...register("email")}
          />
          {errors.email && (
            <p className="mt-1.5 text-xs text-danger" role="alert">
              {errors.email.message}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="password" className="label">
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            className="input"
            placeholder="Your password"
            aria-invalid={errors.password ? "true" : "false"}
            {...register("password")}
          />
          {errors.password && (
            <p className="mt-1.5 text-xs text-danger" role="alert">
              {errors.password.message}
            </p>
          )}
        </div>
        {serverError && (
          <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">
            {serverError}
          </p>
        )}
        <button type="submit" className="btn btn-primary w-full" disabled={isSubmitting}>
          {isSubmitting ? "Logging in…" : "Log in"}
        </button>
      </form>
      <p className="mt-4 text-center text-xs text-muted">
        Just looking around?{" "}
        <Link href="/discover" className="link font-medium">
          Browse without an account
        </Link>
      </p>
      {process.env.NODE_ENV === "development" && (
        <div className="mt-5 rounded-xl border border-border bg-surface-2/60 px-3 py-2.5 text-xs text-muted">
          Demo account for local development:{" "}
          <span className="font-mono text-fg">student@hackradar.dev</span> /{" "}
          <span className="font-mono text-fg">DemoPass123!</span>
        </div>
      )}
    </AuthLayout>
  );
}
