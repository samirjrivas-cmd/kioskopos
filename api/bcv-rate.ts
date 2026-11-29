import https from 'node:https';
import zlib from 'node:zlib';

interface ServerlessRequest {
  method?: string;
}

interface ServerlessResponse {
  status: (code: number) => ServerlessResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
  end: () => void;
}

const BCV_URL = 'https://www.bcv.org.ve/';
const SERVER_TIMEOUT_MS = 5500;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function fetchHtml(url: string, rejectUnauthorized: boolean, redirectsLeft = 3): Promise<string> {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const agent = new https.Agent({ rejectUnauthorized });

    const req = https.request(
      {
        protocol: parsedUrl.protocol,
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || 443,
        path: `${parsedUrl.pathname}${parsedUrl.search}`,
        method: 'GET',
        agent,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'es-VE,es;q=0.9,en;q=0.8',
          'Accept-Encoding': 'gzip, deflate, br',
          'Cache-Control': 'no-store, no-cache, max-age=0',
          Pragma: 'no-cache',
        },
      },
      (res) => {
        const statusCode = res.statusCode ?? 0;

        // Seguir redirecciones (máx. 3)
        if (
          statusCode >= 300 &&
          statusCode < 400 &&
          res.headers.location &&
          redirectsLeft > 0
        ) {
          res.resume();
          const nextUrl = new URL(res.headers.location, url).toString();
          fetchHtml(nextUrl, rejectUnauthorized, redirectsLeft - 1)
            .then(resolve)
            .catch(reject);
          return;
        }

        if (statusCode < 200 || statusCode >= 300) {
          res.resume();
          reject(new Error(`BCV respondió con estado HTTP ${statusCode}`));
          return;
        }

        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer | string) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });

        res.on('end', () => {
          const rawBuffer = Buffer.concat(chunks);
          const encoding = String(res.headers['content-encoding'] || '').toLowerCase();

          try {
            if (encoding.includes('br')) {
              resolve(zlib.brotliDecompressSync(rawBuffer).toString('utf8'));
            } else if (encoding.includes('gzip')) {
              resolve(zlib.gunzipSync(rawBuffer).toString('utf8'));
            } else if (encoding.includes('deflate')) {
              resolve(zlib.inflateSync(rawBuffer).toString('utf8'));
            } else {
              resolve(rawBuffer.toString('utf8'));
            }
          } catch {
            resolve(rawBuffer.toString('utf8'));
          }
        });

        res.on('error', reject);
      }
    );

    req.setTimeout(SERVER_TIMEOUT_MS, () => {
      req.destroy(new Error('Tiempo de espera agotado consultando bcv.org.ve'));
    });

    req.on('error', reject);
    req.end();
  });
}

async function fetchBcvHtmlWithSslFallback(): Promise<string> {
  try {
    return await fetchHtml(BCV_URL, true);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : '';
    const isTlsError =
      /CERT|TLS|SSL|UNABLE_TO_VERIFY|SELF_SIGNED|DEPTH_ZERO|HOSTNAME/i.test(`${code} ${msg}`);

    if (!isTlsError) {
      throw err;
    }

    // Reintentar desactivando verificación estricta SSL únicamente para esta petición al BCV
    return await fetchHtml(BCV_URL, false);
  }
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&aacute;/gi, 'á')
    .replace(/&eacute;/gi, 'é')
    .replace(/&iacute;/gi, 'í')
    .replace(/&oacute;/gi, 'ó')
    .replace(/&uacute;/gi, 'ú')
    .replace(/&ntilde;/gi, 'ñ')
    .replace(/&Aacute;/gi, 'Á')
    .replace(/&Eacute;/gi, 'É')
    .replace(/&Iacute;/gi, 'Í')
    .replace(/&Oacute;/gi, 'Ó')
    .replace(/&Uacute;/gi, 'Ú')
    .replace(/&Ntilde;/gi, 'Ñ')
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(parseInt(dec, 10)));
}

function parseVenezuelanNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return null;

  // Formato venezolano: punto para miles, coma para decimales (ej. "1.028,5454" o "928,54540000")
  const normalized = cleaned.includes(',')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned;

  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 10000) / 10000;
}

function extractBcvDollarAndDate(html: string): { bcv: number | null; fechaValor: string } {
  let bcv: number | null = null;

  // 1. Buscar bloque #dolar y el <strong> interior
  const directMatch = html.match(
    /id=["']dolar["'][\s\S]{0,1500}?<strong[^>]*>([\s\S]*?)<\/strong>/i
  );

  if (directMatch && directMatch[1]) {
    const innerText = directMatch[1].replace(/<[^>]+>/g, '').trim();
    const numMatch = innerText.match(/[\d.,]+/);
    if (numMatch) {
      bcv = parseVenezuelanNumber(numMatch[0]);
    }
  }

  // 2. Extraer Fecha Valor (ej. "Lunes, 30 Noviembre 2026")
  let fechaValor = '';
  const fechaMatch =
    html.match(
      /Fecha\s+Valor[\s\S]{0,400}?<span[^>]*class=["'][^"']*date-display-single[^"']*["'][^>]*>([\s\S]*?)<\/span>/i
    ) ||
    html.match(
      /<span[^>]*class=["'][^"']*date-display-single[^"']*["'][^>]*>([\s\S]*?)<\/span>/i
    ) ||
    html.match(/Fecha\s+Valor\s*:\s*([^<\r\n]+)/i);

  if (fechaMatch && fechaMatch[1]) {
    fechaValor = decodeHtmlEntities(fechaMatch[1].replace(/<[^>]+>/g, ''))
      .replace(/\s+/g, ' ')
      .trim();
  }

  return { bcv, fechaValor };
}

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');

  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'Método no permitido' });
    return;
  }

  try {
    const html = await fetchBcvHtmlWithSslFallback();
    const { bcv, fechaValor } = extractBcvDollarAndDate(html);

    if (bcv === null || bcv <= 0) {
      res.status(502).json({
        error: 'No se pudo extraer la tasa USD desde el bloque #dolar de bcv.org.ve',
        source: 'bcv-direct',
      });
      return;
    }

    res.status(200).json({
      bcv,
      fechaValor,
      source: 'bcv-direct',
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Error consultando bcv.org.ve',
      source: 'bcv-direct',
    });
  }
}
