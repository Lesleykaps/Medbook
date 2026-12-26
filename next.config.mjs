/** @type {import('next').NextConfig} */
const nextConfig = {
  agentRules: false,
  distDir: process.env.MEDBOOK_V2_BUILD_DIR || '.next',
  async redirects() {
    return [
      { source:"/find-care",destination:"/v2/marketplace",permanent:true },
      { source:"/doctors",destination:"/v2/marketplace",permanent:true },
      { source:"/clinics",destination:"/v2/marketplace",permanent:true },
      { source:"/for-providers",destination:"/pro/signup",permanent:true },
      { source:"/access",destination:"/signin",permanent:true },
      { source:"/account",destination:"/v2/account",permanent:true },
      { source:"/practice",destination:"/v2/pro",permanent:true },
      { source:"/doctor",destination:"/v2/pro",permanent:true },
      { source:"/platform",destination:"/v2/admin",permanent:true },
    ];
  },
  async headers() {
    return ['/verify-email', '/reset-password', '/v2/guest/access'].map(source => ({ source, headers: [
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'Cache-Control', value: 'private, no-store' },
    ] }));
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "i.pravatar.cc" },
      { protocol: "https", hostname: "api.dicebear.com" },
    ],
  },
};

export default nextConfig;
