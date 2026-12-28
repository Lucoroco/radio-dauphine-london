// Canonical public member links are independent of request authentication.
// The browser's actual origin remains necessary for CSRF and Web Push keys.
export const PREVIEW_PORTAL_ORIGIN='https://www.rdl-dauphine.co.uk';
const previewBranch=env=>env.VERCEL_ENV==='preview'&&env.VERCEL_GIT_COMMIT_REF==='portal-preview';

export function canonicalPortalOrigin(env=process.env){
  return previewBranch(env)?PREVIEW_PORTAL_ORIGIN:env.PORTAL_ORIGIN;
}

export function requestPortalOrigin(host,env=process.env){
  if(previewBranch(env)){
    const allowed=[env.VERCEL_BRANCH_URL,env.VERCEL_URL,'rdl-dauphine.co.uk','www.rdl-dauphine.co.uk'].filter(Boolean);
    return allowed.includes(host)?'https://'+host:undefined;
  }
  return env.PORTAL_ORIGIN;
}
