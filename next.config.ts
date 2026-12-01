import type { NextConfig } from 'next';

// No `output: 'export'` any more. The app now runs as a Next.js server (on Vercel): the server
// keeps the sign-in cookies, renews the token and is the only thing that calls the Trukkas backend.
const nextConfig: NextConfig = {};

export default nextConfig;
