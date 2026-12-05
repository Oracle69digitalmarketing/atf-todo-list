'use server';

import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { authSchema } from '@/lib/validations';

export async function signUp(prevState: any, formData: FormData) {
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;
  const display_name = formData.get('display_name') as string;

  const result = authSchema.safeParse({ email, password, display_name });
  if (!result.success) {
    return { error: result.error.errors[0].message };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: display_name || email.split('@')[0] },
    },
  });

  if (error) {
    return { error: error.message };
  }

  // If email confirmation is required, do not redirect to dashboard yet
  if (data.user && !data.user.email_confirmed_at) {
    return {
      error:
        'Account created. Please check your email to confirm your account before signing in.',
    };
  }

  redirect('/dashboard');
}

export async function signIn(prevState: any, formData: FormData) {
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;

  const result = authSchema.safeParse({ email, password });
  if (!result.success) {
    return { error: result.error.errors[0].message };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    return { error: error.message };
  }

  redirect('/dashboard');
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}
