import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

if (process.env.VERCEL_ENV === 'production') {
  for (const name of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SITE_URL']) {
    const value = process.env[name];
    if (!value || new URL(value).protocol !== 'https:' || /your-project-ref|localhost/.test(value))
      throw new Error('Configure the production HTTPS URL for ' + name);
  }
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY.includes('replace-with')
  )
    throw new Error('Configure NEXT_PUBLIC_SUPABASE_ANON_KEY before deploying.');
}
/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: [
    '@bookkaro/api',
    '@bookkaro/worker',
    '@nestjs/core',
    '@nestjs/common',
    '@nestjs/platform-express',
  ],
  outputFileTracingRoot: path.resolve(__dirname, '../..'),
  transpilePackages: ['@bookkaro/ui', '@bookkaro/contracts'],
  images: {
    unoptimized: true,
  },
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      '@bookkaro/contracts$': path.resolve(__dirname, '../../packages/contracts/src/index.ts'),
      '@bookkaro/ui$': path.resolve(__dirname, '../../packages/ui/src/index.ts'),
    };
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      '.js': ['.ts', '.tsx', '.js'],
      '.jsx': ['.tsx', '.jsx'],
    };
    return config;
  },
};

export default nextConfig;
