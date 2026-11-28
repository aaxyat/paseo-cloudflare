import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const authStatusSchema = z.object({
  signedIn: z.boolean(),
  expiresAt: z.string().nullable(),
  scope: z.string().nullable(),
});

export const authStatusRpc = defineRpc({
  name: "auth.status",
  input: z.object({}),
  output: authStatusSchema,
});

export const authSignInRpc = defineRpc({
  name: "auth.signin",
  input: z.object({}),
  output: z.object({
    status: z.enum(["authorized", "redirected", "error"]),
    authorizationUrl: z.string().nullable(),
    message: z.string().nullable(),
  }),
});

export const authSignOutRpc = defineRpc({
  name: "auth.signout",
  input: z.object({}),
  output: authStatusSchema,
});

export const authCompleteRpc = defineRpc({
  name: "auth.complete",
  input: z.object({ redirect: z.string().min(1) }),
  output: z.object({
    status: z.enum(["authorized", "error"]),
    message: z.string().nullable(),
  }),
});
