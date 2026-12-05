"use client";

import Link from "next/link";
import { useState } from "react";
import { signIn } from "next-auth/react";
import { Button, Field, Input } from "@/components/ui";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await signIn("credentials", { email, password, redirect: false });
      if (!res || res.error) {
        setError("이메일 또는 비밀번호가 올바르지 않습니다.");
        return;
      }
      window.location.href = "/dashboard";
    } catch {
      setError("로그인 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <h1 className="text-xl font-extrabold">로그인</h1>
      <p className="mt-1 text-sm text-muted">다시 오신 것을 환영해요.</p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <Field label="이메일" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </Field>
        <Field label="비밀번호" htmlFor="password">
          <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <Button type="submit" className="w-full" size="lg" loading={loading}>
          로그인
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        아직 계정이 없나요?{" "}
        <Link href="/signup" className="font-semibold text-brand-600 hover:underline">
          회원가입
        </Link>
      </p>
    </>
  );
}
