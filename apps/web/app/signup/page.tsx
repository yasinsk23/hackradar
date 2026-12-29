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
  full_name: z.string().min(2, "Enter your full name"),
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(8, "Use at least 8 characters"),
});

type FormValues = z.infer<typeof schema>;

export default function SignupPage() {
  const router = useRouter();
  const { register: registerUser } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { full_name: "", email: "", password: "" },
  });

  async function onSubmit(values: FormValues) {
    setServerError(null);
    try {
      await registerUser(values.full_name, values.email, values.password);
      router.push("/onboarding");
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Could not create your account. Try again.");
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Set up your profile and get matched with opportunities that fit you."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="link font-medium">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div>
          <label htmlFor="full_name" className="label">
            Full name
          </label>
          <input
            id="full_name"
            autoComplete="name"
            className="input"
            placeholder="Your name"
            aria-invalid={errors.full_name ? "true" : "false"}
            {...register("full_name")}
          />
          {errors.full_name && (
            <p className="mt-1.5 text-xs text-danger" role="alert">
              {errors.full_name.message}
            </p>
          )}
        </div>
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
            autoComplete="new-password"
            className="input"
            placeholder="At least 8 characters"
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
          {isSubmitting ? "Creating account…" : "Create account"}
        </button>
      </form>
      <p className="mt-4 text-xs leading-relaxed text-muted">
        By creating an account you agree to use HackRadar responsibly. You can skip any profile question and edit
        your details at any time.
      </p>
    </AuthLayout>
  );
}
