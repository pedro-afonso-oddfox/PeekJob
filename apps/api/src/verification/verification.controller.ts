import { Body, Controller, Get, HttpCode, type OnApplicationShutdown, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { z } from 'zod';
import { AuthGuard, CurrentUser, type AuthUser } from '../auth/auth.guard';
import { privacySecret, userRef } from '../common/privacy';
import { parse } from '../common/zod';
import { documentText, MAX_DOCUMENT_BYTES } from './document-text';
import { stopOcr } from './image-text';
import { VerificationService } from './verification.service';
import { Lang } from '../common/lang';
import { CODE_EMAIL_PER_PERSON, RateLimiter } from '../security/rate-limit';

const OrgId = z.string().max(64);
const EmailBody = z.object({ orgId: OrgId, email: z.string().trim().toLowerCase().email().max(254), lang: Lang });
const ConfirmBody = z.object({ orgId: OrgId, code: z.string().regex(/^\d{6}$/) });
const DocBody = z.object({ orgId: OrgId });

@Controller()
@UseGuards(AuthGuard)
export class VerificationController implements OnApplicationShutdown {
  constructor(
    private readonly v: VerificationService,
    private readonly limiter: RateLimiter,
  ) {}

  /** Ao fechar a app, desliga o OCR (se estiver ligado) */
  onApplicationShutdown() {
    return stopOcr();
  }

  private ref(user: AuthUser) {
    return userRef(privacySecret(), user.id);
  }

  @Post('verifications/email')
  @HttpCode(202)
  async email(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const b = parse(EmailBody, body);
    const ref = this.ref(user);
    this.limiter.enforce(CODE_EMAIL_PER_PERSON, ref);
    await this.v.sendEmailCode(ref, b.orgId, b.email, b.lang);
    return { sent: true };
  }

  @Post('verifications/email/confirm')
  @HttpCode(200)
  confirm(@Body() body: unknown, @CurrentUser() user: AuthUser) {
    const b = parse(ConfirmBody, body);
    return this.v.confirmEmailCode(this.ref(user), b.orgId, b.code);
  }

  /** O ficheiro fica só em memória durante o pedido (memoryStorage) e é descartado no fim. */
  @Post('verifications/document')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1 } }))
  async document(@UploadedFile() file: Express.Multer.File | undefined, @Body() body: unknown, @CurrentUser() user: AuthUser) {
    const b = parse(DocBody, body);
    const text = await documentText(file, 'Envia o recibo ou contrato em PDF ou numa fotografia (JPG, PNG ou WebP).');
    return this.v.verifyDocument(this.ref(user), b.orgId, text);
  }

  @Get('me/verifications')
  async mine(@CurrentUser() user: AuthUser) {
    return { orgIds: await this.v.listMine(this.ref(user)) };
  }
}
