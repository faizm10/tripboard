"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { authFailureMessage } from "@/lib/auth-errors";
import { safeReturnTo } from "@/lib/invitations";
import { accountNameSchema, signInSchema, signUpSchema } from "@/lib/validators";

export type AuthFormState = {
  error?: string;
  ok?: boolean;
  returnTo?: string;
  values?: { name?: string; email?: string };
} | null;

function valuesFrom(formData: FormData) {
  return {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
  };
}

/** Better Auth throws on failure; this turns that into the shape the forms show. */
async function attempt(work: () => Promise<unknown>) {
  try {
    await work();
    return null;
  } catch (error) {
    if (isAPIError(error)) {
      const body = (error.body ?? {}) as { code?: string; message?: string };
      return { status: error.statusCode, code: body.code, message: body.message };
    }
    if (error instanceof Error && "digest" in error) throw error; // Next.js redirects
    console.error("[tripboard] auth failed", error);
    return { status: 500 };
  }
}

function unavailable(formData: FormData): AuthFormState {
  return {
    error: "Sign-in is unavailable right now. Try again in a moment.",
    returnTo: safeReturnTo(String(formData.get("returnTo") ?? "")),
    values: valuesFrom(formData),
  };
}

export async function signInWithEmail(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const values = valuesFrom(formData);
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check your details.", returnTo: safeReturnTo(String(formData.get("returnTo") ?? "")), values };
  }

  const auth = getAuth();
  if (!auth) return unavailable(formData);
  const returnTo = safeReturnTo(String(formData.get("returnTo") ?? ""));

  const error = await attempt(async () => auth.api.signInEmail({ body: parsed.data, headers: await headers() }));
  if (error) {
    return { error: authFailureMessage(error, "Those details did not match an account."), returnTo, values };
  }

  return { ok: true, returnTo };
}

export async function signUpWithEmail(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const values = valuesFrom(formData);
  const parsed = signUpSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check your details.", returnTo: safeReturnTo(String(formData.get("returnTo") ?? "")), values };
  }

  const auth = getAuth();
  if (!auth) return unavailable(formData);
  const returnTo = safeReturnTo(String(formData.get("returnTo") ?? ""));

  const { name, email, password } = parsed.data;
  const error = await attempt(async () => auth.api.signUpEmail({ body: { name, email, password }, headers: await headers() }));
  if (error) {
    return { error: authFailureMessage(error, "The account could not be created."), returnTo, values };
  }

  return { ok: true, returnTo };
}

export type AccountFormState = { error: string; name?: string } | null;

export async function updateAccountName(
  _prev: AccountFormState,
  formData: FormData,
): Promise<AccountFormState> {
  const parsed = accountNameSchema.safeParse({ name: formData.get("name") });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Check your name.",
      name: String(formData.get("name") ?? ""),
    };
  }

  const auth = getAuth();
  if (!auth) {
    return { error: "Your account cannot be updated right now.", name: parsed.data.name };
  }

  const error = await attempt(async () => auth.api.updateUser({ body: { name: parsed.data.name }, headers: await headers() }));
  if (error) {
    return { error: error.message || "Your name could not be saved.", name: parsed.data.name };
  }

  redirect("/account");
}

export async function signOut() {
  const auth = getAuth();
  if (auth) await auth.api.signOut({ headers: await headers() });
}
