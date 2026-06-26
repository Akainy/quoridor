import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* 여기에 기존 설정이 있었다면 그대로 두세요 */
  
  experimental: {
    webSockets: true, // 로컬 개발 서버(next dev)에서 웹소켓 API Routes를 활성화
  },
};

export default nextConfig;