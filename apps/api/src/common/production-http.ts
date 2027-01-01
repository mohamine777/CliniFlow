import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import type { AppEnv } from '../env.js';

type Req = Request & { requestId?: string };
const mapped = (address: string) => address.startsWith('::ffff:') ? address.slice(7) : address;

// The upstream gateway must overwrite, not append to, client-supplied forwarding headers.
// Only its exact connection address is trusted; direct requests cannot claim HTTPS or an IP.
export function productionHttp(env: AppEnv) {
  return (req: Req, res: Response, next: NextFunction): void => {
    const reqId = randomUUID();
    req.requestId = reqId;
    res.setHeader('X-Request-Id', reqId);
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    const started = performance.now();
    if (env.NODE_ENV === 'production') {
      res.on('finish', () => {
        // Never record the raw URL, headers, request body, user/IP or SQL error text.
        const pattern = typeof req.route?.path === 'string' ? req.route.path : 'unmatched';
        console.log(JSON.stringify({event:'http_request',requestId:reqId,method:req.method,route:pattern,status:res.statusCode,durationMs:Math.round(performance.now()-started)}));
      });
      const peer = mapped(req.socket.remoteAddress ?? '');
      const healthProbe = req.method === 'GET' && ['/api/v1/health/live','/api/v1/health/ready'].includes(req.path) &&
        ['127.0.0.1','::1'].includes(peer);
      const forwarded = req.get('x-forwarded-for') ?? '';
      const origin = req.get('origin');
      // The local Docker healthcheck is the only direct request allowed.
      const viaGateway = peer === mapped(env.TRUSTED_PROXY_IP ?? '') &&
        isIP(forwarded) !== 0 && req.get('x-forwarded-proto') === 'https' &&
        req.get('x-forwarded-host') === new URL(env.WEB_ORIGIN).host;
      const unsafe = !['GET','HEAD','OPTIONS'].includes(req.method);
      if ((!healthProbe && !viaGateway) ||
          (origin !== undefined && origin !== env.WEB_ORIGIN) ||
          (unsafe && req.get('sec-fetch-site') === 'cross-site')) {
        res.status(403).json({code:'FORBIDDEN',requestId:reqId}); return;
      }
    }
    next();
  };
}
