import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // 구매 상담이 소비 상담으로 확장되면서 주소가 바뀜: 예전 북마크가 깨지지 않게 연결
  async redirects() {
    return [{ source: "/purchases", destination: "/consult", permanent: false }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
