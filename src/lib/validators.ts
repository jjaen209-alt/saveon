import { z } from "zod";
import { isMonthKey, parseDateKey } from "@/lib/dates";

const dateKey = z
  .string({ message: "날짜를 입력해주세요." })
  .refine((s) => parseDateKey(s) !== null, "날짜 형식은 YYYY-MM-DD 이어야 합니다.");

const amount = z.coerce
  .number({ message: "금액은 숫자여야 합니다." })
  .int("금액은 원 단위 정수여야 합니다.")
  .min(1, "금액은 1원 이상이어야 합니다.")
  .max(1_000_000_000, "금액이 너무 큽니다.");

const optionalId = z
  .string()
  .trim()
  .min(1)
  .nullish()
  .transform((v) => v ?? null);

export const loginSchema = z.object({
  email: z.email("올바른 이메일을 입력해주세요.").max(200),
  password: z.string().min(1, "비밀번호를 입력해주세요.").max(200),
});

export const signupSchema = z.object({
  name: z.string().trim().min(1, "이름을 입력해주세요.").max(50),
  email: z.email("올바른 이메일을 입력해주세요.").max(200),
  password: z
    .string()
    .min(8, "비밀번호는 8자 이상이어야 합니다.")
    .max(200)
    .regex(/[A-Za-z]/, "비밀번호에 영문자를 포함해주세요.")
    .regex(/[0-9]/, "비밀번호에 숫자를 포함해주세요."),
});

export const transactionSchema = z.object({
  date: dateKey,
  amount,
  merchant: z.string().trim().min(1, "사용처를 입력해주세요.").max(100),
  memo: z.string().trim().max(300).nullish().transform((v) => v || null),
  categoryId: optionalId,
  type: z.enum(["FIXED", "VARIABLE"]).default("VARIABLE"),
});
export const transactionUpdateSchema = transactionSchema.partial();

export const transactionQuerySchema = z.object({
  from: dateKey.optional(),
  to: dateKey.optional(),
  categoryId: z.string().optional(),
  type: z.enum(["FIXED", "VARIABLE"]).optional(),
  q: z.string().trim().max(100).optional(),
  sample: z.enum(["include", "exclude", "only"]).default("include"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const subscriptionSchema = z.object({
  name: z.string().trim().min(1, "서비스 이름을 입력해주세요.").max(100),
  amount,
  cycle: z.enum(["WEEKLY", "MONTHLY", "YEARLY"]).default("MONTHLY"),
  nextBillingDate: dateKey,
  categoryId: optionalId,
  lastUsedAt: dateKey.nullish().transform((v) => v ?? null),
  memo: z.string().trim().max(300).nullish().transform((v) => v || null),
  isActive: z.boolean().default(true),
  autoRecord: z.boolean().default(true),
});
export const subscriptionUpdateSchema = subscriptionSchema.partial();

export const goalSchema = z.object({
  month: z.string().refine(isMonthKey, "월 형식은 YYYY-MM 이어야 합니다."),
  targetAmount: amount,
});

export const categorySchema = z.object({
  name: z.string().trim().min(1, "카테고리 이름을 입력해주세요.").max(20),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "색상은 #RRGGBB 형식이어야 합니다.")
    .default("#64748b"),
});

export const monthParam = z
  .string()
  .refine(isMonthKey, "월 형식은 YYYY-MM 이어야 합니다.");

export const csvImportSchema = z.object({
  rows: z
    .array(
      z.object({
        date: z.string(),
        amount: z.union([z.string(), z.number()]),
        merchant: z.string(),
        category: z.string().optional().nullable(),
        memo: z.string().optional().nullable(),
        type: z.string().optional().nullable(),
      }),
    )
    .min(1, "가져올 행이 없습니다.")
    .max(5000, "한 번에 최대 5,000행까지 가져올 수 있습니다."),
  skipDuplicates: z.boolean().default(true),
});
