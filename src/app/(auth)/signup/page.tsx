"use client";

import Link from "next/link";
import { useState } from "react";
import { signIn } from "next-auth/react";
import { Button, Field, Input } from "@/components/ui";
import { api, errorMessage } from "@/lib/client/api";

export default function SignupPage() {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await api("/api/register", { method: "POST", json: form });
      const res = await signIn("credentials", { email: form.email, password: form.password, redirect: false });
      if (!res || res.error) {
        window.location.href = "/login";
        return;
      }
      window.location.href = "/dashboard";
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <h1 className="text-xl font-extrabold">회원가입</h1>
      <p className="mt-1 text-sm text-muted">1분이면 시작할 수 있어요.</p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <Field label="이름" htmlFor="name">
          <Input id="name" required maxLength={50} value={form.name} onChange={set("name")} placeholder="홍길동" />
        </Field>
        <Field label="이메일" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" required value={form.email} onChange={set("email")} placeholder="you@example.com" />
        </Field>
        <Field label="비밀번호" htmlFor="password" hint="8자 이상, 영문과 숫자를 포함해주세요.">
          <Input id="password" type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={set("password")} />
        </Field>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <Button type="submit" className="w-full" size="lg" loading={loading}>
          가입하고 시작하기
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        이미 계정이 있나요?{" "}
        <Link href="/login" className="font-semibold text-brand-600 hover:underline">
          로그인
        </Link>
      </p>
    </>
  );
}
