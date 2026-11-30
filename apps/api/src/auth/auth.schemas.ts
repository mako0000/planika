import { z } from 'zod';

const email = z.email().transform((v) => v.trim().toLowerCase());

/** Источник привлечения, который фронтенд передаёт при первом входе (Q45). */
export const acquisitionSchema = z
  .object({
    utmSource: z.string().max(200).optional(),
    utmMedium: z.string().max(200).optional(),
    utmCampaign: z.string().max(200).optional(),
    utmContent: z.string().max(200).optional(),
    promoCode: z.string().max(100).optional(),
    referrerUrl: z.string().max(2000).optional(),
  })
  .optional();

/** Согласие с политикой ПДн и условиями — обязательно при регистрации (ТЗ §4). */
const registration = {
  acceptTerms: z.boolean().optional(),
  acquisition: acquisitionSchema,
};

export const requestEmailCodeSchema = z.object({ email });

export const verifyEmailCodeSchema = z.object({
  email,
  code: z.string().regex(/^\d{6}$/, 'Код — 6 цифр'),
  ...registration,
});

export const telegramLoginSchema = z.object({
  initData: z.string().min(1).max(4096),
  ...registration,
});

export type Acquisition = z.infer<typeof acquisitionSchema>;
export type VerifyEmailCode = z.infer<typeof verifyEmailCodeSchema>;
export type TelegramLogin = z.infer<typeof telegramLoginSchema>;
