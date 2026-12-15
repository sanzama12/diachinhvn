"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";

import { AuthGate } from "@/components/auth/AuthGate";
import { useAuthStore } from "@/store/useAuthStore";

export default function HomePage() {
  const router = useRouter();
  const { user, isHydrating, hydrate } = useAuthStore();

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!isHydrating && user) {
      router.replace("/workspace");
    }
  }, [isHydrating, user, router]);

  return <AuthGate />;
}
