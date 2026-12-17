import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { LogoFirmaService } from '../common/logo-firma.service';
import * as nodemailer from 'nodemailer';

export interface Correo {
  para: string;
  /** Copia (CC). */
  cc?: string[];
  /** Copia oculta (CCO): el destinatario no ve estas direcciones. */
  cco?: string[];
  asunto: string;
  texto: string;
  responderA?: string;
  adjuntos?: { nombre: string; contenido: Buffer; tipo?: string | null }[];
  /**
   * Correos que no deben esperar la cola (invitación al sistema, restablecer contraseña):
   * salen de inmediato aunque haya un envío masivo en curso.
   */
  prioritario?: boolean;
}

/** Error de envío con un mensaje entendible para la pantalla (el detalle técnico queda en el log). */
export class ErrorCorreo extends Error {}

/**
 * Hay tres formas de enviar, según las variables de entorno:
 *
 * 1. Microsoft 365 (producción): si están MS_TENANT_ID, MS_CLIENT_ID y MS_CLIENT_SECRET,
 *    se envía con Microsoft Graph desde la casilla de MAIL_FROM (la cuenta general de la
 *    fundación). La app se registra en Microsoft Entra con el permiso Mail.Send (de
 *    aplicación) restringido a esa casilla. Los correos quedan en sus «Elementos enviados».
 * 2. SMTP (desarrollo): si está SMTP_HOST. Con docker compose apunta a Mailpit, que atrapa
 *    los correos y los muestra en http://localhost:8025 sin enviarlos.
 * 3. Simulación: si no hay ninguno de los dos, solo se registra en el log.
 *
 * Cola: Microsoft acepta como máximo 30 correos por minuto por casilla. Todos los envíos
 * (masivos o no) pasan por la misma cola, que deja una pausa entre correo y correo
 * (MAIL_PAUSA_MS; por defecto 2,1 s con Microsoft y 150 ms con SMTP). Si Microsoft igual
 * pide esperar (HTTP 429/503), se reintenta respetando el tiempo que indica.
 *
 * MAIL_REDIRIGIR_A: si está definido, TODOS los correos se envían a esa casilla
 * (y no al destinatario real), con el destinatario original en el asunto y al
 * inicio del cuerpo. Sirve para probar con un correo real sin escribirle a los
 * liceos ni a los estudiantes. En producción debe quedar vacío.
 *
 * Todos los correos llevan al final el logo de la firma (LogoFirmaService), como
 * imagen incrustada (cid), salvo que se haya quitado desde Mi perfil.
 */
@Injectable()
export class MailerService {
  private readonly log = new Logger('Correo');
  private readonly modo: 'MICROSOFT' | 'SMTP' | 'SIMULACION';
  private readonly transporte: nodemailer.Transporter | null = null;
  private readonly remitente: string;
  private readonly casilla: string;
  private readonly redirigirA: string | null;
  private readonly ms: { tenant: string; cliente: string; secreto: string } | null = null;
  private token: { valor: string; vence: number } | null = null;
  private readonly pausaMs: number;
  private siguienteTurno = 0;

  constructor(cfg: ConfigService, private readonly logo: LogoFirmaService) {
    this.remitente = cfg.get('MAIL_FROM') ?? 'Fundación Carmen Goudie <no-responder@localhost>';
    this.casilla = (this.remitente.match(/<([^>]+)>/)?.[1] ?? this.remitente).trim();
    this.redirigirA = cfg.get<string>('MAIL_REDIRIGIR_A')?.trim() || null;

    const tenant = cfg.get<string>('MS_TENANT_ID')?.trim();
    const cliente = cfg.get<string>('MS_CLIENT_ID')?.trim();
    const secreto = cfg.get<string>('MS_CLIENT_SECRET')?.trim();
    const host = cfg.get<string>('SMTP_HOST');
    if (tenant && cliente && secreto) {
      this.modo = 'MICROSOFT';
      this.ms = { tenant, cliente, secreto };
    } else if (host) {
      this.modo = 'SMTP';
      this.transporte = nodemailer.createTransport({
        host,
        port: Number(cfg.get('SMTP_PORT') ?? 587),
        secure: cfg.get('SMTP_SECURE') === 'true',
        auth: cfg.get('SMTP_USER') ? { user: cfg.get('SMTP_USER'), pass: cfg.get('SMTP_PASS') } : undefined,
      });
    } else {
      this.modo = 'SIMULACION';
    }
    const pausa = Number(cfg.get('MAIL_PAUSA_MS'));
    this.pausaMs = Number.isFinite(pausa) && pausa >= 0 ? pausa : this.modo === 'MICROSOFT' ? 2100 : this.modo === 'SMTP' ? 150 : 0;

    if (this.modo === 'SIMULACION') this.log.warn('Sin MS_* ni SMTP_HOST: los correos NO se envían (modo simulación).');
    else this.log.log(this.modo === 'MICROSOFT' ? `Envío con Microsoft 365 desde ${this.casilla}.` : `Envío por SMTP (${host}).`);
    if (this.modo !== 'SIMULACION' && this.redirigirA) this.log.warn(`MAIL_REDIRIGIR_A activo: todos los correos se envían a ${this.redirigirA}.`);
  }

  get modoSimulacion() {
    return this.modo === 'SIMULACION';
  }

  /**
   * Tamaño máximo (bytes) del total de adjuntos de un correo, o null si no hay límite propio.
   * Graph acepta hasta 4 MB por solicitud y los adjuntos viajan en base64 (+33 %),
   * así que con Microsoft se deja un margen: 2,8 MB entre todos los archivos.
   */
  get limiteAdjuntos(): number | null {
    return this.modo === 'MICROSOFT' ? Math.floor(2.8 * 1024 * 1024) : null;
  }

  async enviar(c: Correo): Promise<{ idExterno: string }> {
    if (this.modo === 'SIMULACION') {
      this.log.log(`[simulación] → ${c.para}${c.cc?.length ? ` (cc: ${c.cc.join(', ')})` : ''}${c.cco?.length ? ` (cco: ${c.cco.join(', ')})` : ''}: ${c.asunto}`);
      return { idExterno: `simulado-${Date.now()}-${Math.random().toString(36).slice(2)}` };
    }
    await this.esperarTurno(!!c.prioritario);

    const desvio = this.redirigirA ? `[Prueba — para: ${c.para}] ` : '';
    // Con el desvío de prueba tampoco sale la copia: se indica en el texto a quién habría ido.
    const texto = this.redirigirA
      ? `(Correo de prueba desviado. Destinatario real: ${c.para}${c.cc?.length ? ` · CC: ${c.cc.join(', ')}` : ''}${c.cco?.length ? ` · CCO: ${c.cco.join(', ')}` : ''})\n\n${c.texto}`
      : c.texto;
    const logo = await this.logo.obtener();
    const listo = {
      para: separar(this.redirigirA ?? c.para),
      cc: this.redirigirA ? [] : c.cc ?? [],
      cco: this.redirigirA ? [] : c.cco ?? [],
      asunto: desvio + c.asunto,
      texto,
      html: textoAHtml(texto, !!logo),
      responderA: c.responderA,
      adjuntos: c.adjuntos ?? [],
      logo,
    };
    return this.modo === 'MICROSOFT' ? this.enviarMicrosoft(listo) : this.enviarSmtp(listo);
  }

  /** Reserva el próximo turno de la cola. Los prioritarios no esperan, pero igual ocupan un turno. */
  private async esperarTurno(prioritario: boolean) {
    if (!this.pausaMs) return;
    const ahora = Date.now();
    const turno = Math.max(ahora, this.siguienteTurno);
    this.siguienteTurno = turno + this.pausaMs;
    if (!prioritario && turno > ahora) await esperar(turno - ahora);
  }

  // ───────────────────────── SMTP (desarrollo) ─────────────────────────

  private async enviarSmtp(m: Listo): Promise<{ idExterno: string }> {
    const info = await this.transporte!.sendMail({
      from: this.remitente,
      to: m.para,
      cc: m.cc.length ? m.cc : undefined,
      bcc: m.cco.length ? m.cco : undefined,
      replyTo: m.responderA,
      subject: m.asunto,
      text: m.texto,
      html: m.html,
      attachments: [
        ...m.adjuntos.map((a) => ({ filename: a.nombre, content: a.contenido, contentType: a.tipo ?? undefined })),
        // Imagen incrustada: se muestra en el cuerpo, no como adjunto.
        // contentDisposition 'inline' + cid: los clientes (Gmail, Outlook) la muestran solo dentro del texto.
        ...(m.logo ? [{
          filename: nombreLogo(m.logo.tipo), content: m.logo.contenido, contentType: m.logo.tipo,
          cid: CID_LOGO, contentDisposition: 'inline' as const,
        }] : []),
      ],
    });
    return { idExterno: limpiarMessageId(info.messageId) };
  }

  // ───────────────────────── Microsoft Graph (producción) ─────────────────────────

  private async enviarMicrosoft(m: Listo): Promise<{ idExterno: string }> {
    const direcciones = (l: string[]) => l.map((address) => ({ emailAddress: { address } }));
    const cuerpo = {
      message: {
        subject: m.asunto,
        body: { contentType: 'HTML', content: m.html },
        toRecipients: direcciones(m.para),
        ccRecipients: direcciones(m.cc),
        bccRecipients: direcciones(m.cco),
        ...(m.responderA ? { replyTo: direcciones([m.responderA]) } : {}),
        attachments: [
          ...m.adjuntos.map((a) => ({
            '@odata.type': '#microsoft.graph.fileAttachment',
            name: a.nombre, contentType: a.tipo ?? 'application/octet-stream', contentBytes: a.contenido.toString('base64'),
          })),
          ...(m.logo ? [{
            '@odata.type': '#microsoft.graph.fileAttachment',
            name: nombreLogo(m.logo.tipo), contentType: m.logo.tipo, contentBytes: m.logo.contenido.toString('base64'),
            isInline: true, contentId: CID_LOGO,
          }] : []),
        ],
      },
      saveToSentItems: true,
    };
    const url = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(this.casilla)}/sendMail`;

    for (let intento = 1; ; intento++) {
      let res: Response;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${await this.obtenerToken()}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(cuerpo),
        });
      } catch (e) {
        if (e instanceof ErrorCorreo) throw e;
        this.log.error(`Graph sin conexión: ${(e as Error).message}`);
        if (intento < 3) { await esperar(5000 * intento); continue; }
        throw new ErrorCorreo('No se pudo conectar con Microsoft. Revisa la conexión e intenta de nuevo más tarde.');
      }
      if (res.status === 202) return { idExterno: `graph-${randomUUID()}` }; // Graph no devuelve id del mensaje

      const detalle = await res.text().catch(() => '');
      this.log.error(`Graph respondió ${res.status} al enviar a ${m.para.join(', ')}: ${detalle.slice(0, 500)}`);
      if (res.status === 401 && intento === 1) { this.token = null; continue; } // token vencido: se pide otro
      if ([429, 503, 504].includes(res.status) && intento < 5) {
        const segundos = Math.min(Number(res.headers.get('retry-after')) || 20 * intento, 120);
        this.log.warn(`Microsoft pidió esperar ${segundos} s (intento ${intento}).`);
        this.siguienteTurno = Math.max(this.siguienteTurno, Date.now() + segundos * 1000);
        await esperar(segundos * 1000);
        continue;
      }
      throw new ErrorCorreo(mensajeGraph(res.status, detalle, this.casilla));
    }
  }

  /** Token de aplicación (client credentials). Dura ~1 hora; se guarda y se renueva 5 min antes. */
  private async obtenerToken(): Promise<string> {
    if (this.token && this.token.vence > Date.now() + 5 * 60_000) return this.token.valor;
    const { tenant, cliente, secreto } = this.ms!;
    let res: Response;
    try {
      res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: cliente, client_secret: secreto, grant_type: 'client_credentials',
          scope: 'https://graph.microsoft.com/.default',
        }),
      });
    } catch (e) {
      this.log.error(`Sin conexión con login.microsoftonline.com: ${(e as Error).message}`);
      throw new ErrorCorreo('No se pudo conectar con Microsoft. Revisa la conexión e intenta de nuevo más tarde.');
    }
    const datos = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string };
    if (!res.ok || !datos.access_token) {
      const desc = datos.error_description ?? '';
      this.log.error(`Microsoft rechazó las credenciales (${res.status}): ${desc.slice(0, 500)}`);
      if (/AADSTS7000222/.test(desc)) throw new ErrorCorreo('La clave de la aplicación de Microsoft venció. Hay que crear una nueva en Microsoft Entra y actualizar MS_CLIENT_SECRET.');
      if (/AADSTS7000215/.test(desc)) throw new ErrorCorreo('La clave de la aplicación de Microsoft no es válida (revisar MS_CLIENT_SECRET).');
      if (/AADSTS700016|AADSTS90002/.test(desc)) throw new ErrorCorreo('La aplicación o la organización de Microsoft no existe (revisar MS_CLIENT_ID y MS_TENANT_ID).');
      throw new ErrorCorreo('Microsoft rechazó las credenciales de la aplicación de correo.');
    }
    this.token = { valor: datos.access_token, vence: Date.now() + (datos.expires_in ?? 3600) * 1000 };
    return this.token.valor;
  }
}

interface Listo {
  para: string[];
  cc: string[];
  cco: string[];
  asunto: string;
  texto: string;
  html: string;
  responderA?: string;
  adjuntos: { nombre: string; contenido: Buffer; tipo?: string | null }[];
  logo: { contenido: Buffer; tipo: string } | null;
}

function mensajeGraph(status: number, detalle: string, casilla: string): string {
  if (status === 403) return `Microsoft no dio permiso para enviar desde ${casilla} (revisar el permiso Mail.Send de la aplicación y su restricción a esa casilla).`;
  if (status === 404 || /MailboxNotEnabledForRESTAPI|ResourceNotFound/.test(detalle)) return `La casilla ${casilla} no existe en Microsoft 365 o no tiene buzón (revisar MAIL_FROM).`;
  if (status === 413 || /RequestEntityTooLarge|MaxRequestExceeded/.test(detalle)) return 'El correo es muy pesado para Microsoft: los adjuntos no pueden sumar más de 2,8 MB.';
  if (/ErrorInvalidRecipients|InvalidRecipients/.test(detalle)) return 'Microsoft rechazó la dirección del destinatario (revisa que el correo esté bien escrito).';
  if ([429, 503, 504].includes(status)) return 'Microsoft está limitando los envíos en este momento. Intenta de nuevo en unos minutos.';
  if (status >= 500) return 'El servicio de correo de Microsoft no está disponible ahora. Intenta de nuevo más tarde.';
  return 'Microsoft no pudo enviar el correo.';
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const separar = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
const nombreLogo = (tipo: string) => (tipo === 'image/jpeg' ? 'logo.jpg' : 'logo.png');

const CID_LOGO = 'logo-firma@fundacion';

export function limpiarMessageId(id: string): string {
  return (id ?? '').replace(/^<|>$/g, '').trim();
}

function escapar(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** El cuerpo se escribe como texto plano; se convierte a HTML simple (párrafos y saltos de línea). */
export function textoAHtml(texto: string, conLogo = false): string {
  const parrafos = escapar(texto)
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px">${p.replace(/\n/g, '<br>')}</p>`)
    .join('');
  // Logo de la firma: 240 px de ancho (la imagen es de 480 px para pantallas de alta densidad).
  const logo = conLogo
    ? `<p style="margin:16px 0 0"><img src="cid:${CID_LOGO}" alt="Fundación Carmen Goudie" width="240"`
      + ` style="display:block;width:240px;max-width:100%;height:auto;border:0"></p>`
    : '';
  return `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#222">${parrafos}${logo}</div>`;
}
