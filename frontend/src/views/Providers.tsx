"use client";

import React, { Component, type ErrorInfo, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AlertTriangle, RefreshCw } from "lucide-react";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 3,
      gcTime: 1000 * 60 * 15,
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  },
});

interface BoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { hasError: false, errorMessage: "" };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { hasError: true, errorMessage: error.message || "Lỗi hiển thị không xác định." };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[DiaChinhVN Pro ErrorBoundary]", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh flex items-center justify-center bg-[#F8FBFE] p-6">
          <div className="max-w-md w-full bg-white border border-[#D4E6F1] rounded-2xl p-6 shadow-sm">
            <div className="w-11 h-11 rounded-xl bg-red-50 text-[#EF4444] flex items-center justify-center mb-4">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-semibold text-[#1B4965]">
              Đã xảy ra sự cố giao diện
            </h2>
            <p className="text-sm text-[#475569] mt-2 leading-relaxed">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: "" })}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#5BA4CF] hover:bg-[#3D8BBE] text-white text-sm font-medium transition-colors min-h-[44px] cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Khôi phục phiên làm việc
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </AppErrorBoundary>
  );
}
