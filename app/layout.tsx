import "./globals.css";
export const metadata = {
  icons: { icon: "/favicon.svg?v=2", apple: "/soil-sign.png" },
  title: "SOIL Sign｜課堂點名",
  description: "教師個人課程、掃碼報到與出席紀錄",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant">
      <body>{children}</body>
    </html>
  );
}
