import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

export const EXPERIENCE_COOKIE = 'autoflow_visitor';
function secret() {
  const value=process.env.EXPERIENCE_COOKIE_SECRET || '';
  if (value.length < 32) throw new Error('体验服务未配置');
  return value;
}
export function identityHash(value:string) {return createHmac('sha256',secret()).update(value).digest('base64url');}
export function visitorId(request:Request):string | undefined {
  const cookie=(request.headers.get('cookie') || '').split(';').map(value=>value.trim()).find(value=>value.startsWith(`${EXPERIENCE_COOKIE}=`))?.slice(EXPERIENCE_COOKIE.length+1);
  if (!cookie) return;
  const [id,signature,extra] = cookie.split('.');
  if (extra || !/^[0-9a-f-]{36}$/.test(id) || !signature) return;
  const expected=Buffer.from(identityHash(id)), received=Buffer.from(signature);
  if (expected.length===received.length && timingSafeEqual(expected,received)) return id;
}
export function newVisitor(request:Request) {
  const id=randomUUID();
  const secure=new URL(request.url).protocol==='https:' || process.env.NODE_ENV==='production';
  return {id,cookie:`${EXPERIENCE_COOKIE}=${id}.${identityHash(id)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000${secure?'; Secure':''}`};
}
