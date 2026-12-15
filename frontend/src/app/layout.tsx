import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: "DiaChinhVN Pro — Nền tảng PropTech & Địa chính Quốc gia Việt Nam",
  description:
    "Tra cứu địa chính toàn quốc 34 tỉnh/thành (NQ 202/2025/QH15), chuyển đổi tọa độ VN-2000 chuẩn Helmert 7 tham số, bản đồ quy hoạch Thông tư 08/2024/TT-BTNMT và bảng giá đất Nhà nước.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#5BA4CF",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-white text-[#0F172A] antialiased selection:bg-[#EBF5FB] selection:text-[#1B4965]">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
