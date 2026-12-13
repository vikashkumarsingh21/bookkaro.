import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@bookkaro/ui', '@bookkaro/contracts'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
