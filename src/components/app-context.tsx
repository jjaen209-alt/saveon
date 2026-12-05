"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/client/api";

export type Me = {
  user: { id: string; email: string; name: string };
  counts: { sampleTransactions: number; sampleSubscriptions: number; transactions: number; subscriptions: number };
  aiEnabled: boolean;
};

export type Category = { id: string; name: string; color: string; icon: string; isDefault: boolean };

type Ctx = {
  me: Me | null;
  categories: Category[];
  refreshMe: () => Promise<void>;
  refreshCategories: () => Promise<void>;
  /** 데이터가 바뀌면 증가 → 각 페이지가 다시 불러옴 */
  version: number;
  bump: () => void;
};

const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [version, setVersion] = useState(0);

  const refreshMe = useCallback(async () => {
    try {
      setMe(await api<Me>("/api/me"));
    } catch {
      /* 401 은 api() 가 로그인으로 보냄 */
    }
  }, []);
  const refreshCategories = useCallback(async () => {
    try {
      const r = await api<{ categories: Category[] }>("/api/categories");
      setCategories(r.categories);
    } catch {
      /* noop */
    }
  }, []);
  const bump = useCallback(() => {
    setVersion((v) => v + 1);
    void refreshMe();
  }, [refreshMe]);

  useEffect(() => {
    void refreshMe();
    void refreshCategories();
  }, [refreshMe, refreshCategories]);

  return <AppCtx.Provider value={{ me, categories, refreshMe, refreshCategories, version, bump }}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const ctx = useContext(AppCtx);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}
